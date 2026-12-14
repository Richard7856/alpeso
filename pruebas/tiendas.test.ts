import { Webhook } from "standardwebhooks";
import { beforeEach, describe, expect, it } from "vitest";
import { clabeValida, limpiarClabe } from "@/lib/clabe";
import { cobrarCuenta, listarProductos, resumenDeHoy } from "@/server/cuentas";
import {
  autorizar,
  catalogoDesdeTexto,
  consultarTienda,
  crearTienda,
  ligarClabe,
  TIENDA_DEMO,
  validarCatalogo,
} from "@/server/tiendas";
import { procesarWebhook } from "@/server/webhook";
import { crearEntorno } from "./apoyo";

type Entorno = Awaited<ReturnType<typeof crearEntorno>>;

// Propósito: CLABE inventada con dígito verificador correcto, para no usar la de nadie.
function clabeDePrueba(primeros17 = "01218000123456789"): string {
  const pesos = [3, 7, 1];
  let suma = 0;
  for (let i = 0; i < 17; i++) suma += (Number(primeros17[i]) * pesos[i % 3]) % 10;
  return primeros17 + String((10 - (suma % 10)) % 10);
}

const SECRETO = `whsec_${Buffer.from("secreto-de-prueba-alpeso-0123456789").toString("base64")}`;

// Propósito: webhook firmado como lo mandaría Pey.
function firmar(evento: unknown, webhookId: string) {
  const cuerpoCrudo = JSON.stringify(evento);
  const ahora = new Date();
  return {
    cuerpoCrudo,
    headers: new Headers({
      "webhook-id": webhookId,
      "webhook-timestamp": String(Math.floor(ahora.getTime() / 1000)),
      "webhook-signature": new Webhook(SECRETO).sign(webhookId, ahora, cuerpoCrudo),
    }),
  };
}

describe("CLABE", () => {
  it("acepta una CLABE con dígito verificador correcto y la rechaza con un dígito cambiado", () => {
    const buena = clabeDePrueba();
    expect(clabeValida(buena)).toBe(true);
    const ultimo = Number(buena[17]);
    expect(clabeValida(buena.slice(0, 17) + String((ultimo + 1) % 10))).toBe(false);
    expect(clabeValida("12345")).toBe(false);
    expect(limpiarClabe("012 180-0012 3456 7899")).toBe("012180001234567899");
  });
});

describe("catálogo", () => {
  it("valida, recorta y quita productos repetidos", () => {
    const r = validarCatalogo([
      { nombre: "  Jitomate ", precio_kg_centavos: 2800 },
      { nombre: "jitomate", precio_kg_centavos: 3000 },
      { nombre: "Cebolla", precio_kg_centavos: 2400 },
    ]);
    expect(r).toEqual([
      { nombre: "Jitomate", precio_kg_centavos: 2800 },
      { nombre: "Cebolla", precio_kg_centavos: 2400 },
    ]);
    expect(validarCatalogo([{ nombre: "Papa", precio_kg_centavos: 28.5 }])).toBe("Revisa el precio de Papa.");
    expect(validarCatalogo([])).toBe("La tienda necesita al menos un producto.");
  });

  it("sin IA arma el catálogo de renglones con precio", () => {
    // "cebolla 24.50": la "a" final del nombre no se confunde con "a $24".
    // Descripción en oraciones: se corta en ". " y se quita el verbo.
    expect(catalogoDesdeTexto("Tengo un puesto los domingos. Vendo mango a 40, fresa, papaya a 30.")).toEqual([
      { nombre: "Mango", precio_kg_centavos: 4000 },
      { nombre: "Papaya", precio_kg_centavos: 3000 },
    ]);
    expect(catalogoDesdeTexto("papa 22, cebolla 24.50")).toEqual([
      { nombre: "Papa", precio_kg_centavos: 2200 },
      { nombre: "Cebolla", precio_kg_centavos: 2450 },
    ]);
    expect(catalogoDesdeTexto("jitomate 28\ncebolla a $24.50 el kilo, limón 35/kg, hola")).toEqual([
      { nombre: "Jitomate", precio_kg_centavos: 2800 },
      { nombre: "Cebolla", precio_kg_centavos: 2450 },
      { nombre: "Limón", precio_kg_centavos: 3500 },
    ]);
  });
});

describe("tiendas", () => {
  let e: Entorno;
  let tiendaId: string;
  let llave: string;

  beforeEach(async () => {
    e = await crearEntorno();
    const r = await crearTienda(e.db, {
      nombre: "Frutas Lupita",
      color: "rose",
      productos: [
        { nombre: "Mango", precio_kg_centavos: 4000 },
        { nombre: "Fresa", precio_kg_centavos: 6000 },
      ],
    });
    if (!r.ok) throw new Error(r.mensaje);
    ({ tiendaId, llave } = r);
  });

  it("solo el dueño con su llave entra; la demo la usa cualquiera", async () => {
    expect(await autorizar(e.db, tiendaId, llave)).toMatchObject({ ok: true, esDemo: false });
    expect(await autorizar(e.db, tiendaId, "otra-llave")).toMatchObject({ ok: false, status: 403 });
    expect(await autorizar(e.db, tiendaId, null)).toMatchObject({ ok: false, status: 403 });
    expect(await autorizar(e.db, TIENDA_DEMO, null)).toMatchObject({ ok: true, esDemo: true });
    expect(await autorizar(e.db, "no-es-uuid", llave)).toMatchObject({ ok: false, status: 404 });
  });

  it("cada tienda ve solo su catálogo y no puede vender productos de otra", async () => {
    const suyos = await listarProductos(e.db, tiendaId);
    expect(suyos.map((p) => p.nombre)).toEqual(["Mango", "Fresa"]);
    const demo = await listarProductos(e.db);
    expect(demo.some((p) => p.nombre === "Mango")).toBe(false);

    const r = await cobrarCuenta(
      e.deps,
      {
        formaPago: "efectivo",
        etiqueta: "Cliente 1",
        renglones: [{ producto_id: demo[0].id, gramos_cobrados: 1000, gramos_entregados: 1000 }],
      },
      tiendaId,
    );
    expect(r).toMatchObject({ ok: false, status: 400 });
  });

  it("sin CLABE activa no cobra con CoDi, pero sí en efectivo y suma a sus ventas", async () => {
    const [mango] = await listarProductos(e.db, tiendaId);
    const renglones = [{ producto_id: mango.id, gramos_cobrados: 1000, gramos_entregados: 1200 }];

    const codi = await cobrarCuenta(e.deps, { formaPago: "codi", etiqueta: "C1", renglones }, tiendaId);
    expect(codi).toMatchObject({ ok: false, status: 400 });
    if (!codi.ok) expect(codi.mensaje).toMatch(/CoDi todavía no está activo/);
    expect(e.pey.llamadasCrear).toBe(0);

    const efectivo = await cobrarCuenta(e.deps, { formaPago: "efectivo", etiqueta: "C1", renglones }, tiendaId);
    expect(efectivo).toMatchObject({ ok: true, forma: "efectivo", totalCentavos: 4000 });

    const suyas = await resumenDeHoy(e.deps, tiendaId);
    expect(suyas).toMatchObject({ cuentas: 1, total_centavos: 4000, pilon_gramos: 200 });
    const demo = await resumenDeHoy(e.deps);
    expect(demo.cuentas).toBe(0);
  });

  it("liga la CLABE en Pey, guarda solo 4 dígitos y cobra a esa cuenta cuando Banxico la activa", async () => {
    const clabe = clabeDePrueba();
    const r = await ligarClabe(e.deps, tiendaId, {
      titular: "Guadalupe Pérez",
      clabe: `${clabe.slice(0, 6)} ${clabe.slice(6)}`,
      entidad: "PERSON",
      rfc: "",
      alias: "",
    });
    expect(r).toMatchObject({
      ok: true,
      tienda: { codi_estado: "PENDING", clabe_ultimos4: clabe.slice(-4), titular: "Guadalupe Pérez" },
    });
    // La CLABE llegó a Pey sin espacios, y la vista no expone el id de Pey.
    expect(e.pey.cuentas.get("ba1")?.clabe).toBe(clabe);
    if (r.ok) expect(r.tienda).not.toHaveProperty("bank_account_id");

    // Banxico la activa; la siguiente consulta (pasado el intervalo) lo detecta.
    e.pey.cuentas.get("ba1")!.codiStatus = "ACTIVE";
    await e.pg.query("update tiendas set codi_consultado_en = now() - interval '1 minute'");
    expect(await consultarTienda(e.deps, tiendaId)).toMatchObject({ codi_estado: "ACTIVE" });

    const [mango] = await listarProductos(e.db, tiendaId);
    const codi = await cobrarCuenta(
      e.deps,
      { formaPago: "codi", etiqueta: "C1", renglones: [{ producto_id: mango.id, gramos_cobrados: 500, gramos_entregados: 500 }] },
      tiendaId,
    );
    expect(codi).toMatchObject({ ok: true, forma: "codi" });
    expect(e.pey.ultimaCuentaQr).toBe("ba1");
  });

  it("rechaza una CLABE con dígito verificador malo sin llamar a Pey", async () => {
    const buena = clabeDePrueba();
    const mala = buena.slice(0, 17) + String((Number(buena[17]) + 1) % 10);
    const r = await ligarClabe(e.deps, tiendaId, {
      titular: "Guadalupe Pérez",
      clabe: mala,
      entidad: "PERSON",
      rfc: "",
      alias: "",
    });
    expect(r).toMatchObject({ ok: false, status: 400 });
    expect(e.pey.cuentas.size).toBe(0);
  });

  it("la demo sigue cobrando a la cuenta de la API key", async () => {
    const [jitomate] = await listarProductos(e.db);
    const r = await cobrarCuenta(e.deps, {
      formaPago: "codi",
      etiqueta: "C1",
      renglones: [{ producto_id: jitomate.id, gramos_cobrados: 1000, gramos_entregados: 1000 }],
    });
    expect(r).toMatchObject({ ok: true, forma: "codi" });
    expect(e.pey.ultimaCuentaQr).toBeNull();
  });

  it("el webhook bank.account.updated activa la tienda una sola vez", async () => {
    await ligarClabe(e.deps, tiendaId, {
      titular: "Guadalupe Pérez",
      clabe: clabeDePrueba(),
      entidad: "PERSON",
      rfc: "",
      alias: "",
    });
    const evento = {
      type: "bank.account.updated",
      bankAccountId: "ba1",
      codiStatus: "ACTIVE",
      clabe: clabeDePrueba(),
      entity: "PERSON",
    };
    const primero = await procesarWebhook({ ...firmar(evento, "msg_ba_1"), secreto: SECRETO, db: e.db });
    expect(primero).toEqual({ status: 200, cuerpo: { ok: true, resultado: "registrado" } });
    const repetido = await procesarWebhook({ ...firmar(evento, "msg_ba_1"), secreto: SECRETO, db: e.db });
    expect(repetido).toEqual({ status: 200, cuerpo: { ok: true, resultado: "duplicado" } });

    expect(await consultarTienda(e.deps, tiendaId)).toMatchObject({ codi_estado: "ACTIVE" });
    // Lo guardado del evento no incluye la CLABE completa.
    const { rows } = await e.pg.query<{ payload: Record<string, unknown> }>(
      "select payload from webhook_eventos where webhook_id = 'msg_ba_1'",
    );
    expect(rows[0].payload).not.toHaveProperty("clabe");
  });
});
