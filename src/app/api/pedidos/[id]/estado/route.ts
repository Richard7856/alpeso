import { obtenerBase } from "@/server/entorno";
import { llaveDe } from "@/server/llave";
import { marcarPedido } from "@/server/pedidos";
import { autorizar } from "@/server/tiendas";

// Propósito: POST /api/pedidos/:id/estado — el dueño marca { tienda_id, estado: entregado | cancelado }.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const cuerpo = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!cuerpo) return Response.json({ error: "Cuerpo JSON inválido." }, { status: 400 });
  try {
    const db = obtenerBase();
    const permiso = await autorizar(db, cuerpo.tienda_id, llaveDe(request));
    if (!permiso.ok) return Response.json({ error: permiso.mensaje }, { status: permiso.status });
    const r = await marcarPedido(db, permiso.tiendaId, id, cuerpo.estado);
    if (!r.ok) return Response.json({ error: r.mensaje }, { status: r.status });
    return Response.json({ ok: true });
  } catch (error) {
    console.error("[api/pedidos/:id/estado] error", error);
    return Response.json({ error: "No se pudo actualizar el pedido." }, { status: 500 });
  }
}
