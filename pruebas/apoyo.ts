// Apoyo de pruebas: Postgres en memoria con la migración real y un Pey simulado.
// Así se prueba el SQL de verdad (no una imitación) sin proyecto en la nube.

import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import type { Dependencias } from "@/server/cobros";
import type { BaseDeDatos, ClientePey, CuentaBancariaPey, TransaccionPey } from "@/server/tipos";

// Propósito: base nueva y vacía por prueba, para que una no contamine a otra.
export async function crearBaseDePrueba(): Promise<{ db: BaseDeDatos; pg: PGlite }> {
  const pg = new PGlite();
  // La migración da permisos a roles que Supabase trae de fábrica; aquí hay que crearlos.
  await pg.exec("create role anon; create role authenticated; create role service_role;");
  // Todas las migraciones en orden, igual que se aplican en el proyecto real.
  const carpeta = "supabase/migrations";
  for (const archivo of readdirSync(carpeta).sort()) {
    await pg.exec(readFileSync(`${carpeta}/${archivo}`, "utf8"));
  }

  const db: BaseDeDatos = {
    async rpc<T>(funcion: string, argumentos: Record<string, unknown>): Promise<T> {
      const nombres = Object.keys(argumentos);
      const lista = nombres.map((n, i) => `${n} => $${i + 1}`).join(", ");
      const { rows } = await pg.query<{ r: T }>(
        `select ${funcion}(${lista}) as r`,
        nombres.map((n) => argumentos[n]),
      );
      return rows[0].r;
    },
  };
  return { db, pg };
}

export interface PeySimulado extends ClientePey {
  transacciones: Map<string, TransaccionPey[]>;
  llamadasCrear: number;
  llamadasListar: number;
  fallarAlCrear: boolean;
  fallarAlListar: boolean;
  // Cuentas bancarias "registradas", por id, y la CLABE recibida (para revisar que llegó limpia).
  cuentas: Map<string, CuentaBancariaPey & { clabe: string }>;
  ultimaCuentaQr: string | null | undefined;
  // Pushes enviados (celular incluido) y transacciones por id para el plan B del push.
  pushes: Array<{ celular: string; montoCentavos: number; transactionId: string }>;
  transaccionesPush: Map<string, TransaccionPey>;
}

// Propósito: Pey de mentira que entrega QRs y deja decidir qué transacciones "existen".
export function crearPeySimulado(): PeySimulado {
  const pey: PeySimulado = {
    transacciones: new Map(),
    llamadasCrear: 0,
    llamadasListar: 0,
    fallarAlCrear: false,
    fallarAlListar: false,
    cuentas: new Map(),
    ultimaCuentaQr: undefined,
    pushes: [],
    transaccionesPush: new Map(),
    async crearPush(datos) {
      pey.llamadasCrear += 1;
      if (pey.fallarAlCrear) {
        const { ErrorPey } = await import("@/server/pey");
        throw new ErrorPey("phoneNumber must be a 10-digit string", 400, "INVALID_PARAMETER", "req-2");
      }
      const transactionId = `pn${pey.pushes.length + 1}`;
      pey.pushes.push({ celular: datos.celular, montoCentavos: datos.montoCentavos, transactionId });
      return { transactionId };
    },
    async leerTransaccion(id) {
      pey.llamadasListar += 1;
      if (pey.fallarAlListar) throw new Error("Pey caído");
      return pey.transaccionesPush.get(id) ?? null;
    },
    async crearQr(datos) {
      pey.llamadasCrear += 1;
      pey.ultimaCuentaQr = datos.bankAccountId;
      if (pey.fallarAlCrear) {
        const { ErrorPey } = await import("@/server/pey");
        throw new ErrorPey("API key does not have CoDi enabled", 400, "INVALID_STATE", "req-1");
      }
      const codiQrId = `qr${pey.llamadasCrear}`;
      return { codiQrId, qrString: `{"IDC":"${codiQrId}"}` };
    },
    async listarTransaccionesQr(codiQrId) {
      pey.llamadasListar += 1;
      if (pey.fallarAlListar) throw new Error("Pey caído");
      return pey.transacciones.get(codiQrId) ?? [];
    },
    async registrarCuentaBancaria(datos) {
      const id = `ba${pey.cuentas.size + 1}`;
      pey.cuentas.set(id, { id, codiStatus: "PENDING", clabe: datos.clabe });
      return { id, codiStatus: "PENDING" };
    },
    async leerCuentaBancaria(id) {
      const cuenta = pey.cuentas.get(id);
      if (!cuenta) throw new Error("cuenta desconocida");
      return { id, codiStatus: cuenta.codiStatus };
    },
  };
  return pey;
}

// Propósito: dependencias de prueba con reloj controlable.
export async function crearEntorno() {
  const { db, pg } = await crearBaseDePrueba();
  const pey = crearPeySimulado();
  const reloj = { ahora: new Date() };
  const deps: Dependencias = { db, pey, ahora: () => reloj.ahora, limiteCentavos: null };
  return { deps, db, pg, pey, reloj };
}
