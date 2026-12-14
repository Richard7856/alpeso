import { beforeEach, describe, expect, it } from "vitest";
import { formatearGramos, importeCentavos, textoAGramos } from "@/lib/cuenta";
import { registrarPago } from "@/server/cobros";
import { cobrarCuenta, limitesDelDia, listarProductos, resumenDeHoy } from "@/server/cuentas";
import { crearEntorno } from "./apoyo";

type Entorno = Awaited<ReturnType<typeof crearEntorno>>;

describe("pesos e importes", () => {
  it("redondea al centavo más cercano y el medio centavo sube", () => {
    // 350 g a $28.50/kg = $9.975 -> $9.98
    expect(importeCentavos(350, 2850)).toBe(998);
    // 333 g a $28.00/kg = $9.324 -> $9.32
    expect(importeCentavos(333, 2800)).toBe(932);
    expect(importeCentavos(1000, 2800)).toBe(2800);
  });

  it("convierte kilos tecleados a gramos sin decimales flotantes", () => {
    expect(textoAGramos("1.15")).toBe(1150);
    expect(textoAGramos("0.350")).toBe(350);
    expect(textoAGramos(".5")).toBe(500);
    expect(textoAGramos("2")).toBe(2000);
    expect(textoAGramos("1,25")).toBe(1250);
    expect(textoAGramos("")).toBeNull();
    expect(textoAGramos("0")).toBeNull();
    expect(textoAGramos("1.2345")).toBeNull();
    expect(textoAGramos("abc")).toBeNull();
  });

  it("muestra los gramos como los dice un vendedor", () => {
    expect(formatearGramos(350)).toBe("350 g");
    expect(formatearGramos(1000)).toBe("1 kg");
    expect(formatearGramos(1250)).toBe("1.25 kg");
    expect(formatearGramos(1005)).toBe("1.005 kg");
  });
});

describe("cuenta por productos", () => {
  let e: Entorno;
  let jitomate: string;
  let limon: string;

  beforeEach(async () => {
    e = await crearEntorno();
    const productos = await listarProductos(e.db);
    jitomate = productos.find((p) => p.nombre === "Jitomate")!.id;
    limon = productos.find((p) => p.nombre === "Limón")!.id;
  });

  it("lista los productos en el orden de los botones", async () => {
    const productos = await listarProductos(e.db);
    expect(productos.length).toBeGreaterThanOrEqual(12);
    expect(productos[0]).toMatchObject({ nombre: "Jitomate", precio_kg_centavos: 2800 });
  });

  it("calcula el total en el servidor e ignora cualquier precio que mande el celular", async () => {
    const r = await cobrarCuenta(e.deps, {
      formaPago: "codi",
      etiqueta: "Cliente 1",
      renglones: [
        // Un celular tramposo agrega campos de dinero: no deben contar.
        { producto_id: jitomate, gramos_cobrados: 1500, gramos_entregados: 1500, importe_centavos: 1, precio_kg_centavos: 1 },
        { producto_id: limon, gramos_cobrados: 250, gramos_entregados: 250 },
      ],
    });

    // 1.5 kg × $28 = $42.00; 250 g × $35 = $8.75
    expect(r).toMatchObject({ ok: true, forma: "codi" });
    if (!r.ok || r.forma !== "codi") return;
    expect(r.cobro.monto_centavos).toBe(4200 + 875);
    expect(r.cobro.estado).toBe("esperando_pago");
    expect(r.cobro.concepto).toBe("AlPeso Cliente 1");
    expect(e.pey.llamadasCrear).toBe(1);
  });

  it("el importe del SQL coincide con el que muestra el celular", async () => {
    const r = await cobrarCuenta(e.deps, {
      formaPago: "efectivo",
      etiqueta: "",
      renglones: [{ producto_id: limon, gramos_cobrados: 333, gramos_entregados: 333 }],
    });
    expect(r).toMatchObject({ ok: true, totalCentavos: importeCentavos(333, 3500) });
  });

  it("guarda el pilón y cobra solo lo cobrado", async () => {
    const r = await cobrarCuenta(e.deps, {
      formaPago: "efectivo",
      etiqueta: "Cliente 2",
      renglones: [{ producto_id: jitomate, gramos_cobrados: 1000, gramos_entregados: 1200 }],
    });
    expect(r).toMatchObject({ ok: true, forma: "efectivo", totalCentavos: 2800 });

    const { rows } = await e.pg.query<Record<string, number>>(
      "select gramos_cobrados, gramos_entregados, pilon_gramos, importe_centavos from renglones",
    );
    expect(rows).toEqual([
      { gramos_cobrados: 1000, gramos_entregados: 1200, pilon_gramos: 200, importe_centavos: 2800 },
    ]);
  });

  it("el efectivo cierra la cuenta sin llamar a Pey", async () => {
    await cobrarCuenta(e.deps, {
      formaPago: "efectivo",
      etiqueta: "",
      renglones: [{ producto_id: limon, gramos_cobrados: 500, gramos_entregados: 500 }],
    });
    const { rows } = await e.pg.query<{ estado: string; forma_pago: string; pagada: boolean }>(
      "select estado, forma_pago, pagada_en is not null as pagada from cuentas",
    );
    expect(rows).toEqual([{ estado: "pagada", forma_pago: "efectivo", pagada: true }]);
    expect(e.pey.llamadasCrear).toBe(0);
    const cobros = await e.pg.query("select 1 from cobros");
    expect(cobros.rows).toHaveLength(0);
  });

  it.each([
    ["cuenta vacía", []],
    ["producto que no es uuid", [{ producto_id: "x", gramos_cobrados: 100, gramos_entregados: 100 }]],
    ["gramos con decimales", [{ producto_id: "PRODUCTO", gramos_cobrados: 100.5, gramos_entregados: 101 }]],
    ["entregado menor que cobrado", [{ producto_id: "PRODUCTO", gramos_cobrados: 500, gramos_entregados: 400 }]],
    ["peso en cero", [{ producto_id: "PRODUCTO", gramos_cobrados: 0, gramos_entregados: 0 }]],
    ["producto inexistente", [{ producto_id: "00000000-0000-4000-8000-000000000000", gramos_cobrados: 100, gramos_entregados: 100 }]],
  ])("rechaza %s sin guardar nada", async (_nombre, renglones) => {
    const conProducto = renglones.map((r) => (r.producto_id === "PRODUCTO" ? { ...r, producto_id: jitomate } : r));
    const r = await cobrarCuenta(e.deps, { formaPago: "codi", etiqueta: "", renglones: conProducto });
    expect(r).toMatchObject({ ok: false, status: 400 });
    const cuentas = await e.pg.query("select 1 from cuentas");
    expect(cuentas.rows).toHaveLength(0);
    expect(e.pey.llamadasCrear).toBe(0);
  });

  it("rechaza una forma de pago desconocida", async () => {
    const r = await cobrarCuenta(e.deps, {
      formaPago: "fiado",
      etiqueta: "",
      renglones: [{ producto_id: jitomate, gramos_cobrados: 100, gramos_entregados: 100 }],
    });
    expect(r).toMatchObject({ ok: false, status: 400 });
  });

  it("avisa si la cuenta excede el límite de CoDi, pero sí deja cobrarla en efectivo", async () => {
    e.deps.limiteCentavos = 5000;
    const renglones = [{ producto_id: jitomate, gramos_cobrados: 2000, gramos_entregados: 2000 }];

    const codi = await cobrarCuenta(e.deps, { formaPago: "codi", etiqueta: "", renglones });
    expect(codi).toMatchObject({ ok: false, status: 400 });
    if (!codi.ok) expect(codi.mensaje).toContain("límite");
    expect(e.pey.llamadasCrear).toBe(0);

    const efectivo = await cobrarCuenta(e.deps, { formaPago: "efectivo", etiqueta: "", renglones });
    expect(efectivo).toMatchObject({ ok: true, totalCentavos: 5600 });
  });

  it("si Pey falla, no queda cobro activo y se puede reintentar", async () => {
    e.pey.fallarAlCrear = true;
    const renglones = [{ producto_id: jitomate, gramos_cobrados: 1000, gramos_entregados: 1000 }];
    const r = await cobrarCuenta(e.deps, { formaPago: "codi", etiqueta: "", renglones });
    expect(r).toMatchObject({ ok: false, status: 502 });

    e.pey.fallarAlCrear = false;
    const otra = await cobrarCuenta(e.deps, { formaPago: "codi", etiqueta: "", renglones });
    expect(otra).toMatchObject({ ok: true, forma: "codi" });
  });
});

describe("ventas de hoy", () => {
  it("el día empieza a medianoche de CDMX, no de UTC", () => {
    // 03:00 UTC del 8 dic todavía es 21:00 del 7 dic en CDMX.
    const { desde, hasta } = limitesDelDia(new Date("2026-12-08T03:00:00Z"));
    expect(desde.toISOString()).toBe("2026-12-07T06:00:00.000Z");
    expect(hasta.toISOString()).toBe("2026-12-08T06:00:00.000Z");
  });

  it("suma solo cuentas pagadas hoy, con su pilón en kilos y en pesos", async () => {
    const e = await crearEntorno();
    const productos = await listarProductos(e.db);
    const jitomate = productos.find((p) => p.nombre === "Jitomate")!.id;
    const limon = productos.find((p) => p.nombre === "Limón")!.id;

    // Efectivo: 1 kg de jitomate cobrado, 1.2 kg entregado -> pilón 200 g = $5.60
    await cobrarCuenta(e.deps, {
      formaPago: "efectivo",
      etiqueta: "",
      renglones: [{ producto_id: jitomate, gramos_cobrados: 1000, gramos_entregados: 1200 }],
    });

    // CoDi pagada: 500 g de limón cobrado, 550 g entregado -> pilón 50 g = $1.75
    const pagada = await cobrarCuenta(e.deps, {
      formaPago: "codi",
      etiqueta: "",
      renglones: [{ producto_id: limon, gramos_cobrados: 500, gramos_entregados: 550 }],
    });
    if (!pagada.ok || pagada.forma !== "codi") throw new Error("no se creó el cobro");
    await registrarPago(e.db, {
      codiQrId: pagada.cobro.codi_qr_id!,
      transactionId: "tx-1",
      montoPesos: 17.5,
      pagadoEnUnix: Math.floor(Date.now() / 1000),
      origen: "webhook",
      webhookId: "wh-1",
      tipo: "codi.qr.payment_received",
      payload: {},
    });

    // CoDi sin pagar: no cuenta ni en ventas ni en pilón.
    await cobrarCuenta(e.deps, {
      formaPago: "codi",
      etiqueta: "",
      renglones: [{ producto_id: jitomate, gramos_cobrados: 3000, gramos_entregados: 3500 }],
    });

    // Efectivo de ayer: fuera del resumen de hoy.
    const ayer = await cobrarCuenta(e.deps, {
      formaPago: "efectivo",
      etiqueta: "",
      renglones: [{ producto_id: limon, gramos_cobrados: 1000, gramos_entregados: 1100 }],
    });
    if (!ayer.ok || ayer.forma !== "efectivo") throw new Error("no se creó la cuenta");
    await e.pg.query("update cuentas set pagada_en = now() - interval '2 days' where id = $1", [ayer.cuentaId]);

    const resumen = await resumenDeHoy(e.deps);
    expect(resumen).toMatchObject({
      cuentas: 2,
      total_centavos: 2800 + 1750,
      efectivo_centavos: 2800,
      codi_centavos: 1750,
      gramos_cobrados: 1500,
      pilon_gramos: 250,
      pilon_valor_centavos: 560 + 175,
    });
    expect(resumen.por_producto).toEqual([
      { nombre: "Jitomate", unidad: "kg", gramos_cobrados: 1000, pilon_gramos: 200, importe_centavos: 2800, pilon_valor_centavos: 560 },
      { nombre: "Limón", unidad: "kg", gramos_cobrados: 500, pilon_gramos: 50, importe_centavos: 1750, pilon_valor_centavos: 175 },
    ]);
  });

  it("sin ventas devuelve ceros, no errores", async () => {
    const e = await crearEntorno();
    const resumen = await resumenDeHoy(e.deps);
    expect(resumen).toMatchObject({ cuentas: 0, total_centavos: 0, pilon_gramos: 0, por_producto: [] });
  });
});
