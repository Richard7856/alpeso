// Ayudas compartidas por las rutas de /api.

import type { Cobro } from "./tipos";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Propósito: rechazar ids que no son UUID antes de tocar la base, para
// responder 404 en vez de un error 500 de Postgres por formato inválido.
export function esUuid(valor: string): boolean {
  return UUID.test(valor);
}

// Propósito: decidir qué campos del cobro ve el navegador. Lista explícita
// (no el objeto entero) para que un campo interno nuevo no se filtre por descuido.
export function cobroPublico(cobro: Cobro) {
  return {
    cobro_id: cobro.cobro_id,
    cuenta_id: cobro.cuenta_id,
    estado: cobro.estado,
    monto_centavos: cobro.monto_centavos,
    concepto: cobro.concepto,
    // Solo se manda el QR mientras se puede pagar: un QR viejo en pantalla invita a un doble pago.
    qr_string: cobro.estado === "esperando_pago" ? cobro.qr_string : null,
    expira_en: cobro.expira_en,
    requiere_revision: cobro.requiere_revision,
    pagos: cobro.pagos,
    tipo: cobro.tipo ?? "qr",
    celular_final: cobro.celular_final ?? null,
  };
}
