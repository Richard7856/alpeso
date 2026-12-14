import { connection } from "next/server";
import { obtenerBase } from "@/server/entorno";
import { llaveDe } from "@/server/llave";
import { listarPedidos } from "@/server/pedidos";
import { autorizar, TIENDA_DEMO } from "@/server/tiendas";

// Propósito: GET /api/pedidos?tienda=<id> — pedidos en línea recientes (solo el dueño).
export async function GET(request: Request) {
  await connection();
  const tienda = new URL(request.url).searchParams.get("tienda") || TIENDA_DEMO;
  try {
    const db = obtenerBase();
    const permiso = await autorizar(db, tienda, llaveDe(request));
    if (!permiso.ok) return Response.json({ error: permiso.mensaje }, { status: permiso.status });
    return Response.json({ pedidos: await listarPedidos(db, permiso.tiendaId) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[api/pedidos] error", error);
    return Response.json({ error: "No se pudieron cargar los pedidos." }, { status: 500 });
  }
}
