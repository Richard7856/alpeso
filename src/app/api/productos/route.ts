import { connection } from "next/server";
import { listarProductos } from "@/server/cuentas";
import { obtenerBase } from "@/server/entorno";
import { esUuid } from "@/server/respuesta";
import { TIENDA_DEMO } from "@/server/tiendas";

// Propósito: GET /api/productos?tienda=<id> — catálogo para los botones de la cuenta rápida.
// Sin ?tienda se usa la demo. El catálogo no es secreto (son precios de un puesto
// público), por eso no pide la llave del dueño.
export async function GET(request: Request) {
  // Sin esto Next intenta ejecutar la ruta al compilar y consultaría la base durante el build.
  await connection();
  const tienda = new URL(request.url).searchParams.get("tienda") || TIENDA_DEMO;
  if (!esUuid(tienda)) return Response.json({ error: "Tienda desconocida." }, { status: 404 });
  try {
    const productos = await listarProductos(obtenerBase(), tienda);
    return Response.json({ productos }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[api/productos] error al listar", error);
    return Response.json({ error: "No se pudo cargar la lista de productos." }, { status: 500 });
  }
}
