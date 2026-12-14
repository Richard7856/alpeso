import { connection } from "next/server";
import { obtenerBase } from "@/server/entorno";
import { catalogoPublico } from "@/server/pedidos";

// Propósito: GET /api/publico/:id — tienda y productos para el link público (sin llave).
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  try {
    const catalogo = await catalogoPublico(obtenerBase(), id);
    if (!catalogo) return Response.json({ error: "Esta tienda no existe." }, { status: 404 });
    return Response.json(catalogo, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[api/publico/:id] error", error);
    return Response.json({ error: "No se pudo cargar la tienda." }, { status: 500 });
  }
}
