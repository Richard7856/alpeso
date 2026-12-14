import { connection } from "next/server";
import { obtenerBase } from "@/server/entorno";
import { leerPedido } from "@/server/pedidos";

// Propósito: GET /api/pedidos/:id — seguimiento del pedido para el cliente. El id
// es un UUID imposible de adivinar: quien lo tiene es quien hizo el pedido.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  try {
    const pedido = await leerPedido(obtenerBase(), id);
    if (!pedido) return Response.json({ error: "Pedido no encontrado." }, { status: 404 });
    return Response.json(pedido, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[api/pedidos/:id] error", error);
    return Response.json({ error: "No se pudo leer el pedido." }, { status: 500 });
  }
}
