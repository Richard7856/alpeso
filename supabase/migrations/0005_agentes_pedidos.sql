-- Paquete B y agentes: devoluciones, detalle de ventas (para el ticket por
-- WhatsApp), pedidos en línea desde el link público de la tienda y cupos de
-- uso para que un agente público no gaste créditos sin freno.

-- ---------------------------------------------------------------------------
-- Devoluciones
-- ---------------------------------------------------------------------------
-- Pey no tiene endpoint de reembolso (openapi.json 2026-10-20): toda devolución
-- sale de la caja en efectivo, aunque la venta haya sido por CoDi. Por eso el
-- corte la resta del efectivo esperado, en el periodo en que se devolvió.
create table devoluciones (
  id uuid primary key default gen_random_uuid(),
  -- unique: una cuenta se devuelve una sola vez (dos toques rápidos no devuelven doble).
  cuenta_id uuid not null unique references cuentas (id),
  tienda_id uuid not null references tiendas (id),
  monto_centavos bigint not null check (monto_centavos > 0),
  creado_en timestamptz not null default now()
);

create index devoluciones_tienda_creado_idx on devoluciones (tienda_id, creado_en);
alter table devoluciones enable row level security;

alter table cortes add column devoluciones_centavos bigint not null default 0;

-- Propósito: igual que en 0004, más las devoluciones hechas en el periodo.
-- Las ventas se reportan completas y la devolución aparte: así el vendedor ve
-- qué vendió y qué regresó, y el corte cuadra con el efectivo real.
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
    'devoluciones_centavos',
      (select coalesce(sum(monto_centavos), 0) from devoluciones
       where tienda_id = p_tienda_id and creado_en >= p_desde and creado_en < p_hasta),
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

-- Propósito: cerrar la caja (como en 0004) restando las devoluciones, que
-- salieron en efectivo del cajón.
create or replace function hacer_corte(p_tienda_id uuid, p_fondo_centavos bigint, p_contado_centavos bigint)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_desde timestamptz;
  v_hasta timestamptz := now();
  v_resumen jsonb;
  v_efectivo bigint;
  v_devoluciones bigint;
  v_corte cortes%rowtype;
begin
  perform 1 from tiendas where id = p_tienda_id for update;
  if not found then
    return jsonb_build_object('ok', false);
  end if;

  v_desde := inicio_corte(p_tienda_id);
  v_resumen := resumen_ventas(v_desde, v_hasta, p_tienda_id);
  v_efectivo := (v_resumen ->> 'efectivo_centavos')::bigint;
  v_devoluciones := (v_resumen ->> 'devoluciones_centavos')::bigint;

  insert into cortes (
    tienda_id, desde, hasta, cuentas, efectivo_centavos, codi_centavos,
    fondo_centavos, contado_centavos, diferencia_centavos, devoluciones_centavos
  )
  values (
    p_tienda_id, v_desde, v_hasta,
    (v_resumen ->> 'cuentas')::integer,
    v_efectivo,
    (v_resumen ->> 'codi_centavos')::bigint,
    p_fondo_centavos,
    p_contado_centavos,
    case when p_contado_centavos is null then null
         else p_contado_centavos - (p_fondo_centavos + v_efectivo - v_devoluciones) end,
    v_devoluciones
  )
  returning * into v_corte;

  return jsonb_build_object('ok', true, 'corte', to_jsonb(v_corte) - 'tienda_id');
end;
$$;

-- Propósito: las ventas pagadas del periodo, una por una, con sus renglones:
-- para mandar el ticket por WhatsApp y para elegir cuál devolver.
create function listar_ventas(p_tienda_id uuid, p_desde timestamptz, p_hasta timestamptz)
returns jsonb
language sql
stable
set search_path = public
as $$
  select coalesce(jsonb_agg(v order by v.pagada_en desc), '[]'::jsonb)
  from (
    select
      c.id as cuenta_id,
      c.pagada_en,
      c.total_centavos,
      coalesce(c.forma_pago, 'codi') as forma_pago,
      (d.id is not null) as devuelta,
      (
        select coalesce(jsonb_agg(jsonb_build_object(
          'nombre', r.nombre, 'unidad', r.unidad,
          'precio_centavos', r.precio_kg_centavos,
          'cantidad_cobrada', r.gramos_cobrados, 'pilon', r.pilon_gramos,
          'importe_centavos', r.importe_centavos
        ) order by r.creado_en), '[]'::jsonb)
        from renglones r where r.cuenta_id = c.id
      ) as renglones
    from cuentas c
    left join devoluciones d on d.cuenta_id = c.id
    where c.tienda_id = p_tienda_id and c.estado = 'pagada'
      and c.pagada_en >= p_desde and c.pagada_en < p_hasta
    order by c.pagada_en desc
    limit 60
  ) v;
$$;

-- Propósito: devolver una venta completa: se registra el dinero que sale de la
-- caja y la mercancía regresa al inventario (lo entregado, pilón incluido).
create function devolver_cuenta(p_tienda_id uuid, p_cuenta_id uuid)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_cuenta cuentas%rowtype;
begin
  select * into v_cuenta from cuentas
  where id = p_cuenta_id and tienda_id = p_tienda_id
  for update;
  if not found or v_cuenta.estado <> 'pagada' then
    return jsonb_build_object('ok', false, 'motivo', 'no_existe');
  end if;

  insert into devoluciones (cuenta_id, tienda_id, monto_centavos)
  values (p_cuenta_id, p_tienda_id, v_cuenta.total_centavos)
  on conflict (cuenta_id) do nothing;
  if not found then
    return jsonb_build_object('ok', false, 'motivo', 'ya_devuelta');
  end if;

  -- Solo si se descontó al vender: si no, sumar inflaría el inventario.
  if v_cuenta.existencias_descontadas then
    update productos p
    set existencia = p.existencia + s.regresa
    from (
      select producto_id, sum(gramos_entregados)::integer as regresa
      from renglones where cuenta_id = p_cuenta_id
      group by producto_id
    ) s
    where p.id = s.producto_id and p.existencia is not null;
  end if;

  return jsonb_build_object('ok', true, 'monto_centavos', v_cuenta.total_centavos);
end;
$$;

-- ---------------------------------------------------------------------------
-- Catálogo público y pedidos en línea
-- ---------------------------------------------------------------------------

-- Propósito: lo que ve un cliente en el link de la tienda. Sin existencias
-- exactas (es dato del negocio), solo si está agotado.
create function catalogo_publico(p_tienda_id uuid)
returns jsonb
language sql
stable
set search_path = public
as $$
  select case when t.id is null then null else jsonb_build_object(
    'tienda', jsonb_build_object(
      'id', t.id, 'nombre', t.nombre, 'color', t.color,
      -- La demo cobra a la cuenta de la API key; las demás necesitan su CLABE activa.
      'acepta_codi', t.es_demo or t.codi_estado = 'ACTIVE'
    ),
    'productos', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id, 'nombre', p.nombre, 'precio_centavos', p.precio_kg_centavos,
        'unidad', p.unidad, 'agotado', p.existencia is not null and p.existencia <= 0
      ) order by p.orden, p.nombre), '[]'::jsonb)
      from productos p where p.tienda_id = t.id and p.activo
    )
  ) end
  from (select 1) uno
  left join tiendas t on t.id = p_tienda_id;
$$;

create table pedidos (
  id uuid primary key default gen_random_uuid(),
  tienda_id uuid not null references tiendas (id),
  -- Número corto para decirlo en voz alta en el puesto ("el 482").
  numero integer not null check (numero between 100 and 999),
  cliente text not null check (char_length(cliente) between 1 and 40),
  -- Copia de nombre y precio al pedir, como en renglones.
  renglones jsonb not null,
  total_centavos integer not null check (total_centavos > 0),
  forma text not null check (forma in ('codi', 'al_recoger')),
  -- Solo para CoDi: la cuenta con su cobro. El pago lo decide esa cuenta (webhook), no el pedido.
  cuenta_id uuid unique references cuentas (id),
  estado text not null default 'nuevo' check (estado in ('nuevo', 'entregado', 'cancelado')),
  creado_en timestamptz not null default now(),
  cerrado_en timestamptz
);

create index pedidos_tienda_creado_idx on pedidos (tienda_id, creado_en desc);
alter table pedidos enable row level security;

-- Propósito: guardar un pedido del link público. Los precios salen de la base,
-- nunca del navegador ni del agente.
create function crear_pedido(
  p_tienda_id uuid,
  p_cliente text,
  p_renglones jsonb,
  p_forma text,
  p_cuenta_id uuid default null
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_pedidos integer;
  v_validos integer;
  v_piezas_rotas integer;
  v_total bigint;
  v_lineas jsonb;
  v_id uuid;
  v_numero integer := 100 + floor(random() * 900)::integer;
begin
  if p_forma not in ('codi', 'al_recoger') then
    return jsonb_build_object('ok', false, 'motivo', 'forma_invalida');
  end if;

  select
    count(*),
    count(p.id),
    count(*) filter (where p.unidad = 'pieza' and r.cantidad % 1000 <> 0),
    coalesce(sum((r.cantidad::bigint * p.precio_kg_centavos + 500) / 1000), 0),
    jsonb_agg(jsonb_build_object(
      'producto_id', p.id, 'nombre', p.nombre, 'unidad', p.unidad,
      'precio_centavos', p.precio_kg_centavos, 'cantidad', r.cantidad,
      'importe_centavos', (r.cantidad::bigint * p.precio_kg_centavos + 500) / 1000
    ))
  into v_pedidos, v_validos, v_piezas_rotas, v_total, v_lineas
  from jsonb_to_recordset(p_renglones) as r(producto_id uuid, cantidad integer)
  left join productos p on p.id = r.producto_id and p.activo and p.tienda_id = p_tienda_id;

  if v_pedidos = 0 then
    return jsonb_build_object('ok', false, 'motivo', 'sin_renglones');
  end if;
  if v_validos <> v_pedidos then
    return jsonb_build_object('ok', false, 'motivo', 'producto_desconocido');
  end if;
  if v_piezas_rotas > 0 then
    return jsonb_build_object('ok', false, 'motivo', 'pieza_fraccionada');
  end if;
  if v_total < 1 or v_total > 2000000000 then
    return jsonb_build_object('ok', false, 'motivo', 'total_invalido');
  end if;

  insert into pedidos (tienda_id, numero, cliente, renglones, total_centavos, forma, cuenta_id)
  values (p_tienda_id, v_numero, p_cliente, v_lineas, v_total, p_forma, p_cuenta_id)
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id, 'numero', v_numero, 'total_centavos', v_total);
end;
$$;

-- Propósito: estado de pago de un pedido, leído de su cuenta (la única fuente).
create function pago_de_pedido(p pedidos)
returns text
language sql
stable
set search_path = public
as $$
  select case
    when p.cuenta_id is null then 'al_recoger'
    else (select case c.estado
                   when 'pagada' then 'pagado'
                   when 'fallida' then 'no_pagado'
                   when 'cancelada' then 'no_pagado'
                   else 'esperando_pago' end
          from cuentas c where c.id = p.cuenta_id)
  end;
$$;

-- Propósito: pedidos de las últimas 36 h para el vendedor. Se ocultan los de
-- CoDi que nunca se pagaron: no hay nada que preparar.
create function listar_pedidos(p_tienda_id uuid)
returns jsonb
language sql
stable
set search_path = public
as $$
  select coalesce(jsonb_agg(x order by x.creado_en desc), '[]'::jsonb)
  from (
    select p.id, p.numero, p.cliente, p.renglones, p.total_centavos, p.forma,
           p.estado, p.creado_en, pago_de_pedido(p) as pago
    from pedidos p
    where p.tienda_id = p_tienda_id and p.creado_en > now() - interval '36 hours'
  ) x
  where x.pago <> 'no_pagado';
$$;

-- Propósito: lo que ve el cliente después de pedir (su link de seguimiento).
create function leer_pedido(p_pedido_id uuid)
returns jsonb
language sql
stable
set search_path = public
as $$
  select jsonb_build_object(
    'id', p.id, 'numero', p.numero, 'cliente', p.cliente, 'renglones', p.renglones,
    'total_centavos', p.total_centavos, 'forma', p.forma, 'estado', p.estado,
    'pago', pago_de_pedido(p), 'tienda_id', p.tienda_id, 'tienda', t.nombre, 'color', t.color,
    'cobro_id', (select id from cobros where cuenta_id = p.cuenta_id order by creado_en desc limit 1)
  )
  from pedidos p join tiendas t on t.id = p.tienda_id
  where p.id = p_pedido_id;
$$;

-- Propósito: el vendedor entrega o cancela un pedido de SU tienda.
create function marcar_pedido(p_tienda_id uuid, p_pedido_id uuid, p_estado text)
returns jsonb
language plpgsql
set search_path = public
as $$
begin
  if p_estado not in ('entregado', 'cancelado') then
    return jsonb_build_object('ok', false);
  end if;
  update pedidos set estado = p_estado, cerrado_en = now()
  where id = p_pedido_id and tienda_id = p_tienda_id and estado = 'nuevo';
  return jsonb_build_object('ok', found);
end;
$$;

-- ---------------------------------------------------------------------------
-- Cupos de uso (agentes y pedidos públicos)
-- ---------------------------------------------------------------------------
-- En la base y no en memoria: en Vercel cada petición puede caer en otra
-- instancia y un contador en memoria no frenaría nada.
create table cupos (
  clave text primary key,
  inicio timestamptz not null,
  usados integer not null
);
alter table cupos enable row level security;

-- Propósito: ¿le queda cupo a esta clave en la ventana? Cuenta y responde en un paso.
create function usar_cupo(p_clave text, p_maximo integer, p_ventana_seg integer)
returns boolean
language plpgsql
set search_path = public
as $$
declare
  v_usados integer;
begin
  insert into cupos (clave, inicio, usados) values (p_clave, now(), 1)
  on conflict (clave) do update
    set usados = case when cupos.inicio < now() - make_interval(secs => p_ventana_seg) then 1 else cupos.usados + 1 end,
        inicio = case when cupos.inicio < now() - make_interval(secs => p_ventana_seg) then now() else cupos.inicio end
  returning usados into v_usados;
  return v_usados <= p_maximo;
end;
$$;

revoke execute on function listar_ventas(uuid, timestamptz, timestamptz) from public, anon, authenticated;
revoke execute on function devolver_cuenta(uuid, uuid) from public, anon, authenticated;
revoke execute on function catalogo_publico(uuid) from public, anon, authenticated;
revoke execute on function crear_pedido(uuid, text, jsonb, text, uuid) from public, anon, authenticated;
revoke execute on function pago_de_pedido(pedidos) from public, anon, authenticated;
revoke execute on function listar_pedidos(uuid) from public, anon, authenticated;
revoke execute on function leer_pedido(uuid) from public, anon, authenticated;
revoke execute on function marcar_pedido(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function usar_cupo(text, integer, integer) from public, anon, authenticated;

grant execute on function listar_ventas(uuid, timestamptz, timestamptz) to service_role;
grant execute on function devolver_cuenta(uuid, uuid) to service_role;
grant execute on function catalogo_publico(uuid) to service_role;
grant execute on function crear_pedido(uuid, text, jsonb, text, uuid) to service_role;
grant execute on function pago_de_pedido(pedidos) to service_role;
grant execute on function listar_pedidos(uuid) to service_role;
grant execute on function leer_pedido(uuid) to service_role;
grant execute on function marcar_pedido(uuid, uuid, text) to service_role;
grant execute on function usar_cupo(text, integer, integer) to service_role;
