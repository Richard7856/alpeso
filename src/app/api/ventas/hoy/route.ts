import { connection } from "next/server";
import { resumenDeHoy } from "@/server/cuentas";
import { obtenerBase } from "@/server/entorno";
import { llaveDe } from "@/server/llave";
import { autorizar, TIENDA_DEMO } from "@/server/tiendas";

// Propósito: GET /api/ventas/hoy?tienda=<id> — total vendido y pilón del día (hora de CDMX).
// Las ventas de una tienda solo las ve su dueño.
export async function GET(request: Request) {
  await connection();
  const tienda = new URL(request.url).searchParams.get("tienda") || TIENDA_DEMO;
  try {
    const db = obtenerBase();
    const permiso = await autorizar(db, tienda, llaveDe(request));
    if (!permiso.ok) return Response.json({ error: permiso.mensaje }, { status: permiso.status });
    const resumen = await resumenDeHoy({ db, ahora: () => new Date() }, permiso.tiendaId);
    return Response.json(resumen, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[api/ventas/hoy] error al resumir", error);
    return Response.json({ error: "No se pudo cargar el resumen de ventas." }, { status: 500 });
  }
}
