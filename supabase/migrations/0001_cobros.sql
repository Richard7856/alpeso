-- M1: cuentas, cobros CoDi, pagos y webhooks recibidos.
--
-- Por qué todo cambio de estado vive en funciones SQL y no en el código de Next:
-- un pago toca tres tablas (evento, pago, cobro/cuenta). Si se hiciera en tres
-- llamadas desde el servidor y la segunda fallara, quedaría un webhook "ya visto"
-- sin pago registrado, y el reintento de Pey se descartaría como duplicado.
-- Dentro de una función, Postgres lo ejecuta como una sola transacción.
--
-- Dinero siempre en centavos enteros. Nunca numeric ni float.

create table cuentas (
  id uuid primary key default gen_random_uuid(),
  estado text not null default 'abierta'
    check (estado in ('abierta', 'esperando_pago', 'pagada', 'fallida', 'cancelada')),
  total_centavos integer not null check (total_centavos > 0),
  concepto text,
  creada_en timestamptz not null default now()
);

-- Un cobro es un intento de cobrar una cuenta con un QR. Una cuenta puede tener
-- varios (el QR expira y se genera otro), por eso no van en la misma tabla.
create table cobros (
  id uuid primary key default gen_random_uuid(),
  cuenta_id uuid not null references cuentas (id),
  -- 'creando' existe porque guardamos el cobro ANTES de llamar a Pey: si Pey
  -- responde pero nuestro servidor muere, queda rastro de que se intentó.
  estado text not null default 'creando'
    check (estado in ('creando', 'esperando_pago', 'pagada', 'fallida', 'cancelada')),
  monto_centavos integer not null check (monto_centavos > 0),
  num_ref text not null check (num_ref ~ '^[0-9]{1,7}$'),
  -- IDC que asigna Banxico; es la llave con la que el webhook nos dice qué QR se pagó.
  codi_qr_id text unique,
  qr_string text,
  expira_en timestamptz,
  -- Freno para el plan B: evita que varios celulares consultando a la vez
  -- multipliquen las llamadas a Pey (tiene límite de llamadas, error 429).
  ultima_consulta_pey timestamptz,
  -- Llegó dinero por un monto distinto al esperado: no se marca pagada sola.
  requiere_revision boolean not null default false,
  creado_en timestamptz not null default now()
);

create index cobros_cuenta_id_idx on cobros (cuenta_id);

-- Un renglón por transacción de Pey. La llave primaria es lo que impide contar
-- dos veces el mismo pago cuando llega por webhook Y por consulta (plan B).
create table pagos (
  transaction_id text primary key,
  cobro_id uuid not null references cobros (id),
  monto_centavos integer not null,
  pagado_en timestamptz not null,
  origen text not null check (origen in ('webhook', 'consulta')),
  registrado_en timestamptz not null default now()
);

create index pagos_cobro_id_idx on pagos (cobro_id);

-- La llave primaria en webhook_id es la deduplicación que pide Standard Webhooks:
-- Pey puede entregar el mismo evento más de una vez.
create table webhook_eventos (
  webhook_id text primary key,
  tipo text not null,
  payload jsonb not null,
  recibido_en timestamptz not null default now()
);

-- RLS encendido y sin políticas: el navegador (llave anon) no puede leer ni
-- escribir nada. Solo el servidor, con la llave service_role, pasa.
alter table cuentas enable row level security;
alter table cobros enable row level security;
alter table pagos enable row level security;
alter table webhook_eventos enable row level security;

-- Propósito: abrir cuenta y cobro antes de pedir el QR a Pey.
create function crear_cobro(p_monto_centavos integer, p_concepto text, p_num_ref text)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_cuenta_id uuid;
  v_cobro_id uuid;
begin
  insert into cuentas (total_centavos, concepto)
  values (p_monto_centavos, p_concepto)
  returning id into v_cuenta_id;

  insert into cobros (cuenta_id, monto_centavos, num_ref)
  values (v_cuenta_id, p_monto_centavos, p_num_ref)
  returning id into v_cobro_id;

  return jsonb_build_object('cuenta_id', v_cuenta_id, 'cobro_id', v_cobro_id);
end;
$$;

-- Propósito: guardar el QR que devolvió Pey y poner la cuenta a esperar el pago.
create function activar_cobro(
  p_cobro_id uuid,
  p_codi_qr_id text,
  p_qr_string text,
  p_expira_en timestamptz
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_cuenta_id uuid;
begin
  update cobros
  set estado = 'esperando_pago',
      codi_qr_id = p_codi_qr_id,
      qr_string = p_qr_string,
      expira_en = p_expira_en
  where id = p_cobro_id and estado = 'creando'
  returning cuenta_id into v_cuenta_id;

  if not found then
    return jsonb_build_object('ok', false);
  end if;

  update cuentas set estado = 'esperando_pago' where id = v_cuenta_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- Propósito: Pey rechazó o no respondió al crear el QR. La cuenta vuelve a
-- 'abierta' (no a 'fallida') porque el cliente sigue ahí y se puede reintentar.
create function descartar_cobro(p_cobro_id uuid)
returns jsonb
language plpgsql
set search_path = public
as $$
begin
  update cobros set estado = 'fallida' where id = p_cobro_id and estado = 'creando';
  return jsonb_build_object('ok', found);
end;
$$;

-- Propósito: registrar un pago confirmado por Pey, una sola vez, venga de donde venga.
-- Resultados:
--   registrado         -> el cobro y la cuenta pasaron a 'pagada'
--   duplicado          -> ese webhook o esa transacción ya se había procesado; no cambia nada
--   pago_extra         -> el QR ya estaba pagado y lo pagaron otra vez (Pey lo permite hasta que expira)
--   monto_distinto     -> llegó dinero por otro monto; queda marcado para revisión
--   cobro_desconocido  -> el QR no es nuestro (por ejemplo, creado a mano con la misma API key)
create function registrar_pago(
  p_codi_qr_id text,
  p_transaction_id text,
  p_monto_centavos integer,
  p_pagado_en timestamptz,
  p_origen text,
  p_webhook_id text default null,
  p_tipo text default null,
  p_payload jsonb default null
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_cobro cobros%rowtype;
begin
  if p_webhook_id is not null then
    insert into webhook_eventos (webhook_id, tipo, payload)
    values (p_webhook_id, coalesce(p_tipo, 'desconocido'), coalesce(p_payload, '{}'::jsonb))
    on conflict (webhook_id) do nothing;

    if not found then
      return jsonb_build_object('resultado', 'duplicado');
    end if;
  end if;

  -- for update: si el webhook y la consulta del plan B llegan al mismo tiempo,
  -- el segundo espera a que termine el primero en vez de pisarlo.
  select * into v_cobro from cobros where codi_qr_id = p_codi_qr_id for update;

  if not found then
    return jsonb_build_object('resultado', 'cobro_desconocido');
  end if;

  insert into pagos (transaction_id, cobro_id, monto_centavos, pagado_en, origen)
  values (p_transaction_id, v_cobro.id, p_monto_centavos, p_pagado_en, p_origen)
  on conflict (transaction_id) do nothing;

  if not found then
    return jsonb_build_object('resultado', 'duplicado', 'cobro_id', v_cobro.id);
  end if;

  if v_cobro.estado = 'pagada' then
    return jsonb_build_object('resultado', 'pago_extra', 'cobro_id', v_cobro.id);
  end if;

  if p_monto_centavos <> v_cobro.monto_centavos then
    update cobros set requiere_revision = true where id = v_cobro.id;
    return jsonb_build_object('resultado', 'monto_distinto', 'cobro_id', v_cobro.id);
  end if;

  -- A propósito NO se exige estado = 'esperando_pago': si el pago llega cuando ya
  -- marcamos el cobro como expirado o cancelado, el dinero entró de todos modos
  -- y decir "no pagado" sería falso.
  update cobros set estado = 'pagada' where id = v_cobro.id;
  update cuentas set estado = 'pagada' where id = v_cobro.cuenta_id;

  return jsonb_build_object('resultado', 'registrado', 'cobro_id', v_cobro.id);
end;
$$;

-- Propósito: decidir si a este cobro le toca una consulta a Pey (plan B).
-- Devuelve true como máximo una vez por intervalo, aunque pregunten varios a la vez.
create function reclamar_consulta(p_cobro_id uuid, p_intervalo_seg integer)
returns jsonb
language plpgsql
set search_path = public
as $$
begin
  update cobros
  set ultima_consulta_pey = now()
  where id = p_cobro_id
    and estado = 'esperando_pago'
    and coalesce(ultima_consulta_pey, creado_en) < now() - make_interval(secs => p_intervalo_seg);

  return jsonb_build_object('toca', found);
end;
$$;

-- Propósito: cerrar un cobro que nadie pagó (venció) o que el vendedor canceló.
-- Pey no manda evento de "fallido": este cierre lo decide nuestro reloj.
create function cerrar_cobro(p_cobro_id uuid, p_estado text)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_cuenta_id uuid;
begin
  if p_estado not in ('fallida', 'cancelada') then
    raise exception 'estado de cierre inválido: %', p_estado;
  end if;

  update cobros set estado = p_estado
  where id = p_cobro_id and estado = 'esperando_pago'
  returning cuenta_id into v_cuenta_id;

  if not found then
    return jsonb_build_object('ok', false);
  end if;

  update cuentas set estado = p_estado
  where id = v_cuenta_id and estado = 'esperando_pago';

  return jsonb_build_object('ok', true);
end;
$$;

-- Propósito: lo que la pantalla necesita para pintar el estado de un cobro.
create function leer_cobro(p_cobro_id uuid)
returns jsonb
language sql
stable
set search_path = public
as $$
  select jsonb_build_object(
    'cobro_id', c.id,
    'cuenta_id', c.cuenta_id,
    'estado', c.estado,
    'estado_cuenta', cu.estado,
    'monto_centavos', c.monto_centavos,
    'concepto', cu.concepto,
    'codi_qr_id', c.codi_qr_id,
    'qr_string', c.qr_string,
    'expira_en', c.expira_en,
    'creado_en', c.creado_en,
    'requiere_revision', c.requiere_revision,
    'pagos', (select count(*) from pagos p where p.cobro_id = c.id)
  )
  from cobros c
  join cuentas cu on cu.id = c.cuenta_id
  where c.id = p_cobro_id;
$$;

-- Por defecto Postgres deja ejecutar funciones a cualquiera. Con esto, alguien
-- con la llave pública de Supabase no puede llamar registrar_pago y "pagarse" solo.
revoke execute on function crear_cobro(integer, text, text) from public, anon, authenticated;
revoke execute on function activar_cobro(uuid, text, text, timestamptz) from public, anon, authenticated;
revoke execute on function descartar_cobro(uuid) from public, anon, authenticated;
revoke execute on function registrar_pago(text, text, integer, timestamptz, text, text, text, jsonb) from public, anon, authenticated;
revoke execute on function reclamar_consulta(uuid, integer) from public, anon, authenticated;
revoke execute on function cerrar_cobro(uuid, text) from public, anon, authenticated;
revoke execute on function leer_cobro(uuid) from public, anon, authenticated;

grant execute on function crear_cobro(integer, text, text) to service_role;
grant execute on function activar_cobro(uuid, text, text, timestamptz) to service_role;
grant execute on function descartar_cobro(uuid) to service_role;
grant execute on function registrar_pago(text, text, integer, timestamptz, text, text, text, jsonb) to service_role;
grant execute on function reclamar_consulta(uuid, integer) to service_role;
grant execute on function cerrar_cobro(uuid, text) to service_role;
grant execute on function leer_cobro(uuid) to service_role;
