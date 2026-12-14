-- "Crea tu tienda": varias tiendas, cada una con su catálogo y su propia CLABE.
--
-- Por qué cada tienda cobra a su CLABE: las reglas del hackatón (sección 7)
-- prohíben concentrar pagos de terceros en una cuenta propia. Si un vendedor
-- cobrara a la cuenta de AlPeso, AlPeso estaría juntando dinero ajeno.
--
-- Compatibilidad: lo que ya existía pasa a ser la "tienda demo" (sin llave,
-- cobra a la cuenta ligada a la API key). Las funciones nuevas reciben
-- p_tienda_id con la demo por defecto, así el flujo probado en M1–M6 no cambia.

create table tiendas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (char_length(nombre) between 1 and 60),
  color text not null default 'emerald'
    check (color in ('emerald', 'sky', 'violet', 'rose', 'amber', 'slate')),
  es_demo boolean not null default false,
  -- SHA-256 de la llave del dueño. La llave en claro solo existe en su celular:
  -- si alguien lee esta tabla, no puede hacerse pasar por el dueño.
  llave_hash text,
  titular text,
  -- Solo los últimos 4 dígitos: la CLABE completa vive en Pey, no aquí.
  clabe_ultimos4 text check (clabe_ultimos4 ~ '^[0-9]{4}$'),
  bank_account_id text unique,
  codi_estado text not null default 'sin_cuenta'
    check (codi_estado in ('sin_cuenta', 'PENDING', 'PROCESSING', 'ACTIVE', 'ERROR')),
  codi_error text,
  codi_consultado_en timestamptz,
  creada_en timestamptz not null default now(),
  check (es_demo or llave_hash is not null)
);

alter table tiendas enable row level security;

-- La demo cobra a la cuenta CoDi de la API key (la del equipo): por eso ACTIVE sin bank_account_id.
insert into tiendas (id, nombre, es_demo, codi_estado)
values ('00000000-0000-4000-8000-000000000001', 'Recaudería demo', true, 'ACTIVE');

alter table productos
  add column tienda_id uuid not null default '00000000-0000-4000-8000-000000000001' references tiendas (id);
alter table cuentas
  add column tienda_id uuid not null default '00000000-0000-4000-8000-000000000001' references tiendas (id);

create index productos_tienda_id_idx on productos (tienda_id) where activo;
create index cuentas_tienda_id_idx on cuentas (tienda_id);

-- Se reemplazan con una versión que recibe la tienda. Se borran antes porque
-- Postgres trataría la firma nueva como otra función y las llamadas sin
-- argumentos quedarían ambiguas.
drop function listar_productos();
drop function crear_cuenta(jsonb, text, text, text, integer);
drop function resumen_ventas(timestamptz, timestamptz);

-- Propósito: lista de productos de una tienda para los botones de la pantalla.
create function listar_productos(p_tienda_id uuid default '00000000-0000-4000-8000-000000000001')
returns jsonb
language sql
stable
set search_path = public
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object('id', id, 'nombre', nombre, 'precio_kg_centavos', precio_kg_centavos)
      order by orden, nombre
    ),
    '[]'::jsonb
  )
  from productos
  where activo and tienda_id = p_tienda_id;
$$;

-- Propósito: guardar una cuenta con sus renglones y dejarla lista para cobrar.
-- Igual que en 0002, más dos reglas: solo cuentan productos de ESTA tienda
-- (un celular no puede venderle a una tienda productos de otra) y CoDi solo
-- se permite si la CLABE de la tienda ya está ACTIVE en Banxico.
create function crear_cuenta(
  p_renglones jsonb,
  p_concepto text,
  p_forma_pago text,
  p_num_ref text default null,
  p_limite_centavos integer default null,
  p_tienda_id uuid default '00000000-0000-4000-8000-000000000001'
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_tienda tiendas%rowtype;
  v_pedidos integer;
  v_validos integer;
  v_total bigint;
  v_minimo bigint;
  v_cuenta_id uuid;
  v_cobro_id uuid;
begin
  if p_forma_pago not in ('codi', 'efectivo') then
    raise exception 'forma de pago inválida: %', p_forma_pago;
  end if;

  select * into v_tienda from tiendas where id = p_tienda_id;
  if not found then
    return jsonb_build_object('ok', false, 'motivo', 'tienda_desconocida');
  end if;
  if p_forma_pago = 'codi' and v_tienda.codi_estado <> 'ACTIVE' then
    return jsonb_build_object('ok', false, 'motivo', 'codi_inactivo');
  end if;

  select count(*), count(p.id), coalesce(sum(i.importe), 0), coalesce(min(i.importe), 0)
  into v_pedidos, v_validos, v_total, v_minimo
  from jsonb_to_recordset(p_renglones)
    as r(producto_id uuid, gramos_cobrados integer, gramos_entregados integer)
  left join productos p on p.id = r.producto_id and p.activo and p.tienda_id = p_tienda_id
  cross join lateral (
    select (r.gramos_cobrados::bigint * p.precio_kg_centavos + 500) / 1000 as importe
  ) i;

  if v_pedidos = 0 then
    return jsonb_build_object('ok', false, 'motivo', 'sin_renglones');
  end if;
  if v_validos <> v_pedidos then
    return jsonb_build_object('ok', false, 'motivo', 'producto_desconocido');
  end if;
  if v_minimo < 1 then
    return jsonb_build_object('ok', false, 'motivo', 'renglon_sin_importe');
  end if;
  if p_limite_centavos is not null and p_forma_pago = 'codi' and v_total > p_limite_centavos then
    return jsonb_build_object('ok', false, 'motivo', 'excede_limite', 'total_centavos', v_total);
  end if;
  if v_total > 2000000000 then
    return jsonb_build_object('ok', false, 'motivo', 'total_invalido');
  end if;

  insert into cuentas (total_centavos, concepto, forma_pago, estado, tienda_id)
  values (
    v_total,
    p_concepto,
    p_forma_pago,
    case when p_forma_pago = 'efectivo' then 'pagada' else 'abierta' end,
    p_tienda_id
  )
  returning id into v_cuenta_id;

  insert into renglones (
    cuenta_id, producto_id, nombre, precio_kg_centavos,
    gramos_cobrados, gramos_entregados, importe_centavos
  )
  select
    v_cuenta_id, p.id, p.nombre, p.precio_kg_centavos,
    r.gramos_cobrados, r.gramos_entregados,
    (r.gramos_cobrados::bigint * p.precio_kg_centavos + 500) / 1000
  from jsonb_to_recordset(p_renglones)
    as r(producto_id uuid, gramos_cobrados integer, gramos_entregados integer)
  join productos p on p.id = r.producto_id and p.activo and p.tienda_id = p_tienda_id;

  if p_forma_pago = 'codi' then
    insert into cobros (cuenta_id, monto_centavos, num_ref)
    values (v_cuenta_id, v_total, p_num_ref)
    returning id into v_cobro_id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'cuenta_id', v_cuenta_id,
    'cobro_id', v_cobro_id,
    'total_centavos', v_total,
    -- null en la demo: el QR va a la cuenta ligada a la API key.
    'bank_account_id', v_tienda.bank_account_id
  );
end;
$$;

-- Propósito: "ventas de hoy" de una tienda. Igual que en 0002, filtrado por tienda.
create function resumen_ventas(
  p_desde timestamptz,
  p_hasta timestamptz,
  p_tienda_id uuid default '00000000-0000-4000-8000-000000000001'
)
returns jsonb
language sql
stable
set search_path = public
as $$
  with pagadas as (
    select id, total_centavos, forma_pago
    from cuentas
    where estado = 'pagada' and pagada_en >= p_desde and pagada_en < p_hasta
      and tienda_id = p_tienda_id
  ),
  lineas as (
    select
      r.nombre,
      r.gramos_cobrados,
      r.pilon_gramos,
      r.importe_centavos,
      (r.pilon_gramos::bigint * r.precio_kg_centavos + 500) / 1000 as pilon_valor
    from renglones r
    join pagadas p on p.id = r.cuenta_id
  ),
  por_producto as (
    select
      nombre,
      sum(gramos_cobrados) as gramos,
      sum(pilon_gramos) as pilon,
      sum(importe_centavos) as importe,
      sum(pilon_valor) as pilon_valor
    from lineas
    group by nombre
  )
  select jsonb_build_object(
    'cuentas', (select count(*) from pagadas),
    'total_centavos', (select coalesce(sum(total_centavos), 0) from pagadas),
    'efectivo_centavos',
      (select coalesce(sum(total_centavos), 0) from pagadas where forma_pago = 'efectivo'),
    'codi_centavos',
      (select coalesce(sum(total_centavos), 0) from pagadas where forma_pago is distinct from 'efectivo'),
    'gramos_cobrados', (select coalesce(sum(gramos_cobrados), 0) from lineas),
    'pilon_gramos', (select coalesce(sum(pilon_gramos), 0) from lineas),
    'pilon_valor_centavos', (select coalesce(sum(pilon_valor), 0) from lineas),
    'por_producto', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'nombre', nombre,
            'gramos_cobrados', gramos,
            'pilon_gramos', pilon,
            'importe_centavos', importe,
            'pilon_valor_centavos', pilon_valor
          )
          order by importe desc, nombre
        ),
        '[]'::jsonb
      )
      from por_producto
    )
  );
$$;

-- Propósito: dar de alta una tienda con su catálogo en un solo paso, para que
-- no quede una tienda sin productos si algo falla a la mitad.
create function crear_tienda(p_nombre text, p_color text, p_llave_hash text, p_productos jsonb)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_id uuid;
  v_cuantos integer;
begin
  insert into tiendas (nombre, color, llave_hash)
  values (p_nombre, p_color, p_llave_hash)
  returning id into v_id;

  insert into productos (nombre, precio_kg_centavos, orden, tienda_id)
  select p.nombre, p.precio_kg_centavos, p.orden, v_id
  from jsonb_to_recordset(p_productos) as p(nombre text, precio_kg_centavos integer, orden integer);

  get diagnostics v_cuantos = row_count;
  return jsonb_build_object('tienda_id', v_id, 'productos', v_cuantos);
end;
$$;

-- Propósito: ¿esta llave es del dueño de la tienda? La demo no tiene dueño:
-- cualquiera la puede usar, como pide la demo pública del hackatón.
create function autorizar_tienda(p_tienda_id uuid, p_llave_hash text)
returns jsonb
language sql
stable
set search_path = public
as $$
  select coalesce(
    (
      select jsonb_build_object(
        'existe', true,
        'autorizada', es_demo or (p_llave_hash is not null and llave_hash = p_llave_hash),
        'es_demo', es_demo
      )
      from tiendas where id = p_tienda_id
    ),
    jsonb_build_object('existe', false, 'autorizada', false, 'es_demo', false)
  );
$$;

-- Propósito: datos de la tienda para su dueño. Nunca devuelve la llave ni la CLABE completa.
create function leer_tienda(p_tienda_id uuid)
returns jsonb
language sql
stable
set search_path = public
as $$
  select jsonb_build_object(
    'id', id,
    'nombre', nombre,
    'color', color,
    'es_demo', es_demo,
    'titular', titular,
    'clabe_ultimos4', clabe_ultimos4,
    'bank_account_id', bank_account_id,
    'codi_estado', codi_estado,
    'codi_error', codi_error,
    'codi_consultado_en', codi_consultado_en
  )
  from tiendas where id = p_tienda_id;
$$;

-- Propósito: guardar la cuenta que Pey registró para la tienda. Se permite
-- volver a ligar (CLABE equivocada o ERROR en Banxico); la demo no se toca.
create function ligar_cuenta_bancaria(
  p_tienda_id uuid,
  p_bank_account_id text,
  p_estado text,
  p_ultimos4 text,
  p_titular text
)
returns boolean
language plpgsql
set search_path = public
as $$
begin
  update tiendas
  set bank_account_id = p_bank_account_id,
      codi_estado = p_estado,
      codi_error = null,
      clabe_ultimos4 = p_ultimos4,
      titular = p_titular,
      codi_consultado_en = now()
  where id = p_tienda_id and not es_demo;
  return found;
end;
$$;

-- Propósito: anotar el estado CoDi que reporta Pey (por consulta o webhook).
create function actualizar_estado_codi(p_bank_account_id text, p_estado text, p_error text default null)
returns boolean
language plpgsql
set search_path = public
as $$
begin
  update tiendas
  set codi_estado = p_estado,
      codi_error = case when p_estado = 'ERROR' then p_error else null end,
      codi_consultado_en = now()
  where bank_account_id = p_bank_account_id and not es_demo;
  return found;
end;
$$;

-- Propósito: decidir si toca preguntarle a Pey por el estado de la CLABE.
-- Igual que reclamar_consulta de cobros: evita que varias pantallas abiertas
-- disparen muchas consultas y Pey responda 429.
create function reclamar_consulta_codi(p_tienda_id uuid, p_intervalo_seg integer)
returns jsonb
language plpgsql
set search_path = public
as $$
begin
  update tiendas
  set codi_consultado_en = now()
  where id = p_tienda_id
    and bank_account_id is not null
    and codi_estado in ('PENDING', 'PROCESSING')
    and (codi_consultado_en is null
         or codi_consultado_en < now() - make_interval(secs => p_intervalo_seg));
  return jsonb_build_object('toca', found);
end;
$$;

-- Propósito: webhook bank.account.updated de Pey. Deduplica por webhook-id
-- (igual que los pagos) y guarda el evento SIN la CLABE completa.
create function registrar_evento_cuenta(p_webhook_id text, p_tipo text, p_bank_account_id text, p_estado text)
returns jsonb
language plpgsql
set search_path = public
as $$
begin
  insert into webhook_eventos (webhook_id, tipo, payload)
  values (
    p_webhook_id,
    p_tipo,
    jsonb_build_object('bankAccountId', p_bank_account_id, 'codiStatus', p_estado)
  )
  on conflict (webhook_id) do nothing;
  if not found then
    return jsonb_build_object('resultado', 'duplicado');
  end if;

  if actualizar_estado_codi(p_bank_account_id, p_estado) then
    return jsonb_build_object('resultado', 'registrado');
  end if;
  return jsonb_build_object('resultado', 'cuenta_desconocida');
end;
$$;

revoke execute on function listar_productos(uuid) from public, anon, authenticated;
revoke execute on function crear_cuenta(jsonb, text, text, text, integer, uuid) from public, anon, authenticated;
revoke execute on function resumen_ventas(timestamptz, timestamptz, uuid) from public, anon, authenticated;
revoke execute on function crear_tienda(text, text, text, jsonb) from public, anon, authenticated;
revoke execute on function autorizar_tienda(uuid, text) from public, anon, authenticated;
revoke execute on function leer_tienda(uuid) from public, anon, authenticated;
revoke execute on function ligar_cuenta_bancaria(uuid, text, text, text, text) from public, anon, authenticated;
revoke execute on function actualizar_estado_codi(text, text, text) from public, anon, authenticated;
revoke execute on function reclamar_consulta_codi(uuid, integer) from public, anon, authenticated;
revoke execute on function registrar_evento_cuenta(text, text, text, text) from public, anon, authenticated;

grant execute on function listar_productos(uuid) to service_role;
grant execute on function crear_cuenta(jsonb, text, text, text, integer, uuid) to service_role;
grant execute on function resumen_ventas(timestamptz, timestamptz, uuid) to service_role;
grant execute on function crear_tienda(text, text, text, jsonb) to service_role;
grant execute on function autorizar_tienda(uuid, text) to service_role;
grant execute on function leer_tienda(uuid) to service_role;
grant execute on function ligar_cuenta_bancaria(uuid, text, text, text, text) to service_role;
grant execute on function actualizar_estado_codi(text, text, text) to service_role;
grant execute on function reclamar_consulta_codi(uuid, integer) to service_role;
grant execute on function registrar_evento_cuenta(text, text, text, text) to service_role;
