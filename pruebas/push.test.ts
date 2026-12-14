import { Webhook } from "standardwebhooks";
import { describe, expect, it } from "vitest";
import { consultarCobro, limpiarCelular } from "@/server/cobros";
import { cobrarCuenta, listarProductos } from "@/server/cuentas";
import { crearPedido, leerPedido } from "@/server/pedidos";
import { cobroPublico } from "@/server/respuesta";
import { TIENDA_DEMO } from "@/server/tiendas";
import { procesarWebhook } from "@/server/webhook";
import { crearEntorno } from "./apoyo";

// Secreto inventado para pruebas (base64 de texto fijo). No es un secreto real.
const SECRETO = `whsec_${Buffer.from("secreto-de-prueba-alpeso-0123456789").toString("base64")}`;

// Propósito: webhook firmado igual que lo haría Pey.
function firmar(evento: unknown, webhookId: string) {
  const cuerpoCrudo = JSON.stringify(evento);
  const cuando = new Date();
  const headers = new Headers({
    "webhook-id": webhookId,
    "webhook-timestamp": String(Math.floor(cuando.getTime() / 1000)),
    "webhook-signature": new Webhook(SECRETO).sign(webhookId, cuando, cuerpoCrudo),
  });
  return { cuerpoCrudo, headers };
}

// Propósito: evento con la forma documentada en docs.pey.mx/docs/webhooks/codi/pn/.
function eventoPush(transactionId: string, amount: number) {
  return {
    amount,
    apiKeyId: "01M3QMMR6X9CBVDY1SF3G8QWNW",
    concept: "Prueba",
    datePaid: 1790724758,
    metadata: { trackingKey: "0192191042" },
    numRef: "4567",
    transactionId,
    type: "codi.pn.payment_received",
  };
}

// Propósito: cuenta de la tienda demo cobrada con push a un celular.
async function cuentaPush(e: Awaited<ReturnType<typeof crearEntorno>>, celular: unknown = "55 1234-5678") {
  const [producto] = await listarProductos(e.db, TIENDA_DEMO);
  return cobrarCuenta(
    e.deps,
    {
      formaPago: "codi",
      etiqueta: "Cliente 1",
      celular,
      renglones: [{ producto_id: producto.id, gramos_cobrados: 1000, gramos_entregados: 1200 }],
    },
    TIENDA_DEMO,
  );
}

describe("CoDi push", () => {
  it("valida el celular: 10 dígitos, con espacios o guiones", () => {
    expect(limpiarCelular("55 1234-5678")).toBe("5512345678");
    expect(limpiarCelular("551234567")).toBeNull();
    expect(limpiarCelular("+525512345678")).toBeNull();
    expect(limpiarCelular(5512345678)).toBeNull();
  });

  it("manda el cobro a Pey con el monto de la base y guarda solo el final del celular", async () => {
    const e = await crearEntorno();
    const r = await cuentaPush(e);
    expect(r.ok).toBe(true);
    if (!r.ok || r.forma !== "codi") return;
    expect(e.pey.pushes).toEqual([{ celular: "5512345678", montoCentavos: r.cobro.monto_centavos, transactionId: "pn1" }]);
    expect(r.cobro).toMatchObject({ estado: "esperando_pago", tipo: "push", celular_final: "5678", qr_string: null });
    // El número completo no llega al navegador.
    expect(JSON.stringify(cobroPublico(r.cobro))).not.toContain("5512345678");
  });

  it("rechaza un celular inválido sin crear cuenta ni llamar a Pey", async () => {
    const e = await crearEntorno();
    const r = await cuentaPush(e, "123");
    expect(r).toMatchObject({ ok: false, status: 400 });
    expect(e.pey.llamadasCrear).toBe(0);
  });

  it("si Pey rechaza el push, el cobro se descarta y avisa", async () => {
    const e = await crearEntorno();
    e.pey.fallarAlCrear = true;
    const r = await cuentaPush(e);
    expect(r).toMatchObject({ ok: false, status: 502 });
  });

  it("el webhook codi.pn marca pagada una sola vez aunque llegue dos veces y el plan B consulte", async () => {
    const e = await crearEntorno();
    const r = await cuentaPush(e);
    if (!r.ok || r.forma !== "codi") throw new Error("sin cobro");
    const pesos = r.cobro.monto_centavos / 100;

    const evento = firmar(eventoPush("pn1", pesos), "msg_pn_1");
    const primero = await procesarWebhook({ ...evento, secreto: SECRETO, db: e.db });
    expect(primero.cuerpo).toMatchObject({ resultado: "registrado" });
    const repetido = await procesarWebhook({ ...evento, secreto: SECRETO, db: e.db });
    expect(repetido.cuerpo).toMatchObject({ resultado: "duplicado" });

    // Pey también lo reporta por consulta: mismo transactionId, no cuenta doble.
    e.pey.transaccionesPush.set("pn1", { id: "pn1", status: "PAID", amount: pesos, datePaid: 1790724758 });
    await e.pg.exec("update cobros set ultima_consulta_pey = null, creado_en = now() - interval '30 seconds'");
    const final = await consultarCobro(e.deps, r.cobro.cobro_id);
    expect(final).toMatchObject({ estado: "pagada", estado_cuenta: "pagada", pagos: 1 });
  });

  it("plan B: si el webhook no llega, la consulta de la transacción lo marca pagado", async () => {
    const e = await crearEntorno();
    const r = await cuentaPush(e);
    if (!r.ok || r.forma !== "codi") throw new Error("sin cobro");
    e.pey.transaccionesPush.set("pn1", { id: "pn1", status: "PAID", amount: r.cobro.monto_centavos / 100, datePaid: 1790724758 });
    await e.pg.exec("update cobros set creado_en = now() - interval '30 seconds'");
    const final = await consultarCobro(e.deps, r.cobro.cobro_id);
    expect(final).toMatchObject({ estado: "pagada", pagos: 1 });
  });

  it("un monto distinto no marca pagada: queda para revisión", async () => {
    const e = await crearEntorno();
    const r = await cuentaPush(e);
    if (!r.ok || r.forma !== "codi") throw new Error("sin cobro");
    const res = await procesarWebhook({ ...firmar(eventoPush("pn1", 0.01), "msg_pn_2"), secreto: SECRETO, db: e.db });
    expect(res.cuerpo).toMatchObject({ resultado: "monto_distinto" });
    const cobro = await consultarCobro(e.deps, r.cobro.cobro_id);
    expect(cobro).toMatchObject({ estado: "esperando_pago", requiere_revision: true });
  });

  it("pedido en línea con celular: push y tope de 3 cobros por número por hora", async () => {
    const e = await crearEntorno();
    const [producto] = await listarProductos(e.db, TIENDA_DEMO);
    const pedir = () =>
      crearPedido(e.deps, TIENDA_DEMO, {
        cliente: "Mary",
        forma: "codi",
        celular: "5512345678",
        renglones: [{ producto_id: producto.id, cantidad: 1000 }],
      });
    const primero = await pedir();
    expect(primero.ok).toBe(true);
    if (!primero.ok) return;
    expect(await leerPedido(e.db, primero.id)).toMatchObject({ pago: "esperando_pago" });
    expect(e.pey.pushes).toHaveLength(1);
    await pedir();
    await pedir();
    expect(await pedir()).toMatchObject({ ok: false, status: 429 });
    expect(e.pey.pushes).toHaveLength(3);
  });
});
