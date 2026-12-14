// Detalle de ventas del día (para el ticket por WhatsApp) y devoluciones.
// Pey no tiene reembolsos: toda devolución sale en efectivo de la caja.

import type { Dependencias } from "./cobros";
import { limitesDelDia, type Unidad } from "./cuentas";
import { esUuid } from "./respuesta";
import type { Resultado } from "./tiendas";
import type { BaseDeDatos } from "./tipos";

export interface VentaDetalle {
  cuenta_id: string;
  pagada_en: string;
  total_centavos: number;
  forma_pago: "codi" | "efectivo";
  devuelta: boolean;
  renglones: Array<{
    nombre: string;
    unidad: Unidad;
    precio_centavos: number;
    cantidad_cobrada: number;
    pilon: number;
    importe_centavos: number;
  }>;
}

// Propósito: las ventas pagadas de hoy (CDMX), la más reciente primero.
export async function ventasDeHoy(
  deps: Pick<Dependencias, "db" | "ahora">,
  tiendaId: string,
): Promise<VentaDetalle[]> {
  const { desde, hasta } = limitesDelDia(deps.ahora());
  return deps.db.rpc<VentaDetalle[]>("listar_ventas", {
    p_tienda_id: tiendaId,
    p_desde: desde.toISOString(),
    p_hasta: hasta.toISOString(),
  });
}

// Propósito: devolver una venta completa de la tienda (ya autorizada).
export async function devolverVenta(
  db: BaseDeDatos,
  tiendaId: string,
  cuentaId: unknown,
): Promise<Resultado<{ montoCentavos: number }>> {
  if (typeof cuentaId !== "string" || !esUuid(cuentaId)) {
    return { ok: false, status: 404, mensaje: "Venta no encontrada." };
  }
  const r = await db.rpc<{ ok: boolean; motivo?: string; monto_centavos?: number }>("devolver_cuenta", {
    p_tienda_id: tiendaId,
    p_cuenta_id: cuentaId,
  });
  if (r.ok && typeof r.monto_centavos === "number") return { ok: true, montoCentavos: r.monto_centavos };
  if (r.motivo === "ya_devuelta") return { ok: false, status: 409, mensaje: "Esa venta ya se devolvió." };
  return { ok: false, status: 404, mensaje: "Venta no encontrada." };
}
