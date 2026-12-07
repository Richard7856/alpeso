import { Webhook } from "standardwebhooks";
import { describe, expect, it } from "vitest";
import { consultarCobro, crearCobro } from "@/server/cobros";
import { procesarWebhook } from "@/server/webhook";
import { crearEntorno } from "./apoyo";

// Secreto inventado para pruebas (base64 de texto fijo). No es un secreto real.
const SECRETO = `whsec_${Buffer.from("secreto-de-prueba-alpeso-0123456789").toString("base64")}`;

// Propósito: armar un webhook firmado igual que lo haría Pey.
function firmar(evento: unknown, webhookId: string, secreto = SECRETO, cuando = new Date()) {
  const cuerpoCrudo = JSON.stringify(evento);
  const firma = new Webhook(secreto).sign(webhookId, cuando, cuerpoCrudo);
  const headers = new Headers({
    "webhook-id": webhookId,
    "webhook-timestamp": String(Math.floor(cuando.getTime() / 1000)),
    "webhook-signature": firma,
  });
  return { cuerpoCrudo, headers };
}

// Propósito: evento con la forma documentada en docs.pey.mx/docs/webhooks/codi/qr/.
function eventoPago(cambios: Record<string, unknown> = {}) {
  return {
    amount: 0.01,
    apiKeyId: "01M3QMMR6X9CBVDY1SF3G8QWNW",
    codiQrId: "qr1",
    concept: "Prueba",
    datePaid: 1790724818,
    metadata: { trackingKey: "0192191042" },
    numRef: "34567",
    transactionId: "tx1",
    type: "codi.qr.payment_received",
    ...cambios,
  };
}

async function entornoConCobro(monto = 1) {
  const e = await crearEntorno();
  const r = await crearCobro(e.deps, { montoCentavos: monto, concepto: "Prueba" });
  if (!r.ok) throw new Error(r.mensaje);
  return { ...e, cobroId: r.cobro.cobro_id };
}

describe("webhook de Pey", () => {
  it("con firma válida marca el cobro y la cuenta como pagada", async () => {
    const e = await entornoConCobro();
    const r = await procesarWebhook({ ...firmar(eventoPago(), "msg_1"), secreto: SECRETO, db: e.db });

    expect(r).toEqual({ status: 200, cuerpo: { ok: true, resultado: "registrado" } });
    const cobro = await consultarCobro(e.deps, e.cobroId);
    expect(cobro?.estado).toBe("pagada");
    expect(cobro?.estado_cuenta).toBe("pagada");
    expect(cobro?.pagos).toBe(1);
  });

  it("reenviar el mismo webhook no duplica nada", async () => {
    const e = await entornoConCobro();
    const envio = firmar(eventoPago(), "msg_1");
    await procesarWebhook({ ...envio, secreto: SECRETO, db: e.db });
    const segundo = await procesarWebhook({ ...envio, secreto: SECRETO, db: e.db });

    expect(segundo).toEqual({ status: 200, cuerpo: { ok: true, resultado: "duplicado" } });
    const { rows } = await e.pg.query<{ pagos: number; eventos: number }>(
      "select (select count(*)::int from pagos) as pagos, (select count(*)::int from webhook_eventos) as eventos",
    );
    expect(rows[0]).toEqual({ pagos: 1, eventos: 1 });
  });

  it("la misma transacción por webhook y por consulta cuenta una sola vez", async () => {
    const e = await entornoConCobro();
    e.pey.transacciones.set("qr1", [{ id: "tx1", status: "PAID", amount: 0.01, datePaid: 1790724818 }]);
    await procesarWebhook({ ...firmar(eventoPago(), "msg_1"), secreto: SECRETO, db: e.db });
    // Otro webhook-id con la misma transacción: no debe sumar un segundo pago.
    const repetido = await procesarWebhook({ ...firmar(eventoPago(), "msg_2"), secreto: SECRETO, db: e.db });

    expect(repetido.cuerpo.resultado).toBe("duplicado");
    expect((await consultarCobro(e.deps, e.cobroId))?.pagos).toBe(1);
  });

  it("rechaza firma hecha con otro secreto y no toca el cobro", async () => {
    const e = await entornoConCobro();
    const otro = `whsec_${Buffer.from("otro-secreto-distinto-9876543210").toString("base64")}`;
    const r = await procesarWebhook({ ...firmar(eventoPago(), "msg_1", otro), secreto: SECRETO, db: e.db });

    expect(r.status).toBe(401);
    expect((await consultarCobro(e.deps, e.cobroId))?.estado).toBe("esperando_pago");
  });

  it("rechaza un cuerpo alterado después de firmar", async () => {
    const e = await entornoConCobro();
    const envio = firmar(eventoPago(), "msg_1");
    const alterado = envio.cuerpoCrudo.replace('"qr1"', '"qr9"');
    const r = await procesarWebhook({ cuerpoCrudo: alterado, headers: envio.headers, secreto: SECRETO, db: e.db });
    expect(r.status).toBe(401);
  });

  it("rechaza un webhook viejo reenviado (timestamp fuera de tolerancia)", async () => {
    const e = await entornoConCobro();
    const hace1h = new Date(Date.now() - 60 * 60 * 1000);
    const r = await procesarWebhook({ ...firmar(eventoPago(), "msg_1", SECRETO, hace1h), secreto: SECRETO, db: e.db });
    expect(r.status).toBe(401);
  });

  it("rechaza si faltan los encabezados de firma", async () => {
    const e = await entornoConCobro();
    const r = await procesarWebhook({
      cuerpoCrudo: JSON.stringify(eventoPago()),
      headers: new Headers(),
      secreto: SECRETO,
      db: e.db,
    });
    expect(r.status).toBe(400);
  });

  it("un segundo pago real sobre el mismo QR se reporta como pago_extra", async () => {
    const e = await entornoConCobro();
    await procesarWebhook({ ...firmar(eventoPago(), "msg_1"), secreto: SECRETO, db: e.db });
    const r = await procesarWebhook({
      ...firmar(eventoPago({ transactionId: "tx2" }), "msg_2"),
      secreto: SECRETO,
      db: e.db,
    });

    expect(r.cuerpo.resultado).toBe("pago_extra");
    const cobro = await consultarCobro(e.deps, e.cobroId);
    expect(cobro?.estado).toBe("pagada");
    expect(cobro?.pagos).toBe(2);
  });

  it("un pago por otro monto no marca pagada y pide revisión", async () => {
    const e = await entornoConCobro(500);
    const r = await procesarWebhook({
      ...firmar(eventoPago({ amount: 4 }), "msg_1"),
      secreto: SECRETO,
      db: e.db,
    });

    expect(r.cuerpo.resultado).toBe("monto_distinto");
    const cobro = await consultarCobro(e.deps, e.cobroId);
    expect(cobro?.estado).toBe("esperando_pago");
    expect(cobro?.requiere_revision).toBe(true);
  });

  it("acepta sin efecto un QR que no es nuestro y eventos de otro tipo", async () => {
    const e = await entornoConCobro();
    const ajeno = await procesarWebhook({
      ...firmar(eventoPago({ codiQrId: "ajeno" }), "msg_1"),
      secreto: SECRETO,
      db: e.db,
    });
    const otroTipo = await procesarWebhook({
      ...firmar({ type: "payment_link.status_updated" }, "msg_2"),
      secreto: SECRETO,
      db: e.db,
    });

    expect(ajeno).toEqual({ status: 200, cuerpo: { ok: true, resultado: "cobro_desconocido" } });
    expect(otroTipo.status).toBe(200);
    expect((await consultarCobro(e.deps, e.cobroId))?.estado).toBe("esperando_pago");
  });
});
