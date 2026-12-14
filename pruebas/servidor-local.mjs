// Servidor de mentira para ver la app en la computadora sin llaves reales.
// Imita las dos cosas con las que habla el backend:
//   - Supabase: POST /rest/v1/rpc/<funcion>  (Postgres en memoria con las migraciones reales)
//   - Pey:      POST /pey/codi/qr, POST /pey/codi/pn, GET /pey/transaction/<id>,
//               GET /pey/transaction/codi/qr/<id>,
//               POST /pey/bank-account y GET /pey/bank-account/<id>
// Extra: GET /pagar/<id> marca un QR como pagado, para ver la pantalla verde.
//        GET /activar/<id> simula que Banxico activó una CLABE.
// No se usa en producción: vive en pruebas/ y solo arranca con `npm run servidor:local`.

import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { PGlite } from "@electric-sql/pglite";

const PUERTO = 54399;
const pg = new PGlite();
await pg.exec("create role anon; create role authenticated; create role service_role;");
for (const archivo of readdirSync("supabase/migrations").sort()) {
  await pg.exec(readFileSync(`supabase/migrations/${archivo}`, "utf8"));
}

const transacciones = new Map();
const cuentasBancarias = new Map();
let consecutivo = 0;

// Propósito: leer el cuerpo JSON de una petición.
async function leerJson(peticion) {
  let texto = "";
  for await (const trozo of peticion) texto += trozo;
  return texto ? JSON.parse(texto) : {};
}

createServer(async (peticion, respuesta) => {
  const responder = (status, cuerpo) => {
    respuesta.writeHead(status, { "Content-Type": "application/json" });
    respuesta.end(JSON.stringify(cuerpo));
  };

  try {
    const ruta = new URL(peticion.url, "http://local").pathname;

    const rpc = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(ruta);
    if (rpc) {
      const argumentos = await leerJson(peticion);
      const nombres = Object.keys(argumentos);
      const lista = nombres.map((n, i) => `${n} => $${i + 1}`).join(", ");
      const { rows } = await pg.query(
        `select ${rpc[1]}(${lista}) as r`,
        nombres.map((n) => argumentos[n]),
      );
      return responder(200, rows[0].r);
    }

    if (ruta === "/pey/codi/qr") {
      const datos = await leerJson(peticion);
      consecutivo += 1;
      const id = `local${consecutivo}`;
      transacciones.set(id, { monto: datos.amount, pagos: [] });
      return responder(200, { id, qrString: JSON.stringify({ TYP: 20, IDC: id, nota: "QR de prueba local" }) });
    }

    // CoDi push: el "celular" no recibe nada; /pagar/<transactionId> simula que el cliente aceptó.
    if (ruta === "/pey/codi/pn") {
      const datos = await leerJson(peticion);
      if (!/^[0-9]{10}$/.test(String(datos.phoneNumber))) {
        return responder(400, { error: { message: "phoneNumber must be a 10-digit string", type: "INVALID_PARAMETER" } });
      }
      consecutivo += 1;
      const id = `localpn${consecutivo}`;
      transacciones.set(id, { monto: datos.amount, pagos: [] });
      return responder(200, { transactionId: id, codiId: "00000000000000000000" });
    }

    const transaccion = /^\/pey\/transaction\/(localpn\w+)$/.exec(ruta);
    if (transaccion) {
      const t = transacciones.get(transaccion[1]);
      if (!t) return responder(404, { error: { message: "not found" } });
      return responder(200, t.pagos[0] ? { ...t.pagos[0], id: transaccion[1] } : { id: transaccion[1], status: "PENDING", amount: t.monto });
    }

    const consulta = /^\/pey\/transaction\/codi\/qr\/(\w+)$/.exec(ruta);
    if (consulta) return responder(200, { items: transacciones.get(consulta[1])?.pagos ?? [] });

    if (ruta === "/pey/bank-account" && peticion.method === "POST") {
      await leerJson(peticion);
      const id = `localba${cuentasBancarias.size + 1}`;
      cuentasBancarias.set(id, "PENDING");
      return responder(200, { id, codiStatus: "PENDING" });
    }

    const cuenta = /^\/pey\/bank-account\/(\w+)$/.exec(ruta);
    if (cuenta) {
      if (!cuentasBancarias.has(cuenta[1])) return responder(404, { error: { message: "not found" } });
      return responder(200, { id: cuenta[1], codiStatus: cuentasBancarias.get(cuenta[1]) });
    }

    const activar = /^\/activar\/(\w+)$/.exec(ruta);
    if (activar) {
      cuentasBancarias.set(activar[1], "ACTIVE");
      return responder(200, { ok: true });
    }

    const pagar = /^\/pagar\/(\w+)$/.exec(ruta);
    if (pagar) {
      const qr = transacciones.get(pagar[1]);
      if (!qr) return responder(404, { error: "QR desconocido" });
      qr.pagos.push({
        id: `tx-${pagar[1]}`,
        status: "PAID",
        amount: qr.monto,
        datePaid: Math.floor(Date.now() / 1000),
      });
      return responder(200, { ok: true });
    }

    responder(404, { error: "ruta desconocida" });
  } catch (error) {
    responder(500, { message: error instanceof Error ? error.message : String(error) });
  }
}).listen(PUERTO, "127.0.0.1", () => console.log(`servidor local de prueba en http://127.0.0.1:${PUERTO}`));
