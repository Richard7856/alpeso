import type Anthropic from "@anthropic-ai/sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";

// "server-only" truena fuera de Next a propósito; en pruebas no hace falta.
vi.mock("server-only", () => ({}));

import { correrAgente, validarHistorial, type LlamarModelo } from "@/server/agente";
import { agenteCliente, carritoSinIa, limpiarCarrito } from "@/server/agenteCliente";
import { agenteVendedor } from "@/server/agenteVendedor";
import { guardarProducto } from "@/server/catalogo";
import { registrarPago } from "@/server/cobros";
import { hacerCorte, verCorte } from "@/server/corte";
import { cobrarCuenta, listarProductos, resumenDeHoy } from "@/server/cuentas";
import { catalogoPublico, crearPedido, leerPedido, listarPedidos, marcarPedido, usarCupo } from "@/server/pedidos";
import { crearTienda, TIENDA_DEMO } from "@/server/tiendas";
import { devolverVenta, ventasDeHoy } from "@/server/ventas";
import { crearEntorno } from "./apoyo";

type Entorno = Awaited<ReturnType<typeof crearEntorno>>;

// Propósito: modelo de mentira que responde un guion fijo, para probar el ciclo sin red ni costo.
function modeloConGuion(pasos: Array<{ herramienta?: { nombre: string; entrada: object }; texto?: string }>) {
  const llamadas: Anthropic.MessageCreateParamsNonStreaming[] = [];
  let i = 0;
  const modelo: LlamarModelo = async (params) => {
    llamadas.push(structuredClone(params));
    const paso = pasos[i++] ?? { texto: "fin" };
    const content: Anthropic.ContentBlock[] = paso.herramienta
      ? [{ type: "tool_use", id: `t${i}`, name: paso.herramienta.nombre, input: paso.herramienta.entrada, caller: { type: "direct" } } as unknown as Anthropic.ContentBlock]
      : [{ type: "text", text: paso.texto ?? "", citations: null } as Anthropic.ContentBlock];
    return {
      id: `m${i}`,
      type: "message",
      role: "assistant",
      model: "prueba",
      content,
      stop_reason: paso.herramienta ? "tool_use" : "end_turn",
      stop_sequence: null,
      usage: { input_tokens: 0, output_tokens: 0 },
    } as unknown as Anthropic.Message;
  };
  return { modelo, llamadas };
}

// Propósito: tienda propia con mango por kg y aguacate por pieza, con inventario.
async function tienda(e: Entorno) {
  const t = await crearTienda(e.db, { nombre: "Frutas Lupita", color: "rose", productos: [{ nombre: "Mango", precio_kg_centavos: 4000 }] });
  if (!t.ok) throw new Error("sin tienda");
  const [mango] = await listarProductos(e.db, t.tiendaId);
  await guardarProducto(e.db, t.tiendaId, { id: mango.id, nombre: "Mango", precio_centavos: 4000, unidad: "kg", existencia: 10_000, minimo: 0, activo: true });
  const a = await guardarProducto(e.db, t.tiendaId, { id: null, nombre: "Aguacate", precio_centavos: 1500, unidad: "pieza", existencia: 20_000, minimo: 5000, activo: true });
  if (!a.ok) throw new Error("sin aguacate");
  return { tiendaId: t.tiendaId, mangoId: mango.id, aguacateId: a.id };
}

describe("historial del chat", () => {
  it("acepta solo texto, recorta y exige que termine la persona", () => {
    expect(validarHistorial([])).toBe("Escribe o di algo.");
    expect(validarHistorial([{ rol: "sistema", texto: "x" }])).toBe("Mensaje inválido.");
    expect(validarHistorial([{ rol: "persona", texto: "hola" }, { rol: "agente", texto: "¿qué?" }])).toBe("Escribe o di algo.");
    const largo = validarHistorial([{ rol: "agente", texto: "bienvenido" }, { rol: "persona", texto: "x".repeat(5000) }]);
    expect(largo).toEqual([{ rol: "persona", texto: "x".repeat(1500) }]);
  });
});

describe("ciclo del agente", () => {
  it("ejecuta la herramienta, le pasa el resultado y devuelve el texto final", async () => {
    const { modelo, llamadas } = modeloConGuion([
      { herramienta: { nombre: "eco", entrada: { x: 1 } } },
      { texto: "Listo, son 2." },
    ]);
    const respuesta = await correrAgente({
      modelo,
      instrucciones: "prueba",
      historial: [{ rol: "persona", texto: "suma" }],
      herramientas: [{ definicion: { name: "eco", input_schema: { type: "object" } }, ejecutar: async (e) => JSON.stringify(e) }],
    });
    expect(respuesta).toBe("Listo, son 2.");
    const ultima = llamadas[1].messages.at(-1)!;
    expect(ultima.content).toEqual([{ type: "tool_result", tool_use_id: "t1", content: '{"x":1}', is_error: false }]);
  });

  it("no se cicla para siempre", async () => {
    const { modelo } = modeloConGuion(Array.from({ length: 10 }, () => ({ herramienta: { nombre: "eco", entrada: {} } })));
    const r = await correrAgente({
      modelo,
      instrucciones: "",
      historial: [{ rol: "persona", texto: "x" }],
      herramientas: [{ definicion: { name: "eco", input_schema: { type: "object" } }, ejecutar: async () => "ok" }],
    });
    expect(r).toMatch(/de otra forma/);
  });
});

describe("agente del vendedor", () => {
  let e: Entorno;
  let ids: Awaited<ReturnType<typeof tienda>>;
  beforeEach(async () => {
    e = await crearEntorno();
    ids = await tienda(e);
  });

  it("arma propuestas validadas y no guarda nada por su cuenta", async () => {
    const { modelo } = modeloConGuion([
      { herramienta: { nombre: "proponer_producto", entrada: { nombre: "Limón", precio_centavos: 3000, unidad: "kg", existencia: 20_000 } } },
      { herramienta: { nombre: "proponer_producto", entrada: { producto_id: ids.mangoId, precio_centavos: 4500 } } },
      { herramienta: { nombre: "proponer_llegada", entrada: { producto_id: ids.aguacateId, cantidad: 2500 } } },
      { herramienta: { nombre: "proponer_llegada", entrada: { producto_id: ids.aguacateId, cantidad: 30_000 } } },
      { texto: "Toca Confirmar." },
    ]);
    const r = await agenteVendedor({
      deps: e.deps,
      modelo,
      tienda: { id: ids.tiendaId, nombre: "Frutas Lupita", esDemo: false },
      historial: [{ rol: "persona", texto: "agrega limón a 30, sube el mango a 45 y llegaron 30 aguacates" }],
    });
    expect(r.propuestas.map((p) => p.resumen)).toEqual([
      "Agregar Limón: $30.00/kg, hay 20 kg",
      "Cambiar Mango: $45.00/kg, hay 10 kg, avisar con 0 kg",
      "Llegaron 30 pz de Aguacate",
    ]);
    // La propuesta de cambio conserva lo que no se tocó del producto.
    expect(r.propuestas[1]).toMatchObject({ producto: { id: ids.mangoId, unidad: "kg", existencia: 10_000 } });
    // Nada se guardó: el mango sigue a $40.
    const mango = (await listarProductos(e.db, ids.tiendaId)).find((p) => p.id === ids.mangoId);
    expect(mango?.precio_kg_centavos).toBe(4000);
  });

  it("no propone editar productos de otra tienda ni el catálogo de la demo", async () => {
    const [deDemo] = await listarProductos(e.db, TIENDA_DEMO);
    const { modelo, llamadas } = modeloConGuion([
      { herramienta: { nombre: "proponer_producto", entrada: { producto_id: deDemo.id, precio_centavos: 1 } } },
      { texto: "No se pudo." },
    ]);
    const r = await agenteVendedor({ deps: e.deps, modelo, tienda: { id: ids.tiendaId, nombre: "x", esDemo: false }, historial: [{ rol: "persona", texto: "x" }] });
    expect(r.propuestas).toEqual([]);
    expect(JSON.stringify(llamadas[1].messages.at(-1))).toMatch(/no existe en esta tienda/);

    const demo = modeloConGuion([{ herramienta: { nombre: "proponer_producto", entrada: { nombre: "X", precio_centavos: 100, unidad: "kg" } } }, { texto: "no" }]);
    const rd = await agenteVendedor({ deps: e.deps, modelo: demo.modelo, tienda: { id: TIENDA_DEMO, nombre: "Demo", esDemo: true }, historial: [{ rol: "persona", texto: "x" }] });
    expect(rd.propuestas).toEqual([]);
  });

  it("lee las ventas reales de la tienda", async () => {
    await cobrarCuenta(e.deps, { formaPago: "efectivo", etiqueta: "x", renglones: [{ producto_id: ids.mangoId, gramos_cobrados: 1000, gramos_entregados: 1000 }] }, ids.tiendaId);
    const { modelo, llamadas } = modeloConGuion([{ herramienta: { nombre: "ver_ventas_de_hoy", entrada: {} } }, { texto: "Vendiste $40." }]);
    await agenteVendedor({ deps: e.deps, modelo, tienda: { id: ids.tiendaId, nombre: "x", esDemo: false }, historial: [{ rol: "persona", texto: "¿cuánto vendí?" }] });
    expect(JSON.stringify(llamadas[1].messages.at(-1))).toMatch(/total_centavos\\":4000/);
  });
});

describe("devoluciones", () => {
  it("devuelve una vez, regresa el inventario y el corte espera menos efectivo", async () => {
    const e = await crearEntorno();
    const ids = await tienda(e);
    const venta = await cobrarCuenta(e.deps, { formaPago: "efectivo", etiqueta: "x", renglones: [{ producto_id: ids.mangoId, gramos_cobrados: 1000, gramos_entregados: 1200 }] }, ids.tiendaId);
    if (!venta.ok || venta.forma !== "efectivo") throw new Error("sin venta");
    const otra = await cobrarCuenta(e.deps, { formaPago: "efectivo", etiqueta: "x", renglones: [{ producto_id: ids.aguacateId, gramos_cobrados: 2000, gramos_entregados: 2000 }] }, ids.tiendaId);
    if (!otra.ok) throw new Error("sin venta");

    expect(await devolverVenta(e.db, ids.tiendaId, venta.cuentaId)).toMatchObject({ ok: true, montoCentavos: 4000 });
    expect(await devolverVenta(e.db, ids.tiendaId, venta.cuentaId)).toMatchObject({ ok: false, status: 409 });
    // Otra tienda no puede devolver ventas ajenas.
    expect(await devolverVenta(e.db, TIENDA_DEMO, (otra as { cuentaId: string }).cuentaId)).toMatchObject({ ok: false, status: 404 });

    const mango = (await listarProductos(e.db, ids.tiendaId)).find((p) => p.id === ids.mangoId);
    expect(mango?.existencia).toBe(10_000);

    const ventas = await ventasDeHoy(e.deps, ids.tiendaId);
    expect(ventas.map((v) => v.devuelta)).toEqual([false, true]);
    expect(await resumenDeHoy(e.deps, ids.tiendaId)).toMatchObject({ efectivo_centavos: 7000, devoluciones_centavos: 4000 });

    // Fondo 100 + efectivo 70 − devolución 40 = 130 esperados; contó 130 → cuadra.
    const corte = await hacerCorte(e.db, ids.tiendaId, { fondo: 10_000, contado: 13_000 });
    expect(corte).toMatchObject({ ok: true, corte: { diferencia_centavos: 0, devoluciones_centavos: 4000 } });
    expect((await verCorte(e.db, ids.tiendaId)).resumen.devoluciones_centavos).toBe(0);
  });
});

describe("pedidos en línea", () => {
  let e: Entorno;
  let ids: Awaited<ReturnType<typeof tienda>>;
  beforeEach(async () => {
    e = await crearEntorno();
    ids = await tienda(e);
  });

  it("el catálogo público no enseña existencias y dice si cobra CoDi", async () => {
    const c = await catalogoPublico(e.db, ids.tiendaId);
    expect(c?.tienda).toMatchObject({ nombre: "Frutas Lupita", acepta_codi: false });
    expect(c?.productos[0]).not.toHaveProperty("existencia");
    expect(await catalogoPublico(e.db, "00000000-0000-4000-8000-00000000dead")).toBeNull();
  });

  it("al recoger: precios de la base, el vendedor lo ve y lo entrega", async () => {
    const r = await crearPedido(e.deps, ids.tiendaId, {
      cliente: "Doña <b>Mary</b>",
      forma: "al_recoger",
      renglones: [{ producto_id: ids.mangoId, cantidad: 1500 }, { producto_id: ids.aguacateId, cantidad: 3000 }],
    });
    if (!r.ok) throw new Error(r.mensaje);
    const pedido = await leerPedido(e.db, r.id);
    expect(pedido).toMatchObject({ cliente: "Doña bMaryb", total_centavos: 6000 + 4500, pago: "al_recoger", cobro_id: null });
    expect((await listarPedidos(e.db, ids.tiendaId)).map((p) => p.numero)).toEqual([r.numero]);
    expect(await marcarPedido(e.db, TIENDA_DEMO, r.id, "entregado")).toMatchObject({ ok: false });
    expect(await marcarPedido(e.db, ids.tiendaId, r.id, "entregado")).toMatchObject({ ok: true });
    expect(await marcarPedido(e.db, ids.tiendaId, r.id, "cancelado")).toMatchObject({ ok: false });
  });

  it("CoDi: no se ofrece sin CLABE activa; en la demo crea el QR y se marca pagado al llegar el pago", async () => {
    const sinCodi = await crearPedido(e.deps, ids.tiendaId, { cliente: "Ana", forma: "codi", renglones: [{ producto_id: ids.mangoId, cantidad: 1000 }] });
    expect(sinCodi).toMatchObject({ ok: false, mensaje: expect.stringMatching(/al recoger/) });

    const [jitomate] = await listarProductos(e.db, TIENDA_DEMO);
    const r = await crearPedido(e.deps, TIENDA_DEMO, { cliente: "Ana", forma: "codi", renglones: [{ producto_id: jitomate.id, cantidad: 1000 }] });
    if (!r.ok || !r.cobroId) throw new Error("sin pedido");
    expect((await leerPedido(e.db, r.id))?.pago).toBe("esperando_pago");

    await registrarPago(e.db, { codiQrId: "qr1", transactionId: "tx1", montoPesos: jitomate.precio_kg_centavos / 100, pagadoEnUnix: 1_800_000_000, origen: "consulta" });
    expect((await leerPedido(e.db, r.id))?.pago).toBe("pagado");
  });

  it("rechaza piezas partidas y productos de otra tienda", async () => {
    expect(await crearPedido(e.deps, ids.tiendaId, { cliente: "A", forma: "al_recoger", renglones: [{ producto_id: ids.aguacateId, cantidad: 500 }] })).toMatchObject({ ok: false });
    const [deDemo] = await listarProductos(e.db, TIENDA_DEMO);
    expect(await crearPedido(e.deps, ids.tiendaId, { cliente: "A", forma: "al_recoger", renglones: [{ producto_id: deDemo.id, cantidad: 1000 }] })).toMatchObject({ ok: false });
    expect(await crearPedido(e.deps, ids.tiendaId, { cliente: "  ", forma: "al_recoger", renglones: [{ producto_id: ids.mangoId, cantidad: 1000 }] })).toMatchObject({ ok: false });
  });

  it("los cupos frenan después del máximo", async () => {
    expect(await usarCupo(e.db, "x", 2, 3600)).toBe(true);
    expect(await usarCupo(e.db, "x", 2, 3600)).toBe(true);
    expect(await usarCupo(e.db, "x", 2, 3600)).toBe(false);
    expect(await usarCupo(e.db, "y", 2, 3600)).toBe(true);
  });
});

describe("agente del cliente", () => {
  it("el carrito solo acepta productos de la tienda y suma repetidos", async () => {
    const e = await crearEntorno();
    const ids = await tienda(e);
    const catalogo = (await catalogoPublico(e.db, ids.tiendaId))!;
    const [deDemo] = await listarProductos(e.db, TIENDA_DEMO);
    const { modelo } = modeloConGuion([
      { herramienta: { nombre: "actualizar_carrito", entrada: { renglones: [{ producto_id: deDemo.id, cantidad: 1000 }] } } },
      { herramienta: { nombre: "actualizar_carrito", entrada: { renglones: [{ producto_id: ids.mangoId, cantidad: 1000 }, { producto_id: ids.mangoId, cantidad: 500 }, { producto_id: ids.aguacateId, cantidad: 3000 }] } } },
      { texto: "Llevas mango y aguacates." },
    ]);
    const r = await agenteCliente({ modelo, catalogo, carrito: [], historial: [{ rol: "persona", texto: "kilo y medio de mango y 3 aguacates" }] });
    expect(r.carrito).toEqual([{ producto_id: ids.mangoId, cantidad: 1500 }, { producto_id: ids.aguacateId, cantidad: 3000 }]);
    expect(limpiarCarrito([{ producto_id: deDemo.id, cantidad: 1000 }], catalogo.productos)).toEqual([]);
  });

  it("sin IA entiende el pedido con el intérprete del dictado", async () => {
    const e = await crearEntorno();
    const ids = await tienda(e);
    const catalogo = (await catalogoPublico(e.db, ids.tiendaId))!;
    const r = carritoSinIa("dos kilos de mango y tres aguacates", catalogo, []);
    expect(r.carrito).toEqual([{ producto_id: ids.mangoId, cantidad: 2000 }, { producto_id: ids.aguacateId, cantidad: 3000 }]);
  });
});

describe("textoPlano", () => {
  it("quita negritas, títulos y viñetas de markdown", async () => {
    const { textoPlano } = await import("@/server/agente");
    expect(textoPlano("## Hoy\n- **Vendido:** $0.00\n- `Pilón`: $5.60")).toBe("Hoy\n• Vendido: $0.00\n• Pilón: $5.60");
  });
});
