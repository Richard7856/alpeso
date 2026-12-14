import { connection } from "next/server";
import { obtenerDependencias } from "@/server/entorno";
import { llaveDe } from "@/server/llave";
import { autorizar, consultarTienda } from "@/server/tiendas";

// Propósito: GET /api/tiendas/:id — datos de la tienda y estado de su CoDi (solo el dueño).
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  try {
    const deps = obtenerDependencias();
    const permiso = await autorizar(deps.db, id, llaveDe(request));
    if (!permiso.ok) return Response.json({ error: permiso.mensaje }, { status: permiso.status });
    const tienda = await consultarTienda(deps, permiso.tiendaId);
    if (!tienda) return Response.json({ error: "Tienda desconocida." }, { status: 404 });
    return Response.json({ tienda }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[api/tiendas/:id] error al leer", error);
    return Response.json({ error: "No se pudo leer la tienda." }, { status: 500 });
  }
}
