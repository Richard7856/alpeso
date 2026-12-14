-- Paquete A de POS: venta por pieza, existencias con aviso de "se acaba" y corte de caja.
--
-- Venta por pieza SIN cambiar la fórmula del importe: la cantidad se guarda en
-- milésimas de la unidad. Para kg son gramos (1 kg = 1000); para pieza son
-- milésimas de pieza (1 pz = 1000). Así importe = cantidad × precio ÷ 1000 sirve
-- para las dos, y el pilón (entregado − cobrado) también: "+1 pieza" = +1000.
-- Las columnas se siguen llamando gramos_* y precio_kg_* para no reescribir
-- funciones ya probadas con dinero real; `unidad` dice cómo leerlas.

alter table productos
  add column unidad text not null default 'kg' check (unidad in ('kg', 'pieza')),
  -- null = no se lleva inventario de este producto (no se descuenta ni avisa).
  -- Puede quedar negativa: si el vendedor vende sin haber registrado la
  -- mercancía, la venta no se bloquea; la pantalla lo muestra como "agotado".
  add column existencia integer,
  -- Debajo de este número se avisa "se acaba". Misma unidad que existencia.
  add column minimo integer check (minimo >= 0);

-- Copia de la unidad al vender, igual que nombre y precio: si mañana el
-- producto cambia a pieza, la cuenta de hoy se sigue leyendo bien.
alter table renglones
  add column unidad text not null default 'kg' check (unidad in ('kg', 'pieza'));

-- Evita descontar dos veces la misma venta (llega el pago por webhook y por consulta).
alter table cuentas
  add column existencias_descontadas boolean not null default false;

-- Un corte cierra un periodo de caja: lo que se vendió desde el corte anterior.
create table cortes (
  id uuid primary key default gen_random_uuid(),
  tienda_id uuid not null references tiendas (id),
  desde timestamptz not null,
  hasta timestamptz not null,
  cuentas integer not null,
  efectivo_centavos bigint not null,
  codi_centavos bigint not null,
  -- Fondo = monedas con que abrió la caja. Esperado = fondo + ventas en efectivo.
  fondo_centavos bigint not null check (fondo_centavos >= 0),
  -- null = el vendedor no contó la caja; entonces no hay diferencia que mostrar.
  contado_centavos bigint check (contado_centavos >= 0),
  diferencia_centavos bigint,
  creado_en timestamptz not null default now()
);

create index cortes_tienda_hasta_idx on cortes (tienda_id, hasta desc);
alter table cortes enable row level security;

-- La demo arranca con inventario para que se vea el aviso de "se acaba":
-- el aguacate queda justo arriba del mínimo y se acaba con una o dos ventas.
update productos set existencia = 40000, minimo = 5000
where tienda_id = '00000000-0000-4000-8000-000000000001';
update productos set existencia = 6000
where tienda_id = '00000000-0000-4000-8000-000000000001' and nombre = 'Aguacate';

-- Propósito: catálogo para los botones, ahora con unidad y existencias para el aviso.
create or replace function listar_productos(p_tienda_id uuid default '00000000-0000-4000-8000-000000000001')
returns jsonb
language sql
stable
set search_path = public
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', id, 'nombre', nombre, 'precio_kg_centavos', precio_kg_centavos,
        'unidad', unidad, 'existencia', existencia, 'minimo', minimo
      )
      order by orden, nombre
    ),
    '[]'::jsonb
  )
  from productos
  where activo and tienda_id = p_tienda_id;
$$;

-- Propósito: catálogo completo para el dueño, incluidos los ocultos (para poder volver a mostrarlos).
create function listar_catalogo(p_tienda_id uuid)
returns jsonb
language sql
stable
set search_path = public
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', id, 'nombre', nombre, 'precio_kg_centavos', precio_kg_centavos,
        'unidad', unidad, 'existencia', existencia, 'minimo', minimo, 'activo', activo
      )
      order by activo desc, orden, nombre
    ),
    '[]'::jsonb
  )
  from productos
  where tienda_id = p_tienda_id;
$$;

-- Propósito: restar del inventario lo que salió en una cuenta pagada, una sola vez.
-- Se resta lo ENTREGADO (con pilón): es lo que de verdad salió del puesto.
create function descontar_existencias(p_cuenta_id uuid)
returns void
language plpgsql
set search_path = public
as $$
begin
  update cuentas set existencias_descontadas = true
  where id = p_cuenta_id and estado = 'pagada' and not existencias_descontadas;
  if not found then
    return;
  end if;

  update productos p
  set existencia = p.existencia - s.salio
  from (
    select producto_id, sum(gramos_entregados)::integer as salio
    from renglones where cuenta_id = p_cuenta_id
    group by producto_id
  ) s
  where p.id = s.producto_id and p.existencia is not null;
end;
$$;

-- Propósito: cuando un pago CoDi marca la cuenta como pagada, bajar el inventario.
-- Trigger y no dentro de registrar_pago: esa función ya se probó con dinero real.
-- Solo en UPDATE: las de efectivo nacen pagadas antes de tener renglones, y
-- crear_cuenta las descuenta al final.
create function cuentas_descontar_al_pagar()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  perform descontar_existencias(new.id);
  return null;
end;
$$;

create trigger cuentas_descontar
after update of estado on cuentas
for each row
when (new.estado = 'pagada' and old.estado is distinct from 'pagada')
execute function cuentas_descontar_al_pagar();

-- Propósito: igual que en 0003, más la venta por pieza (solo piezas enteras) y
-- el descuento de inventario de las ventas en efectivo.
create or replace function crear_cuenta(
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
  v_piezas_rotas integer;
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

  select
    count(*),
    count(p.id),
    count(*) filter (where p.unidad = 'pieza'
                       and (r.gramos_cobrados % 1000 <> 0 or r.gramos_entregados % 1000 <> 0)),
    coalesce(sum(i.importe), 0),
    coalesce(min(i.importe), 0)
  into v_pedidos, v_validos, v_piezas_rotas, v_total, v_minimo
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
  -- Media pieza no existe: evita cobrar "0.5 aguacates" por un error de captura.
  if v_piezas_rotas > 0 then
    return jsonb_build_object('ok', false, 'motivo', 'pieza_fraccionada');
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
    cuenta_id, producto_id, nombre, precio_kg_centavos, unidad,
    gramos_cobrados, gramos_entregados, importe_centavos
  )
  select
    v_cuenta_id, p.id, p.nombre, p.precio_kg_centavos, p.unidad,
    r.gramos_cobrados, r.gramos_entregados,
    (r.gramos_cobrados::bigint * p.precio_kg_centavos + 500) / 1000
  from jsonb_to_recordset(p_renglones)
    as r(producto_id uuid, gramos_cobrados integer, gramos_entregados integer)
  join productos p on p.id = r.producto_id and p.activo and p.tienda_id = p_tienda_id;

  if p_forma_pago = 'codi' then
    insert into cobros (cuenta_id, monto_centavos, num_ref)
    values (v_cuenta_id, v_total, p_num_ref)
    returning id into v_cobro_id;
  else
    perform descontar_existencias(v_cuenta_id);
  end if;

  return jsonb_build_object(
    'ok', true,
    'cuenta_id', v_cuenta_id,
    'cobro_id', v_cobro_id,
    'total_centavos', v_total,
    'bank_account_id', v_tienda.bank_account_id
  );
end;
$$;

-- Propósito: "ventas de hoy" con kilos y piezas por separado (sumar gramos con
-- piezas daría un número sin sentido). El valor del pilón sí se suma: son pesos.
create or replace function resumen_ventas(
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
      r.unidad,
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
      unidad,
      sum(gramos_cobrados) as gramos,
      sum(pilon_gramos) as pilon,
      sum(importe_centavos) as importe,
      sum(pilon_valor) as pilon_valor
    from lineas
    group by nombre, unidad
  )
  select jsonb_build_object(
    'cuentas', (select count(*) from pagadas),
    'total_centavos', (select coalesce(sum(total_centavos), 0) from pagadas),
    'efectivo_centavos',
      (select coalesce(sum(total_centavos), 0) from pagadas where forma_pago = 'efectivo'),
    'codi_centavos',
      (select coalesce(sum(total_centavos), 0) from pagadas where forma_pago is distinct from 'efectivo'),
    'gramos_cobrados', (select coalesce(sum(gramos_cobrados), 0) from lineas where unidad = 'kg'),
    'pilon_gramos', (select coalesce(sum(pilon_gramos), 0) from lineas where unidad = 'kg'),
    'piezas_cobradas', (select coalesce(sum(gramos_cobrados), 0) / 1000 from lineas where unidad = 'pieza'),
    'pilon_piezas', (select coalesce(sum(pilon_gramos), 0) / 1000 from lineas where unidad = 'pieza'),
    'pilon_valor_centavos', (select coalesce(sum(pilon_valor), 0) from lineas),
    'por_producto', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'nombre', nombre,
            'unidad', unidad,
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

-- Propósito: alta o cambio de un producto. Con p_producto_id null se crea al
-- final de la lista; con id solo se cambia si es de ESTA tienda.
create function guardar_producto(
  p_tienda_id uuid,
  p_producto_id uuid,
  p_nombre text,
  p_precio_centavos integer,
  p_unidad text,
  p_existencia integer,
  p_minimo integer,
  p_activo boolean
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_id uuid;
begin
  if p_producto_id is null then
    insert into productos (nombre, precio_kg_centavos, unidad, existencia, minimo, activo, orden, tienda_id)
    values (
      p_nombre, p_precio_centavos, p_unidad, p_existencia, p_minimo, p_activo,
      (select coalesce(max(orden), 0) + 1 from productos where tienda_id = p_tienda_id),
      p_tienda_id
    )
    returning id into v_id;
  else
    update productos
    set nombre = p_nombre,
        precio_kg_centavos = p_precio_centavos,
        unidad = p_unidad,
        existencia = p_existencia,
        minimo = p_minimo,
        activo = p_activo
    where id = p_producto_id and tienda_id = p_tienda_id
    returning id into v_id;
    if not found then
      return jsonb_build_object('ok', false);
    end if;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

-- Propósito: "llegó mercancía": sumar a lo que hay. Suma y no reemplazo para
-- no pisar una venta que se cobró mientras el vendedor capturaba.
create function sumar_existencia(p_tienda_id uuid, p_producto_id uuid, p_cantidad integer)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_existencia integer;
begin
  update productos
  set existencia = coalesce(existencia, 0) + p_cantidad
  where id = p_producto_id and tienda_id = p_tienda_id
  returning existencia into v_existencia;
  if not found then
    return jsonb_build_object('ok', false);
  end if;
  return jsonb_build_object('ok', true, 'existencia', v_existencia);
end;
$$;

-- Propósito: desde cuándo cuenta el corte que está abierto: el último corte, o
-- el inicio del día en CDMX si nunca se ha hecho uno.
create function inicio_corte(p_tienda_id uuid)
returns timestamptz
language sql
stable
set search_path = public
as $$
  select coalesce(
    (select max(hasta) from cortes where tienda_id = p_tienda_id),
    date_trunc('day', now() at time zone 'America/Mexico_City') at time zone 'America/Mexico_City'
  );
$$;

-- Propósito: lo que lleva la caja desde el último corte, más los cortes recientes.
create function ver_corte(p_tienda_id uuid)
returns jsonb
language sql
stable
set search_path = public
as $$
  select jsonb_build_object(
    'desde', inicio_corte(p_tienda_id),
    'resumen', resumen_ventas(inicio_corte(p_tienda_id), now(), p_tienda_id),
    'cortes', (
      select coalesce(jsonb_agg(to_jsonb(c) - 'tienda_id' order by c.hasta desc), '[]'::jsonb)
      from (select * from cortes where tienda_id = p_tienda_id order by hasta desc limit 10) c
    )
  );
$$;

-- Propósito: cerrar la caja. Bloquea la tienda mientras calcula para que dos
-- celulares cortando al mismo tiempo no cuenten las mismas ventas dos veces.
create function hacer_corte(p_tienda_id uuid, p_fondo_centavos bigint, p_contado_centavos bigint)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_desde timestamptz;
  v_hasta timestamptz := now();
  v_resumen jsonb;
  v_efectivo bigint;
  v_corte cortes%rowtype;
begin
  perform 1 from tiendas where id = p_tienda_id for update;
  if not found then
    return jsonb_build_object('ok', false);
  end if;

  v_desde := inicio_corte(p_tienda_id);
  v_resumen := resumen_ventas(v_desde, v_hasta, p_tienda_id);
  v_efectivo := (v_resumen ->> 'efectivo_centavos')::bigint;

  insert into cortes (
    tienda_id, desde, hasta, cuentas, efectivo_centavos, codi_centavos,
    fondo_centavos, contado_centavos, diferencia_centavos
  )
  values (
    p_tienda_id, v_desde, v_hasta,
    (v_resumen ->> 'cuentas')::integer,
    v_efectivo,
    (v_resumen ->> 'codi_centavos')::bigint,
    p_fondo_centavos,
    p_contado_centavos,
    case when p_contado_centavos is null then null
         else p_contado_centavos - (p_fondo_centavos + v_efectivo) end
  )
  returning * into v_corte;

  return jsonb_build_object('ok', true, 'corte', to_jsonb(v_corte) - 'tienda_id');
end;
$$;

revoke execute on function listar_catalogo(uuid) from public, anon, authenticated;
revoke execute on function descontar_existencias(uuid) from public, anon, authenticated;
revoke execute on function cuentas_descontar_al_pagar() from public, anon, authenticated;
revoke execute on function guardar_producto(uuid, uuid, text, integer, text, integer, integer, boolean) from public, anon, authenticated;
revoke execute on function sumar_existencia(uuid, uuid, integer) from public, anon, authenticated;
revoke execute on function inicio_corte(uuid) from public, anon, authenticated;
revoke execute on function ver_corte(uuid) from public, anon, authenticated;
revoke execute on function hacer_corte(uuid, bigint, bigint) from public, anon, authenticated;

-- descontar_existencias e inicio_corte también: crear_cuenta y ver_corte las
-- llaman, y corren con los permisos de quien las llama (el servidor).
grant execute on function descontar_existencias(uuid) to service_role;
grant execute on function inicio_corte(uuid) to service_role;
grant execute on function listar_catalogo(uuid) to service_role;
grant execute on function guardar_producto(uuid, uuid, text, integer, text, integer, integer, boolean) to service_role;
grant execute on function sumar_existencia(uuid, uuid, integer) to service_role;
grant execute on function ver_corte(uuid) to service_role;
grant execute on function hacer_corte(uuid, bigint, bigint) to service_role;
