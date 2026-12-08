import { connection } from "next/server";
import { listarProductos } from "@/server/cuentas";
import { obtenerBase } from "@/server/entorno";

// Propósito: GET /api/productos — catálogo para los botones de la cuenta rápida.
export async function GET() {
  // Sin esto Next intenta ejecutar la ruta al compilar (no usa datos de la
  // petición) y consultaría la base durante el build. connection() la deja
  // para cuando llega una petición real.
  await connection();
  try {
    const productos = await listarProductos(obtenerBase());
    return Response.json({ productos }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[api/productos] error al listar", error);
    return Response.json({ error: "No se pudo cargar la lista de productos." }, { status: 500 });
  }
}
