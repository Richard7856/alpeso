-- CoDi push: el cobro llega como notificación del banco al celular del cliente
-- (POST /codi/pn de Pey), sin escanear un QR. Docs: docs.pey.mx/docs/webhooks/codi/pn/.
--
-- Decisión: el push reutiliza la tabla cobros y registrar_pago tal cual. La
-- columna codi_qr_id guarda "el identificador del cobro en Pey": el IDC de
-- Banxico para un QR y el transactionId de Pey para un push (el webhook
-- codi.pn.payment_received trae ese mismo transactionId). Así el único camino a
-- 'pagada' sigue siendo registrar_pago, con su deduplicación por webhook-id y
-- por transacción, sin duplicar lógica de dinero. Los ids no chocan: el IDC es
-- de Banxico y el transactionId es un ULID de Pey.

alter table cobros
  add column tipo text not null default 'qr' check (tipo in ('qr', 'push')),
  -- Solo los últimos 4 dígitos del celular, para mostrar "enviado a ••••5678".
  -- El número completo se manda a Pey y no se guarda.
  add column celular_final text check (celular_final ~ '^[0-9]{4}$');

-- Propósito: dejar un cobro push esperando pago con el transactionId que dio Pey.
create function activar_cobro_push(
  p_cobro_id uuid,
  p_transaction_id text,
  p_celular_final text,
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
      tipo = 'push',
      codi_qr_id = p_transaction_id,
      qr_string = null,
      celular_final = p_celular_final,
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

-- Propósito: igual que en 0001, más el tipo de cobro y el final del celular.
create or replace function leer_cobro(p_cobro_id uuid)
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
    'pagos', (select count(*) from pagos p where p.cobro_id = c.id),
    'tipo', c.tipo,
    'celular_final', c.celular_final
  )
  from cobros c
  join cuentas cu on cu.id = c.cuenta_id
  where c.id = p_cobro_id;
$$;

revoke execute on function activar_cobro_push(uuid, text, text, timestamptz) from public, anon, authenticated;
grant execute on function activar_cobro_push(uuid, text, text, timestamptz) to service_role;
