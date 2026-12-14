import { beforeEach, describe, expect, it } from "vitest";
import { guardarProducto, listarCatalogo, sumarExistencia, validarProducto } from "@/server/catalogo";
import { hacerCorte, verCorte } from "@/server/corte";
import { cobrarCuenta, listarProductos } from "@/server/cuentas";
import { crearTienda, TIENDA_DEMO } from "@/server/tiendas";
import { crearEntorno } from "./apoyo";

type Entorno = Awaited<ReturnType<typeof crearEntorno>>;

// Propósito: tienda propia con un producto por kg y otro por pieza, con inventario.
async function tiendaConInventario(e: Entorno) {
  const t = await crearTienda(e.db, {
    nombre: "Frutas Lupita",
    color: "rose",
    productos: [{ nombre: "Mango", precio_kg_centavos: 4000 }],
  });
  if (!t.ok) throw new Error("no se creó la tienda");
  const [mango] = await listarProductos(e.db, t.tiendaId);
  await guardarProducto(e.db, t.tiendaId, {
    id: mango.id, nombre: "Mango", precio_centavos: 4000, unidad: "kg", existencia: 10_000, minimo: 2000, activo: true,
  });
  const aguacate = await guardarProducto(e.db, t.tiendaId, {
    id: null, nombre: "Aguacate", precio_centavos: 1500, unidad: "pieza", existencia: 20_000, minimo: 5000, activo: true,
  });
  if (!aguacate.ok) throw new Error("no se creó el aguacate");
  return { tiendaId: t.tiendaId, mangoId: mango.id, aguacateId: aguacate.id };
}

// Propósito: existencia actual de un producto, leída de la base.
async function existencia(e: Entorno, tiendaId: string, productoId: string) {
  const catalogo = await listarCatalogo(e.db, tiendaId);
  return catalogo.find((p) => p.id === productoId)?.existencia;
}

describe("catálogo editable", () => {
  it("valida precio, unidad y piezas enteras", () => {
    expect(validarProducto({ nombre: "", precio_centavos: 100, unidad: "kg" })).toBe("Ponle nombre al producto.");
    expect(validarProducto({ nombre: "Mango", precio_centavos: 0, unidad: "kg" })).toBe("Revisa el precio.");
    expect(validarProducto({ nombre: "Mango", precio_centavos: 10.5, unidad: "kg" })).toBe("Revisa el precio.");
    expect(validarProducto({ nombre: "Mango", precio_centavos: 100, unidad: "litro" })).toMatch(/kilo o por pieza/);
    expect(validarProducto({ nombre: "Huevo", precio_centavos: 300, unidad: "pieza", existencia: 2500 })).toMatch(/piezas enteras/);
    expect(validarProducto({ nombre: "Mango", precio_centavos: 100, unidad: "kg", minimo: -1 })).toBe("Revisa el mínimo.");
    expect(validarProducto({ nombre: " Mango ", precio_centavos: 100, unidad: "kg", existencia: -500 })).toMatchObject({
      nombre: "Mango",
      existencia: -500,
      activo: true,
    });
  });

  it("no deja editar un producto de otra tienda", async () => {
    const e = await crearEntorno();
    const { tiendaId } = await tiendaConInventario(e);
    const [deDemo] = await listarProductos(e.db, TIENDA_DEMO);
    const r = await guardarProducto(e.db, tiendaId, {
      id: deDemo.id, nombre: "Hackeado", precio_centavos: 1, unidad: "kg", activo: true,
    });
    expect(r.ok).toBe(false);
    const [igual] = await listarProductos(e.db, TIENDA_DEMO);
    expect(igual.nombre).toBe(deDemo.nombre);
  });

  it("un producto oculto sale de los botones pero sigue en el catálogo del dueño", async () => {
    const e = await crearEntorno();
    const { tiendaId, mangoId } = await tiendaConInventario(e);
    await guardarProducto(e.db, tiendaId, {
      id: mangoId, nombre: "Mango", precio_centavos: 4000, unidad: "kg", existencia: 10_000, minimo: 2000, activo: false,
    });
    expect((await listarProductos(e.db, tiendaId)).map((p) => p.nombre)).toEqual(["Aguacate"]);
    expect((await listarCatalogo(e.db, tiendaId)).map((p) => p.nombre)).toContain("Mango");
  });
});

describe("venta por pieza e inventario", () => {
  let e: Entorno;
  let ids: Awaited<ReturnType<typeof tiendaConInventario>>;
  beforeEach(async () => {
    e = await crearEntorno();
    ids = await tiendaConInventario(e);
  });

  it("cobra piezas con la misma fórmula y descuenta lo entregado (con pilón) en efectivo", async () => {
    const r = await cobrarCuenta(
      e.deps,
      {
        formaPago: "efectivo",
        etiqueta: "Cliente 1",
        renglones: [
          // 3 aguacates cobrados, 4 entregados (1 de pilón) y 1.5 kg de mango con 200 g de pilón.
          { producto_id: ids.aguacateId, gramos_cobrados: 3000, gramos_entregados: 4000 },
          { producto_id: ids.mangoId, gramos_cobrados: 1500, gramos_entregados: 1700 },
        ],
      },
      ids.tiendaId,
    );
    expect(r).toMatchObject({ ok: true, totalCentavos: 3 * 1500 + 6000 });
    expect(await existencia(e, ids.tiendaId, ids.aguacateId)).toBe(16_000);
    expect(await existencia(e, ids.tiendaId, ids.mangoId)).toBe(8300);
  });

  it("rechaza media pieza", async () => {
    const r = await cobrarCuenta(
      e.deps,
      {
        formaPago: "efectivo",
        etiqueta: "x",
        renglones: [{ producto_id: ids.aguacateId, gramos_cobrados: 1500, gramos_entregados: 1500 }],
      },
      ids.tiendaId,
    );
    expect(r).toMatchObject({ ok: false, mensaje: expect.stringMatching(/pieza entera/) });
    expect(await existencia(e, ids.tiendaId, ids.aguacateId)).toBe(20_000);
  });

  it("CoDi descuenta solo cuando llega el pago, y una sola vez", async () => {
    const [jitomate] = await listarProductos(e.db, TIENDA_DEMO);
    const antes = await existencia(e, TIENDA_DEMO, jitomate.id);
    const r = await cobrarCuenta(e.deps, {
      formaPago: "codi",
      etiqueta: "x",
      renglones: [{ producto_id: jitomate.id, gramos_cobrados: 1000, gramos_entregados: 1200 }],
    });
    if (!r.ok || r.forma !== "codi") throw new Error("no se generó el QR");
    // QR emitido pero sin pagar: el jitomate sigue en el puesto.
    expect(await existencia(e, TIENDA_DEMO, jitomate.id)).toBe(antes);

    await e.pg.query("update cuentas set estado = 'pagada' where id = $1", [r.cobro.cuenta_id]);
    expect(await existencia(e, TIENDA_DEMO, jitomate.id)).toBe(antes! - 1200);
    // Otro "pagada" sobre la misma cuenta (pago repetido) no vuelve a restar.
    await e.pg.query("update cuentas set estado = 'pagada' where id = $1", [r.cobro.cuenta_id]);
    expect(await existencia(e, TIENDA_DEMO, jitomate.id)).toBe(antes! - 1200);
  });

  it("llegó mercancía suma, y no deja sumarle a otra tienda", async () => {
    const r = await sumarExistencia(e.db, ids.tiendaId, ids.mangoId, 5000);
    expect(r).toMatchObject({ ok: true, existencia: 15_000 });
    const ajeno = await sumarExistencia(e.db, TIENDA_DEMO, ids.mangoId, 5000);
    expect(ajeno.ok).toBe(false);
    expect(await sumarExistencia(e.db, ids.tiendaId, ids.mangoId, 0)).toMatchObject({ ok: false });
  });
});

describe("corte de caja", () => {
  it("separa efectivo y CoDi, calcula la diferencia y el siguiente corte empieza en cero", async () => {
    const e = await crearEntorno();
    const ids = await tiendaConInventario(e);
    const vender = (gramos: number) =>
      cobrarCuenta(
        e.deps,
        {
          formaPago: "efectivo",
          etiqueta: "x",
          renglones: [{ producto_id: ids.mangoId, gramos_cobrados: gramos, gramos_entregados: gramos }],
        },
        ids.tiendaId,
      );
    await vender(1000); // $40
    await vender(500); // $20
    // PGlite es tan rápido que la venta y la consulta pueden caer en el mismo
    // milisegundo; el corte es [desde, hasta) y esa venta pasaría al siguiente
    // periodo (no se pierde). Esperamos un poco para probar el caso normal.
    await new Promise((r) => setTimeout(r, 5));

    const abierta = await verCorte(e.db, ids.tiendaId);
    expect(abierta.resumen).toMatchObject({ cuentas: 2, efectivo_centavos: 6000, codi_centavos: 0 });

    // Fondo $200 + ventas $60 = $260 esperados; contó $250 → faltan $10.
    const r = await hacerCorte(e.db, ids.tiendaId, { fondo: 20_000, contado: 25_000 });
    expect(r).toMatchObject({
      ok: true,
      corte: { cuentas: 2, efectivo_centavos: 6000, fondo_centavos: 20_000, diferencia_centavos: -1000 },
    });

    const despues = await verCorte(e.db, ids.tiendaId);
    expect(despues.resumen.cuentas).toBe(0);
    expect(despues.cortes).toHaveLength(1);

    // Sin contar la caja no hay diferencia que inventar.
    const sinContar = await hacerCorte(e.db, ids.tiendaId, { fondo: 0, contado: null });
    expect(sinContar).toMatchObject({ ok: true, corte: { diferencia_centavos: null } });
    expect(await hacerCorte(e.db, ids.tiendaId, { fondo: -1, contado: null })).toMatchObject({ ok: false });
  });
});
