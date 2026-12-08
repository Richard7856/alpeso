-- M2 + M3: catálogo, renglones por peso con pilón y resumen de ventas.
--
-- Regla central: el celular manda QUÉ producto y CUÁNTOS gramos, nunca cuánto
-- cuesta. El importe se calcula aquí, con el precio guardado en esta base.
-- Así alguien que edite la página en su celular no puede cobrarse de menos.
--
-- Pesos en gramos enteros y dinero en centavos enteros. Nunca decimales.

create table productos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  precio_kg_centavos integer not null check (precio_kg_centavos > 0),
  -- Posición del botón en pantalla: los más vendidos van primero.
  orden integer not null default 0,
  -- Se desactiva en vez de borrar: los renglones viejos siguen apuntando al producto.
  activo boolean not null default true
);

create table renglones (
  id uuid primary key default gen_random_uuid(),
  cuenta_id uuid not null references cuentas (id),
  producto_id uuid not null references productos (id),
  -- Copia del nombre y del precio al momento de la venta: si mañana sube el
  -- jitomate, la cuenta de hoy no debe cambiar.
  nombre text not null,
  precio_kg_centavos integer not null check (precio_kg_centavos > 0),
  gramos_cobrados integer not null check (gramos_cobrados > 0),
  -- El pilón solo puede ser regalo: nunca se entrega menos de lo que se cobra.
  gramos_entregados integer not null check (gramos_entregados >= gramos_cobrados),
  -- Columna calculada por Postgres: no puede quedar desfasada de las otras dos.
  pilon_gramos integer generated always as (gramos_entregados - gramos_cobrados) stored,
  importe_centavos integer not null check (importe_centavos > 0),
  creado_en timestamptz not null default now()
);

create index renglones_cuenta_id_idx on renglones (cuenta_id);

-- forma_pago nulo = cuentas de M1 (cobro por monto libre), que siempre son CoDi.
alter table cuentas
  add column forma_pago text check (forma_pago in ('codi', 'efectivo')),
  add column pagada_en timestamptz;

create index cuentas_pagada_en_idx on cuentas (pagada_en) where estado = 'pagada';

alter table productos enable row level security;
alter table renglones enable row level security;

-- Propósito: anotar cuándo se pagó una cuenta, para saber qué entra en "ventas de hoy".
-- Va como trigger y no dentro de registrar_pago para no tocar esa función, que
-- ya se probó con dinero real en M1.
create function marcar_pagada_en()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.estado = 'pagada' and new.pagada_en is null then
    new.pagada_en := now();
  end if;
  return new;
end;
$$;

create trigger cuentas_pagada_en
before insert or update on cuentas
for each row execute function marcar_pagada_en();

-- Propósito: lista de productos para los botones de la pantalla.
create function listar_productos()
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
  where activo;
$$;

-- Propósito: guardar una cuenta con sus renglones y dejarla lista para cobrar.
--   p_forma_pago = 'codi'     -> cuenta 'abierta' + cobro 'creando' (falta pedir el QR a Pey)
--   p_forma_pago = 'efectivo' -> cuenta 'pagada' de una vez, sin cobro
-- Todo en una función para que no exista una cuenta a medias (con total pero
-- sin renglones) si algo falla a la mitad.
--
-- Redondeo: importe = gramos × precio por kg ÷ 1000, al centavo más cercano
-- (el medio centavo sube). El "+ 500" antes de dividir es ese redondeo hecho
-- con enteros. bigint porque gramos × precio no cabe en integer con cuentas grandes.
create function crear_cuenta(
  p_renglones jsonb,
  p_concepto text,
  p_forma_pago text,
  p_num_ref text default null,
  p_limite_centavos integer default null
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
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

  select count(*), count(p.id), coalesce(sum(i.importe), 0), coalesce(min(i.importe), 0)
  into v_pedidos, v_validos, v_total, v_minimo
  from jsonb_to_recordset(p_renglones)
    as r(producto_id uuid, gramos_cobrados integer, gramos_entregados integer)
  left join productos p on p.id = r.producto_id and p.activo
  cross join lateral (
    select (r.gramos_cobrados::bigint * p.precio_kg_centavos + 500) / 1000 as importe
  ) i;

  if v_pedidos = 0 then
    return jsonb_build_object('ok', false, 'motivo', 'sin_renglones');
  end if;
  -- Un producto que no existe o se desactivó: el celular tiene una lista vieja.
  if v_validos <> v_pedidos then
    return jsonb_build_object('ok', false, 'motivo', 'producto_desconocido');
  end if;
  -- Tan poquitos gramos que el renglón redondea a $0.00.
  if v_minimo < 1 then
    return jsonb_build_object('ok', false, 'motivo', 'renglon_sin_importe');
  end if;
  if p_limite_centavos is not null and p_forma_pago = 'codi' and v_total > p_limite_centavos then
    return jsonb_build_object('ok', false, 'motivo', 'excede_limite', 'total_centavos', v_total);
  end if;
  if v_total > 2000000000 then
    return jsonb_build_object('ok', false, 'motivo', 'total_invalido');
  end if;

  insert into cuentas (total_centavos, concepto, forma_pago, estado)
  values (
    v_total,
    p_concepto,
    p_forma_pago,
    case when p_forma_pago = 'efectivo' then 'pagada' else 'abierta' end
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
  join productos p on p.id = r.producto_id and p.activo;

  if p_forma_pago = 'codi' then
    insert into cobros (cuenta_id, monto_centavos, num_ref)
    values (v_cuenta_id, v_total, p_num_ref)
    returning id into v_cobro_id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'cuenta_id', v_cuenta_id,
    'cobro_id', v_cobro_id,
    'total_centavos', v_total
  );
end;
$$;

-- Propósito: "ventas de hoy": cuánto se vendió y cuánto pilón se regaló en un
-- rango de tiempo. El rango lo manda el servidor (día en hora de CDMX).
-- El valor del pilón usa el precio guardado en el renglón, con el mismo redondeo.
create function resumen_ventas(p_desde timestamptz, p_hasta timestamptz)
returns jsonb
language sql
stable
set search_path = public
as $$
  with pagadas as (
    select id, total_centavos, forma_pago
    from cuentas
    where estado = 'pagada' and pagada_en >= p_desde and pagada_en < p_hasta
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

revoke execute on function marcar_pagada_en() from public, anon, authenticated;
revoke execute on function listar_productos() from public, anon, authenticated;
revoke execute on function crear_cuenta(jsonb, text, text, text, integer) from public, anon, authenticated;
revoke execute on function resumen_ventas(timestamptz, timestamptz) from public, anon, authenticated;

grant execute on function listar_productos() to service_role;
grant execute on function crear_cuenta(jsonb, text, text, text, integer) to service_role;
grant execute on function resumen_ventas(timestamptz, timestamptz) to service_role;

-- Catálogo de DEMO: productos típicos de recaudería con precios de ejemplo
-- (no son precios reales de ningún puesto). Se corrigen cuando haya pantalla de precios.
insert into productos (nombre, precio_kg_centavos, orden) values
  ('Jitomate', 2800, 1),
  ('Cebolla', 2400, 2),
  ('Papa', 3000, 3),
  ('Limón', 3500, 4),
  ('Aguacate', 8000, 5),
  ('Chile serrano', 4500, 6),
  ('Tomate verde', 3200, 7),
  ('Zanahoria', 1800, 8),
  ('Calabacita', 2600, 9),
  ('Plátano', 2200, 10),
  ('Manzana', 4500, 11),
  ('Naranja', 1500, 12),
  ('Guayaba', 3500, 13),
  ('Papaya', 3000, 14),
  ('Pepino', 2200, 15),
  ('Nopal', 2500, 16);
