import { connection } from "next/server";
import { guardarProducto, listarCatalogo } from "@/server/catalogo";
import { obtenerBase } from "@/server/entorno";
import { llaveDe } from "@/server/llave";
import { autorizar, TIENDA_DEMO } from "@/server/tiendas";

// Propósito: GET /api/catalogo?tienda=<id> — catálogo completo (con ocultos) para el dueño.
export async function GET(request: Request) {
  await connection();
  const tienda = new URL(request.url).searchParams.get("tienda") || TIENDA_DEMO;
  try {
    const db = obtenerBase();
    const permiso = await autorizar(db, tienda, llaveDe(request));
    if (!permiso.ok) return Response.json({ error: permiso.mensaje }, { status: permiso.status });
    const productos = await listarCatalogo(db, permiso.tiendaId);
    return Response.json({ productos, es_demo: permiso.esDemo }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[api/catalogo] error al listar", error);
    return Response.json({ error: "No se pudo cargar el catálogo." }, { status: 500 });
  }
}

// Propósito: POST /api/catalogo — crear o cambiar un producto { tienda_id, producto }.
// La demo no se edita: la comparten todos los que la prueban y un cambio se lo verían los demás.
export async function POST(request: Request) {
  const cuerpo = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!cuerpo) return Response.json({ error: "Cuerpo JSON inválido." }, { status: 400 });
  try {
    const db = obtenerBase();
    const permiso = await autorizar(db, cuerpo.tienda_id, llaveDe(request));
    if (!permiso.ok) return Response.json({ error: permiso.mensaje }, { status: permiso.status });
    if (permiso.esDemo) {
      return Response.json(
        { error: "El catálogo de la demo no se edita. Crea tu tienda para tener el tuyo." },
        { status: 403 },
      );
    }
    const r = await guardarProducto(db, permiso.tiendaId, cuerpo.producto);
    if (!r.ok) return Response.json({ error: r.mensaje }, { status: r.status });
    return Response.json({ id: r.id });
  } catch (error) {
    console.error("[api/catalogo] error al guardar", error);
    return Response.json({ error: "No se pudo guardar el producto." }, { status: 500 });
  }
}
