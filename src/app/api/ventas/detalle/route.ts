import { connection } from "next/server";
import { obtenerBase } from "@/server/entorno";
import { llaveDe } from "@/server/llave";
import { autorizar, TIENDA_DEMO } from "@/server/tiendas";
import { ventasDeHoy } from "@/server/ventas";

// Propósito: GET /api/ventas/detalle?tienda=<id> — ventas de hoy una por una (solo el dueño).
export async function GET(request: Request) {
  await connection();
  const tienda = new URL(request.url).searchParams.get("tienda") || TIENDA_DEMO;
  try {
    const db = obtenerBase();
    const permiso = await autorizar(db, tienda, llaveDe(request));
    if (!permiso.ok) return Response.json({ error: permiso.mensaje }, { status: permiso.status });
    const ventas = await ventasDeHoy({ db, ahora: () => new Date() }, permiso.tiendaId);
    return Response.json({ ventas }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[api/ventas/detalle] error", error);
    return Response.json({ error: "No se pudieron cargar las ventas." }, { status: 500 });
  }
}
