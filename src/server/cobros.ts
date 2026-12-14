// Lógica de cobro CoDi: crear, consultar (con plan B) y cancelar.
// No conoce Next ni Supabase: recibe la base y el cliente de Pey ya armados,
// para poder probarse completa sin red.

import { randomInt } from "node:crypto";
import { pesosACentavos } from "@/lib/dinero";
import { ErrorPey } from "./pey";
import type { BaseDeDatos, ClientePey, Cobro, ResultadoPago } from "./tipos";

// Pey exige mínimo 360 s cuando hay expiración. Usamos el mínimo: mientras el
// QR viva se puede pagar otra vez, así que entre más corto, menos riesgo de doble pago.
export const EXPIRACION_SEG = 360;

// Plan B: primera consulta a Pey a los 10 s y luego cada 10 s. El webhook suele
// llegar antes; esto solo cubre el caso de que no llegue. No más seguido porque
// Pey limita llamadas (429) y el límite exacto no está documentado.
const INTERVALO_CONSULTA_SEG = 10;

// Margen tras el vencimiento antes de declarar "no pagado": nuestro reloj y el
// de Banxico no están sincronizados y un pago puede confirmarse segundos después.
const GRACIA_VENCIMIENTO_MS = 20_000;

export const MENSAJE_LIMITE =
  "La cuenta excede el límite por operación de CoDi. Cobra una parte en efectivo o divide la cuenta.";

export interface Dependencias {
  db: BaseDeDatos;
  pey: ClientePey;
  ahora: () => Date;
  // Tope por operación en centavos. null = sin tope configurado (el límite
  // oficial de CoDi sigue por confirmar; no se inventa un número).
  limiteCentavos: number | null;
}

export type ResultadoCrear =
  | { ok: true; cobro: Cobro }
  | { ok: false; status: number; mensaje: string };

// Propósito: abrir una cuenta por un monto y obtener su QR CoDi.
export async function crearCobro(
  deps: Dependencias,
  entrada: { montoCentavos: unknown; concepto: unknown },
): Promise<ResultadoCrear> {
  const monto = entrada.montoCentavos;
  if (typeof monto !== "number" || !Number.isInteger(monto) || monto < 1) {
    return { ok: false, status: 400, mensaje: "El monto debe ser un entero de centavos mayor a 0." };
  }
  if (deps.limiteCentavos !== null && monto > deps.limiteCentavos) {
    return {
      ok: false,
      status: 400,
      mensaje: MENSAJE_LIMITE,
    };
  }

  const concepto =
    typeof entrada.concepto === "string" && entrada.concepto.trim() !== ""
      ? entrada.concepto.trim().slice(0, 40)
      : "AlPeso";

  const numRef = generarNumRef();

  const { cobro_id: cobroId } = await deps.db.rpc<{ cobro_id: string }>("crear_cobro", {
    p_monto_centavos: monto,
    p_concepto: concepto,
    p_num_ref: numRef,
  });

  return emitirQr(deps, { cobroId, montoCentavos: monto, concepto, numRef });
}

// Propósito: referencia numérica de 1 a 7 dígitos, como pide Pey. Aleatoria
// porque solo sirve para que el banco no rechace; la identidad del cobro es codi_qr_id.
export function generarNumRef(): string {
  return String(randomInt(1, 10_000_000));
}

// Propósito: pedir a Pey el QR de un cobro que ya está guardado en 'creando' y
// activarlo. Lo comparten el cobro por monto libre (M1) y la cuenta por
// productos (M2): así solo existe un camino hacia Pey.
export async function emitirQr(
  deps: Dependencias,
  datos: {
    cobroId: string;
    montoCentavos: number;
    concepto: string;
    numRef: string;
    // CLABE de la tienda registrada en Pey; null = cuenta de la API key (tienda demo).
    bankAccountId?: string | null;
  },
): Promise<ResultadoCrear> {
  const { cobroId } = datos;
  try {
    const qr = await deps.pey.crearQr({
      montoCentavos: datos.montoCentavos,
      concepto: datos.concepto,
      numRef: datos.numRef,
      expiracionSeg: EXPIRACION_SEG,
      cobroId,
      bankAccountId: datos.bankAccountId ?? null,
    });

    await deps.db.rpc("activar_cobro", {
      p_cobro_id: cobroId,
      p_codi_qr_id: qr.codiQrId,
      p_qr_string: qr.qrString,
      p_expira_en: new Date(deps.ahora().getTime() + EXPIRACION_SEG * 1000).toISOString(),
    });
  } catch (error) {
    await deps.db.rpc("descartar_cobro", { p_cobro_id: cobroId });

    if (error instanceof ErrorPey) {
      console.error("[pey] crearQr falló", {
        status: error.status,
        tipo: error.tipo,
        requestId: error.requestId,
        mensaje: error.message,
      });
      return {
        ok: false,
        status: 502,
        mensaje: "No se pudo generar el QR de CoDi. Intenta de nuevo o cobra en efectivo.",
      };
    }
    throw error;
  }

  const cobro = await leerCobro(deps.db, cobroId);
  if (!cobro) throw new Error(`cobro ${cobroId} no encontrado después de crearlo`);
  return { ok: true, cobro };
}

// Propósito: validar el celular del cliente para CoDi push: 10 dígitos, como pide Pey.
// Acepta espacios o guiones al escribirlo; devuelve null si no sirve.
export function limpiarCelular(entrada: unknown): string | null {
  if (typeof entrada !== "string") return null;
  const digitos = entrada.replace(/[\s-]/g, "");
  return /^[0-9]{10}$/.test(digitos) ? digitos : null;
}

// Propósito: mandar a Pey el cobro push de un cobro ya guardado en 'creando'.
// Mismo patrón que emitirQr: si Pey falla, el cobro se descarta y no queda colgado.
export async function emitirPush(
  deps: Dependencias,
  datos: {
    cobroId: string;
    montoCentavos: number;
    concepto: string;
    numRef: string;
    celular: string;
    bankAccountId?: string | null;
  },
): Promise<ResultadoCrear> {
  const { cobroId } = datos;
  try {
    const push = await deps.pey.crearPush({
      montoCentavos: datos.montoCentavos,
      celular: datos.celular,
      concepto: datos.concepto,
      numRef: datos.numRef,
      expiracionSeg: EXPIRACION_SEG,
      cobroId,
      bankAccountId: datos.bankAccountId ?? null,
    });

    await deps.db.rpc("activar_cobro_push", {
      p_cobro_id: cobroId,
      p_transaction_id: push.transactionId,
      p_celular_final: datos.celular.slice(-4),
      p_expira_en: new Date(deps.ahora().getTime() + EXPIRACION_SEG * 1000).toISOString(),
    });
  } catch (error) {
    await deps.db.rpc("descartar_cobro", { p_cobro_id: cobroId });

    if (error instanceof ErrorPey) {
      // Sin el número: es dato personal del cliente y no hace falta para diagnosticar.
      console.error("[pey] crearPush falló", {
        status: error.status,
        tipo: error.tipo,
        requestId: error.requestId,
        mensaje: error.message,
      });
      return {
        ok: false,
        status: 502,
        mensaje: "No se pudo mandar el cobro al celular. Revisa el número o cobra con QR.",
      };
    }
    throw error;
  }

  const cobro = await leerCobro(deps.db, cobroId);
  if (!cobro) throw new Error(`cobro ${cobroId} no encontrado después de crearlo`);
  return { ok: true, cobro };
}

// Propósito: leer un cobro por id. null si no existe.
export async function leerCobro(db: BaseDeDatos, cobroId: string): Promise<Cobro | null> {
  return db.rpc<Cobro | null>("leer_cobro", { p_cobro_id: cobroId });
}

// Propósito: registrar un pago que Pey confirma, por webhook o por consulta.
// Es el único camino para que un cobro pase a 'pagada'.
export async function registrarPago(
  db: BaseDeDatos,
  pago: {
    codiQrId: string;
    transactionId: string;
    montoPesos: number;
    pagadoEnUnix: number;
    origen: "webhook" | "consulta";
    webhookId?: string;
    tipo?: string;
    payload?: unknown;
  },
): Promise<ResultadoPago> {
  const { resultado } = await db.rpc<{ resultado: ResultadoPago }>("registrar_pago", {
    p_codi_qr_id: pago.codiQrId,
    p_transaction_id: pago.transactionId,
    p_monto_centavos: pesosACentavos(pago.montoPesos),
    p_pagado_en: new Date(pago.pagadoEnUnix * 1000).toISOString(),
    p_origen: pago.origen,
    p_webhook_id: pago.webhookId ?? null,
    p_tipo: pago.tipo ?? null,
    p_payload: pago.payload ?? null,
  });
  return resultado;
}

// Propósito: preguntar a Pey por los pagos de un cobro (QR o push) y registrar los confirmados.
// Devuelve false si Pey no respondió, para no declarar "no pagado" a ciegas.
async function consultarPey(deps: Dependencias, cobro: Cobro): Promise<boolean> {
  const codiQrId = cobro.codi_qr_id;
  if (!codiQrId) return true;
  try {
    // Push: codi_qr_id es el transactionId de Pey (ver migración 0006).
    const transacciones =
      cobro.tipo === "push"
        ? [await deps.pey.leerTransaccion(codiQrId)].filter((t): t is NonNullable<typeof t> => t !== null)
        : await deps.pey.listarTransaccionesQr(codiQrId);
    for (const t of transacciones) {
      if (t.status !== "PAID") continue;
      await registrarPago(deps.db, {
        codiQrId,
        transactionId: t.id,
        montoPesos: t.amount,
        // datePaid solo viene en pagadas; si faltara, la hora de registro es la mejor aproximación.
        pagadoEnUnix: t.datePaid ?? Math.floor(deps.ahora().getTime() / 1000),
        origen: "consulta",
      });
    }
    return true;
  } catch (error) {
    console.error("[pey] consulta de transacciones falló", {
      codiQrId,
      mensaje: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

// Propósito: devolver el estado actual de un cobro para la pantalla del vendedor.
// De paso ejecuta el plan B (consultar a Pey) y cierra el cobro si ya venció.
export async function consultarCobro(deps: Dependencias, cobroId: string): Promise<Cobro | null> {
  const cobro = await leerCobro(deps.db, cobroId);
  if (!cobro || cobro.estado !== "esperando_pago" || !cobro.codi_qr_id || !cobro.expira_en) {
    return cobro;
  }

  const vencido =
    deps.ahora().getTime() > new Date(cobro.expira_en).getTime() + GRACIA_VENCIMIENTO_MS;

  if (vencido) {
    // Última consulta antes de cerrar: si el webhook se perdió y el cliente sí
    // pagó, aquí se rescata. Si Pey no responde, no cerramos todavía.
    const peyRespondio = await consultarPey(deps, cobro);
    if (peyRespondio) {
      await deps.db.rpc("cerrar_cobro", { p_cobro_id: cobroId, p_estado: "fallida" });
    }
    return leerCobro(deps.db, cobroId);
  }

  const { toca } = await deps.db.rpc<{ toca: boolean }>("reclamar_consulta", {
    p_cobro_id: cobroId,
    p_intervalo_seg: INTERVALO_CONSULTA_SEG,
  });
  if (!toca) return cobro;

  await consultarPey(deps, cobro);
  return leerCobro(deps.db, cobroId);
}

// Propósito: el vendedor cancela un cobro que sigue esperando pago.
// Pey no tiene endpoint para anular un QR: sigue pagable hasta que expira. Por
// eso se consulta antes de cancelar y, si llega un pago tardío, registrar_pago
// lo marca pagada de todos modos.
export async function cancelarCobro(deps: Dependencias, cobroId: string): Promise<Cobro | null> {
  const cobro = await leerCobro(deps.db, cobroId);
  if (!cobro) return null;

  if (cobro.estado === "esperando_pago" && cobro.codi_qr_id) {
    await consultarPey(deps, cobro);
    await deps.db.rpc("cerrar_cobro", { p_cobro_id: cobroId, p_estado: "cancelada" });
  }
  return leerCobro(deps.db, cobroId);
}
