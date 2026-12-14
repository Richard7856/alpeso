// Pedidos en línea desde el link público de la tienda (marketplace).
// El cliente arma su pedido (a mano o hablando con el agente) y paga con CoDi
// o al recoger. Los precios y el total los pone la base, nunca el navegador.

import { createHash } from "node:crypto";
import { limpiarCelular, type Dependencias } from "./cobros";
import { cobrarCuenta, type Unidad } from "./cuentas";
import { esUuid } from "./respuesta";
import type { Color, Resultado } from "./tiendas";
import type { BaseDeDatos } from "./tipos";

export interface ProductoPublico {
  id: string;
  nombre: string;
  precio_centavos: number;
  unidad: Unidad;
  agotado: boolean;
}

export interface CatalogoPublico {
  tienda: { id: string; nombre: string; color: Color; acepta_codi: boolean };
  productos: ProductoPublico[];
}

export interface LineaPedido {
  producto_id: string;
  nombre: string;
  unidad: Unidad;
  precio_centavos: number;
  cantidad: number;
  importe_centavos: number;
}

export type PagoPedido = "al_recoger" | "esperando_pago" | "pagado" | "no_pagado";

export interface Pedido {
  id: string;
  numero: number;
  cliente: string;
  renglones: LineaPedido[];
  total_centavos: number;
  forma: "codi" | "al_recoger";
  estado: "nuevo" | "entregado" | "cancelado";
  pago: PagoPedido;
  creado_en: string;
}

export interface PedidoPublico extends Omit<Pedido, "creado_en"> {
  tienda_id: string;
  tienda: string;
  color: Color;
  cobro_id: string | null;
}

// Mismos topes que una cuenta del puesto: 40 renglones y 200 kg por renglón.
const MAX_RENGLONES = 40;
const MAX_CANTIDAD = 200_000;

const MENSAJES: Record<string, string> = {
  sin_renglones: "Tu pedido está vacío.",
  producto_desconocido: "Un producto ya no está disponible. Recarga la página.",
  pieza_fraccionada: "Los productos por pieza van en piezas enteras.",
  total_invalido: "Revisa las cantidades del pedido.",
};

// Propósito: catálogo y datos públicos de la tienda; null si no existe.
export async function catalogoPublico(db: BaseDeDatos, tiendaId: unknown): Promise<CatalogoPublico | null> {
  if (typeof tiendaId !== "string" || !esUuid(tiendaId)) return null;
  return db.rpc<CatalogoPublico | null>("catalogo_publico", { p_tienda_id: tiendaId });
}

// Propósito: revisar los renglones de un pedido (producto y cantidad en milésimas).
export function validarRenglonesPedido(entrada: unknown): Array<{ producto_id: string; cantidad: number }> | string {
  if (!Array.isArray(entrada) || entrada.length === 0) return "Tu pedido está vacío.";
  if (entrada.length > MAX_RENGLONES) return `Un pedido admite máximo ${MAX_RENGLONES} productos.`;
  const renglones: Array<{ producto_id: string; cantidad: number }> = [];
  for (const crudo of entrada) {
    const r = crudo as { producto_id?: unknown; cantidad?: unknown } | null;
    const cantidad = r?.cantidad;
    if (
      typeof r?.producto_id !== "string" ||
      !esUuid(r.producto_id) ||
      typeof cantidad !== "number" ||
      !Number.isInteger(cantidad) ||
      cantidad < 1 ||
      cantidad > MAX_CANTIDAD
    ) {
      return "Hay un producto con cantidad inválida.";
    }
    renglones.push({ producto_id: r.producto_id, cantidad });
  }
  return renglones;
}

// Propósito: nombre del cliente para llamarlo en el puesto: letras, números y espacios.
function limpiarCliente(entrada: unknown): string | null {
  if (typeof entrada !== "string") return null;
  const limpio = entrada.replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim().slice(0, 40);
  return limpio || null;
}

// Propósito: crear un pedido. Con CoDi, primero se crea la cuenta con su QR
// (camino ya probado con dinero real) y luego el pedido que la apunta: si Pey
// falla, no queda un pedido "por pagar" sin forma de pagarse.
export async function crearPedido(
  deps: Dependencias,
  tiendaId: string,
  // celular: opcional; con él, el pago CoDi llega como push a ese número en vez de QR.
  entrada: { cliente: unknown; renglones: unknown; forma: unknown; celular?: unknown },
): Promise<Resultado<{ id: string; numero: number; cobroId: string | null }>> {
  const cliente = limpiarCliente(entrada.cliente);
  if (!cliente) return { ok: false, status: 400, mensaje: "Escribe tu nombre para que te llamen en el puesto." };
  if (entrada.forma !== "codi" && entrada.forma !== "al_recoger") {
    return { ok: false, status: 400, mensaje: "Elige cómo vas a pagar." };
  }
  const renglones = validarRenglonesPedido(entrada.renglones);
  if (typeof renglones === "string") return { ok: false, status: 400, mensaje: renglones };

  const catalogo = await catalogoPublico(deps.db, tiendaId);
  if (!catalogo) return { ok: false, status: 404, mensaje: "La tienda no existe." };

  let cuentaId: string | null = null;
  let cobroId: string | null = null;
  if (entrada.forma === "codi") {
    if (!catalogo.tienda.acepta_codi) {
      return { ok: false, status: 400, mensaje: "Esta tienda todavía no cobra con CoDi. Elige pagar al recoger." };
    }
    const quierePush = entrada.celular !== undefined && entrada.celular !== null && entrada.celular !== "";
    const celular = quierePush ? limpiarCelular(entrada.celular) : null;
    if (quierePush && !celular) return { ok: false, status: 400, mensaje: "Tu celular debe tener 10 dígitos." };
    // El link es público: sin este tope, alguien podría mandar cobros a celulares ajenos sin parar.
    if (celular && !(await usarCupo(deps.db, `push:${createHash("sha256").update(celular).digest("hex").slice(0, 24)}`, 3, 3600))) {
      return { ok: false, status: 429, mensaje: "Ya se mandaron varios cobros a ese celular. Espera un rato o paga con QR." };
    }
    // Sin pilón en línea: el pilón lo decide el vendedor al entregar.
    const cobro = await cobrarCuenta(
      deps,
      {
        renglones: renglones.map((r) => ({
          producto_id: r.producto_id,
          gramos_cobrados: r.cantidad,
          gramos_entregados: r.cantidad,
        })),
        etiqueta: `Pedido ${cliente}`,
        formaPago: "codi",
        celular,
      },
      tiendaId,
    );
    if (!cobro.ok) return cobro;
    if (cobro.forma !== "codi") throw new Error("cobrarCuenta devolvió efectivo para un pedido CoDi");
    cuentaId = cobro.cobro.cuenta_id;
    cobroId = cobro.cobro.cobro_id;
  }

  const r = await deps.db.rpc<{ ok: boolean; motivo?: string; id?: string; numero?: number }>("crear_pedido", {
    p_tienda_id: tiendaId,
    p_cliente: cliente,
    p_renglones: renglones,
    p_forma: entrada.forma,
    p_cuenta_id: cuentaId,
  });
  if (!r.ok || !r.id || typeof r.numero !== "number") {
    return { ok: false, status: 400, mensaje: MENSAJES[r.motivo ?? ""] ?? "No se pudo guardar el pedido." };
  }
  return { ok: true, id: r.id, numero: r.numero, cobroId };
}

// Propósito: pedidos recientes de la tienda para el vendedor.
export async function listarPedidos(db: BaseDeDatos, tiendaId: string): Promise<Pedido[]> {
  return db.rpc<Pedido[]>("listar_pedidos", { p_tienda_id: tiendaId });
}

// Propósito: el pedido como lo ve el cliente en su link de seguimiento.
export async function leerPedido(db: BaseDeDatos, pedidoId: string): Promise<PedidoPublico | null> {
  if (!esUuid(pedidoId)) return null;
  return db.rpc<PedidoPublico | null>("leer_pedido", { p_pedido_id: pedidoId });
}

// Propósito: el vendedor marca un pedido como entregado o cancelado.
export async function marcarPedido(
  db: BaseDeDatos,
  tiendaId: string,
  pedidoId: unknown,
  estado: unknown,
): Promise<Resultado<object>> {
  if (typeof pedidoId !== "string" || !esUuid(pedidoId) || (estado !== "entregado" && estado !== "cancelado")) {
    return { ok: false, status: 400, mensaje: "Dato inválido." };
  }
  const r = await db.rpc<{ ok: boolean }>("marcar_pedido", {
    p_tienda_id: tiendaId,
    p_pedido_id: pedidoId,
    p_estado: estado,
  });
  return r.ok ? { ok: true } : { ok: false, status: 409, mensaje: "Ese pedido ya estaba cerrado." };
}

// Propósito: ¿queda cupo? Se cuenta en la base para que valga entre instancias de Vercel.
export async function usarCupo(db: BaseDeDatos, clave: string, maximo: number, ventanaSeg: number): Promise<boolean> {
  return db.rpc<boolean>("usar_cupo", { p_clave: clave, p_maximo: maximo, p_ventana_seg: ventanaSeg });
}

// Propósito: identificar al visitante para los cupos sin guardar su IP en claro.
export function huellaVisitante(request: Request): string {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "sin-ip";
  return createHash("sha256").update(ip).digest("hex").slice(0, 24);
}
