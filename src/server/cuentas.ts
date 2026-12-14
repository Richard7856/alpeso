// Cuentas por productos (M2) con pilón (M3) y resumen del día.
// El celular manda producto y gramos; aquí se valida la forma y la base
// calcula los importes con sus propios precios.

import { emitirPush, emitirQr, generarNumRef, limpiarCelular, MENSAJE_LIMITE, type Dependencias } from "./cobros";
import { esUuid } from "./respuesta";
import { TIENDA_DEMO } from "./tiendas";
import type { BaseDeDatos, Cobro } from "./tipos";

export type Unidad = "kg" | "pieza";

export interface Producto {
  id: string;
  nombre: string;
  // Precio por kg, o por pieza si unidad = "pieza".
  precio_kg_centavos: number;
  unidad: Unidad;
  // En milésimas de la unidad (gramos o milésimas de pieza); null = sin inventario.
  existencia: number | null;
  minimo: number | null;
}

export interface RenglonEntrada {
  producto_id: string;
  gramos_cobrados: number;
  gramos_entregados: number;
}

export interface ResumenVentas {
  cuentas: number;
  total_centavos: number;
  efectivo_centavos: number;
  codi_centavos: number;
  // Devuelto en el periodo; sale en efectivo de la caja (Pey no tiene reembolsos).
  devoluciones_centavos: number;
  // Solo productos por kg; las piezas van aparte (sumarlas no tendría sentido).
  gramos_cobrados: number;
  pilon_gramos: number;
  piezas_cobradas: number;
  pilon_piezas: number;
  pilon_valor_centavos: number;
  por_producto: Array<{
    nombre: string;
    unidad: Unidad;
    gramos_cobrados: number;
    pilon_gramos: number;
    importe_centavos: number;
    pilon_valor_centavos: number;
  }>;
}

// Topes de cordura: una cuenta de tianguis no tiene 60 renglones ni 200 kg de
// un producto. Sin tope, un cuerpo enorme pondría a trabajar a la base de gratis.
const MAX_RENGLONES = 60;
const MAX_GRAMOS = 200_000;

// CDMX está en UTC−6 todo el año (México quitó el horario de verano en 2022).
// Fijo y no con zona horaria del sistema: el servidor de Vercel corre en UTC.
const DESFASE_CDMX_MS = 6 * 60 * 60 * 1000;

export type ResultadoCuenta =
  | { ok: true; forma: "codi"; cobro: Cobro }
  | { ok: true; forma: "efectivo"; cuentaId: string; totalCentavos: number }
  | { ok: false; status: number; mensaje: string };

// Propósito: lista de productos activos para los botones.
export async function listarProductos(db: BaseDeDatos, tiendaId: string = TIENDA_DEMO): Promise<Producto[]> {
  return db.rpc<Producto[]>("listar_productos", { p_tienda_id: tiendaId });
}

// Propósito: revisar que lo que mandó el celular tenga forma de renglones.
// Devuelve solo los tres campos conocidos: cualquier "precio" o "importe" que
// venga pegado se descarta aquí y nunca llega a la base.
export function validarRenglones(entrada: unknown): RenglonEntrada[] | string {
  if (!Array.isArray(entrada) || entrada.length === 0) return "La cuenta no tiene productos.";
  if (entrada.length > MAX_RENGLONES) return `Una cuenta admite máximo ${MAX_RENGLONES} renglones.`;

  const renglones: RenglonEntrada[] = [];
  for (const crudo of entrada) {
    const r = crudo as Partial<Record<keyof RenglonEntrada, unknown>> | null;
    const cobrados = r?.gramos_cobrados;
    const entregados = r?.gramos_entregados;
    if (
      typeof r?.producto_id !== "string" ||
      !esUuid(r.producto_id) ||
      typeof cobrados !== "number" ||
      !Number.isInteger(cobrados) ||
      typeof entregados !== "number" ||
      !Number.isInteger(entregados)
    ) {
      return "Hay un renglón con datos inválidos.";
    }
    if (cobrados < 1 || cobrados > MAX_GRAMOS) return "Hay un renglón con un peso inválido.";
    // El pilón es regalo: entregar menos de lo cobrado sería cobrar de más.
    if (entregados < cobrados || entregados > MAX_GRAMOS) {
      return "Lo entregado no puede ser menor que lo cobrado.";
    }
    renglones.push({ producto_id: r.producto_id, gramos_cobrados: cobrados, gramos_entregados: entregados });
  }
  return renglones;
}

// Propósito: concepto que ve el cliente en su banco. Solo letras, números y
// espacios del nombre de la cuenta: es texto que viaja a Pey y al banco.
function armarConcepto(etiqueta: unknown): string {
  const limpia = typeof etiqueta === "string" ? etiqueta.replace(/[^\p{L}\p{N} ]/gu, "").trim() : "";
  return (limpia ? `AlPeso ${limpia}` : "AlPeso").slice(0, 40);
}

const MENSAJES: Record<string, string> = {
  sin_renglones: "La cuenta no tiene productos.",
  producto_desconocido: "Un producto de la cuenta ya no está en la lista. Recarga la página.",
  pieza_fraccionada: "Un producto por pieza tiene una cantidad que no es pieza entera.",
  renglon_sin_importe: "Hay un renglón tan pequeño que su importe es $0.00.",
  excede_limite: MENSAJE_LIMITE,
  total_invalido: "El total de la cuenta es demasiado grande.",
  tienda_desconocida: "La tienda no existe.",
  codi_inactivo: "Tu CoDi todavía no está activo: Banxico tarda hasta 5 días hábiles. Mientras, cobra en efectivo.",
};

// Propósito: cerrar una cuenta armada en el celular: con QR CoDi o en efectivo.
export async function cobrarCuenta(
  deps: Dependencias,
  // celular: si viene, el cobro CoDi se manda como push a ese número en vez de QR.
  entrada: { renglones: unknown; etiqueta: unknown; formaPago: unknown; celular?: unknown },
  // Ya autorizada por quien llama (la ruta revisa la llave del dueño).
  tiendaId: string = TIENDA_DEMO,
): Promise<ResultadoCuenta> {
  const forma = entrada.formaPago;
  if (forma !== "codi" && forma !== "efectivo") {
    return { ok: false, status: 400, mensaje: "Forma de pago inválida." };
  }
  const renglones = validarRenglones(entrada.renglones);
  if (typeof renglones === "string") return { ok: false, status: 400, mensaje: renglones };
  const quierePush = forma === "codi" && entrada.celular !== undefined && entrada.celular !== null && entrada.celular !== "";
  const celular = quierePush ? limpiarCelular(entrada.celular) : null;
  if (quierePush && !celular) {
    return { ok: false, status: 400, mensaje: "El celular debe tener 10 dígitos." };
  }

  const concepto = armarConcepto(entrada.etiqueta);
  const numRef = forma === "codi" ? generarNumRef() : null;

  const creada = await deps.db.rpc<{
    ok: boolean;
    motivo?: string;
    cuenta_id?: string;
    cobro_id?: string | null;
    total_centavos?: number;
    bank_account_id?: string | null;
  }>("crear_cuenta", {
    p_renglones: renglones,
    p_concepto: concepto,
    p_forma_pago: forma,
    p_num_ref: numRef,
    p_limite_centavos: deps.limiteCentavos,
    p_tienda_id: tiendaId,
  });

  if (!creada.ok || !creada.cuenta_id || typeof creada.total_centavos !== "number") {
    return {
      ok: false,
      status: 400,
      mensaje: MENSAJES[creada.motivo ?? ""] ?? "No se pudo guardar la cuenta.",
    };
  }

  if (forma === "efectivo") {
    return { ok: true, forma, cuentaId: creada.cuenta_id, totalCentavos: creada.total_centavos };
  }

  if (!creada.cobro_id || !numRef) throw new Error("crear_cuenta no devolvió cobro para CoDi");
  // El monto que va a Pey es el que calculó la base, no uno que haya mandado el celular.
  const datos = {
    cobroId: creada.cobro_id,
    montoCentavos: creada.total_centavos,
    concepto,
    numRef,
    bankAccountId: creada.bank_account_id ?? null,
  };
  const emitido = celular ? await emitirPush(deps, { ...datos, celular }) : await emitirQr(deps, datos);
  return emitido.ok ? { ok: true, forma, cobro: emitido.cobro } : emitido;
}

// Propósito: inicio y fin del día de hoy en hora de CDMX, como instantes exactos.
export function limitesDelDia(ahora: Date): { desde: Date; hasta: Date } {
  const local = new Date(ahora.getTime() - DESFASE_CDMX_MS);
  const medianoche = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const desde = new Date(medianoche + DESFASE_CDMX_MS);
  return { desde, hasta: new Date(desde.getTime() + 24 * 60 * 60 * 1000) };
}

// Propósito: "ventas de hoy": total vendido y pilón regalado en el día de CDMX.
export async function resumenDeHoy(
  deps: Pick<Dependencias, "db" | "ahora">,
  tiendaId: string = TIENDA_DEMO,
): Promise<ResumenVentas> {
  const { desde, hasta } = limitesDelDia(deps.ahora());
  return deps.db.rpc<ResumenVentas>("resumen_ventas", {
    p_desde: desde.toISOString(),
    p_hasta: hasta.toISOString(),
    p_tienda_id: tiendaId,
  });
}
