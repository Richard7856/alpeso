import { describe, expect, it } from "vitest";
import { cancelarCobro, consultarCobro, crearCobro, EXPIRACION_SEG } from "@/server/cobros";
import { crearEntorno } from "./apoyo";

// Propósito: crear un cobro válido o tronar la prueba si no se pudo.
async function cobroListo(entorno: Awaited<ReturnType<typeof crearEntorno>>, monto = 1) {
  const r = await crearCobro(entorno.deps, { montoCentavos: monto, concepto: "Prueba" });
  if (!r.ok) throw new Error(r.mensaje);
  return r.cobro;
}

describe("crear cobro", () => {
  it("crea la cuenta, pide el QR y queda esperando pago", async () => {
    const e = await crearEntorno();
    const cobro = await cobroListo(e);

    expect(cobro.estado).toBe("esperando_pago");
    expect(cobro.estado_cuenta).toBe("esperando_pago");
    expect(cobro.monto_centavos).toBe(1);
    expect(cobro.qr_string).toContain("qr1");
    expect(cobro.pagos).toBe(0);
  });

  it("rechaza montos que no son centavos enteros positivos sin llamar a Pey", async () => {
    const e = await crearEntorno();
    for (const malo of [0, -5, 1.5, "100", null, undefined, Number.NaN]) {
      const r = await crearCobro(e.deps, { montoCentavos: malo, concepto: "x" });
      expect(r.ok).toBe(false);
    }
    expect(e.pey.llamadasCrear).toBe(0);
  });

  it("avisa claro cuando la cuenta excede el límite configurado", async () => {
    const e = await crearEntorno();
    const r = await crearCobro({ ...e.deps, limiteCentavos: 1000 }, { montoCentavos: 1001, concepto: "x" });
    expect(r).toMatchObject({ ok: false, status: 400 });
    expect(e.pey.llamadasCrear).toBe(0);
  });

  it("si Pey falla, no deja la cuenta esperando un pago imposible", async () => {
    const e = await crearEntorno();
    e.pey.fallarAlCrear = true;
    const r = await crearCobro(e.deps, { montoCentavos: 500, concepto: "x" });

    expect(r).toMatchObject({ ok: false, status: 502 });
    const { rows } = await e.pg.query<{ cobro: string; cuenta: string }>(
      "select c.estado as cobro, cu.estado as cuenta from cobros c join cuentas cu on cu.id = c.cuenta_id",
    );
    expect(rows).toEqual([{ cobro: "fallida", cuenta: "abierta" }]);
  });
});

describe("plan B: consulta a Pey", () => {
  it("no consulta a Pey en los primeros segundos", async () => {
    const e = await crearEntorno();
    const cobro = await cobroListo(e);

    await consultarCobro(e.deps, cobro.cobro_id);
    await consultarCobro(e.deps, cobro.cobro_id);
    expect(e.pey.llamadasListar).toBe(0);
  });

  it("marca pagada si Pey reporta la transacción aunque no llegue webhook, y consulta una vez por intervalo", async () => {
    const e = await crearEntorno();
    const cobro = await cobroListo(e, 250);
    e.pey.transacciones.set("qr1", [{ id: "tx1", status: "PAID", amount: 2.5, datePaid: 1790000000 }]);
    await e.pg.exec("update cobros set creado_en = now() - interval '30 seconds'");

    const despues = await consultarCobro(e.deps, cobro.cobro_id);
    expect(despues?.estado).toBe("pagada");
    expect(despues?.estado_cuenta).toBe("pagada");
    expect(despues?.pagos).toBe(1);

    await consultarCobro(e.deps, cobro.cobro_id);
    expect(e.pey.llamadasListar).toBe(1);
  });

  it("ignora transacciones pendientes", async () => {
    const e = await crearEntorno();
    const cobro = await cobroListo(e);
    e.pey.transacciones.set("qr1", [{ id: "tx1", status: "PENDING", amount: 0.01 }]);
    await e.pg.exec("update cobros set creado_en = now() - interval '30 seconds'");

    const despues = await consultarCobro(e.deps, cobro.cobro_id);
    expect(despues?.estado).toBe("esperando_pago");
  });
});

describe("vencimiento y cancelación", () => {
  it("pasa a fallida cuando vence sin pago", async () => {
    const e = await crearEntorno();
    const cobro = await cobroListo(e);
    e.reloj.ahora = new Date(Date.now() + (EXPIRACION_SEG + 60) * 1000);

    const despues = await consultarCobro(e.deps, cobro.cobro_id);
    expect(despues?.estado).toBe("fallida");
    expect(despues?.estado_cuenta).toBe("fallida");
  });

  it("al vencer rescata un pago cuyo webhook se perdió", async () => {
    const e = await crearEntorno();
    const cobro = await cobroListo(e);
    e.pey.transacciones.set("qr1", [{ id: "tx1", status: "PAID", amount: 0.01, datePaid: 1790000000 }]);
    e.reloj.ahora = new Date(Date.now() + (EXPIRACION_SEG + 60) * 1000);

    const despues = await consultarCobro(e.deps, cobro.cobro_id);
    expect(despues?.estado).toBe("pagada");
  });

  it("no declara fallida si Pey no responde al vencer", async () => {
    const e = await crearEntorno();
    const cobro = await cobroListo(e);
    e.pey.fallarAlListar = true;
    e.reloj.ahora = new Date(Date.now() + (EXPIRACION_SEG + 60) * 1000);

    const despues = await consultarCobro(e.deps, cobro.cobro_id);
    expect(despues?.estado).toBe("esperando_pago");
  });

  it("cancela, y un pago tardío sobre el mismo QR igual cuenta", async () => {
    const e = await crearEntorno();
    const cobro = await cobroListo(e);

    const cancelado = await cancelarCobro(e.deps, cobro.cobro_id);
    expect(cancelado?.estado).toBe("cancelada");
    expect(cancelado?.estado_cuenta).toBe("cancelada");

    const { registrarPago } = await import("@/server/cobros");
    const resultado = await registrarPago(e.db, {
      codiQrId: "qr1",
      transactionId: "tx-tarde",
      montoPesos: 0.01,
      pagadoEnUnix: 1790000000,
      origen: "consulta",
    });
    expect(resultado).toBe("registrado");
    const final = await consultarCobro(e.deps, cobro.cobro_id);
    expect(final?.estado).toBe("pagada");
    expect(final?.estado_cuenta).toBe("pagada");
  });

  it("devuelve null para un cobro que no existe", async () => {
    const e = await crearEntorno();
    expect(await consultarCobro(e.deps, "00000000-0000-4000-8000-000000000000")).toBeNull();
  });
});
