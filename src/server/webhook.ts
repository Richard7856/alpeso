// Recepción de webhooks de Pey. Formato del evento y de la firma tomados de
// https://docs.pey.mx/docs/webhooks/introduction/, /docs/webhooks/codi/qr/ y /docs/webhooks/codi/pn/.

import { Webhook } from "standardwebhooks";
import { registrarPago } from "./cobros";
import type { BaseDeDatos } from "./tipos";

export interface RespuestaWebhook {
  status: number;
  cuerpo: Record<string, unknown>;
}

// Propósito: verificar la firma de un webhook, deduplicarlo y registrar el pago.
// Regla de respuestas: 2xx = "ya lo tengo, no reenvíes"; cualquier otra cosa
// hace que Pey reintente. Por eso un evento que no entendemos se responde 200
// (reintentar no lo arregla) y una falla nuestra de base se responde 500.
export async function procesarWebhook(entrada: {
  // Texto crudo tal como llegó: la firma se calcula sobre estos bytes exactos.
  // Si se hiciera JSON.parse y luego stringify, cambiarían espacios y la firma fallaría.
  cuerpoCrudo: string;
  headers: Headers;
  secreto: string;
  db: BaseDeDatos;
}): Promise<RespuestaWebhook> {
  const webhookId = entrada.headers.get("webhook-id");
  const timestamp = entrada.headers.get("webhook-timestamp");
  const firma = entrada.headers.get("webhook-signature");

  if (!webhookId || !timestamp || !firma) {
    return { status: 400, cuerpo: { error: "Faltan encabezados de Standard Webhooks." } };
  }

  try {
    // verify también rechaza timestamps viejos (más de 5 min): impide que alguien
    // que capturó un webhook real lo vuelva a mandar días después.
    new Webhook(entrada.secreto).verify(entrada.cuerpoCrudo, {
      "webhook-id": webhookId,
      "webhook-timestamp": timestamp,
      "webhook-signature": firma,
    });
  } catch {
    return { status: 401, cuerpo: { error: "Firma inválida." } };
  }

  let evento: Record<string, unknown>;
  try {
    evento = JSON.parse(entrada.cuerpoCrudo) as Record<string, unknown>;
  } catch {
    return { status: 200, cuerpo: { ok: true, resultado: "ignorado", motivo: "cuerpo no es JSON" } };
  }

  // Banxico activó la CLABE de una tienda: desde ahora puede cobrar con CoDi.
  // Pey solo manda este evento al pasar a ACTIVE (docs: webhooks/bank-account/updated).
  if (evento.type === "bank.account.updated") {
    const { bankAccountId, codiStatus } = evento;
    if (typeof bankAccountId !== "string" || !["PENDING", "PROCESSING", "ACTIVE", "ERROR"].includes(codiStatus as string)) {
      return { status: 200, cuerpo: { ok: true, resultado: "ignorado", motivo: "campos faltantes" } };
    }
    try {
      // El evento trae la CLABE completa; solo se guardan el id y el estado.
      const { resultado } = await entrada.db.rpc<{ resultado: string }>("registrar_evento_cuenta", {
        p_webhook_id: webhookId,
        p_tipo: evento.type,
        p_bank_account_id: bankAccountId,
        p_estado: codiStatus,
      });
      return { status: 200, cuerpo: { ok: true, resultado } };
    } catch (error) {
      console.error("[webhook] no se pudo registrar el estado de la cuenta", {
        webhookId,
        mensaje: error instanceof Error ? error.message : String(error),
      });
      return { status: 500, cuerpo: { error: "Error interno; reintentar." } };
    }
  }

  // Otros eventos (payment link) se aceptan sin hacer nada para que Pey no los reintente.
  if (evento.type !== "codi.qr.payment_received" && evento.type !== "codi.pn.payment_received") {
    return { status: 200, cuerpo: { ok: true, resultado: "ignorado", motivo: "tipo no manejado" } };
  }

  const { transactionId, amount, datePaid } = evento;
  // El push no trae codiQrId: su cobro se guardó con el transactionId como
  // identificador (migración 0006), así que se busca por ese mismo valor.
  const codiQrId = evento.type === "codi.pn.payment_received" ? transactionId : evento.codiQrId;
  if (
    typeof codiQrId !== "string" ||
    typeof transactionId !== "string" ||
    typeof amount !== "number" ||
    typeof datePaid !== "number"
  ) {
    console.error("[webhook] evento de pago con campos faltantes", { webhookId });
    return { status: 200, cuerpo: { ok: true, resultado: "ignorado", motivo: "campos faltantes" } };
  }

  try {
    const resultado = await registrarPago(entrada.db, {
      codiQrId,
      transactionId,
      montoPesos: amount,
      pagadoEnUnix: datePaid,
      origen: "webhook",
      webhookId,
      tipo: evento.type,
      payload: evento,
    });

    if (resultado !== "registrado" && resultado !== "duplicado") {
      // pago_extra, monto_distinto y cobro_desconocido significan dinero que
      // entró y no cuadra con una cuenta: hay que poder encontrarlo en los logs.
      console.warn("[webhook] pago que requiere atención", { webhookId, transactionId, resultado });
    }
    return { status: 200, cuerpo: { ok: true, resultado } };
  } catch (error) {
    console.error("[webhook] no se pudo registrar el pago", {
      webhookId,
      mensaje: error instanceof Error ? error.message : String(error),
    });
    return { status: 500, cuerpo: { error: "Error interno; reintentar." } };
  }
}
