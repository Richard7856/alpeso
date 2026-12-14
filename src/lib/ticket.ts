// Ticket de venta como texto para WhatsApp. Se manda con un link wa.me (abre
// WhatsApp del vendedor con el texto listo): no hace falta la API de WhatsApp
// ni guardar el teléfono del cliente en ningún lado.

import { formatearCentavos } from "./dinero";
import { formatearCantidad, sufijoUnidad, type Unidad } from "./producto";

export interface VentaTicket {
  pagada_en: string;
  total_centavos: number;
  forma_pago: "codi" | "efectivo";
  renglones: Array<{
    nombre: string;
    unidad: Unidad;
    precio_centavos: number;
    cantidad_cobrada: number;
    pilon: number;
    importe_centavos: number;
  }>;
}

// Propósito: el ticket como lo leería el cliente en su celular.
export function textoTicket(tienda: string, venta: VentaTicket): string {
  const fecha = new Date(venta.pagada_en).toLocaleString("es-MX", {
    timeZone: "America/Mexico_City",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
  const lineas = venta.renglones.map((r) => {
    const base = `${r.nombre} ${formatearCantidad(r.cantidad_cobrada, r.unidad)} × ${formatearCentavos(r.precio_centavos)}${sufijoUnidad(r.unidad)} = ${formatearCentavos(r.importe_centavos)}`;
    return r.pilon > 0 ? `${base}\n   + pilón ${formatearCantidad(r.pilon, r.unidad)} de regalo` : base;
  });
  return [
    `*${tienda}*`,
    fecha,
    "",
    ...lineas,
    "",
    `*Total: ${formatearCentavos(venta.total_centavos)}*`,
    venta.forma_pago === "codi" ? "Pagado con CoDi" : "Pagado en efectivo",
    "",
    "¡Gracias por su compra! — AlPeso",
  ].join("\n");
}

// Propósito: link que abre WhatsApp con el ticket. Con teléfono (10 dígitos de
// México) va directo a ese chat; sin teléfono el vendedor elige el contacto.
export function linkWhatsApp(texto: string, telefono?: string): string {
  const digitos = (telefono ?? "").replace(/\D/g, "");
  const destino = digitos.length === 10 ? `52${digitos}` : digitos.length === 12 && digitos.startsWith("52") ? digitos : "";
  return `https://wa.me/${destino}?text=${encodeURIComponent(texto)}`;
}
