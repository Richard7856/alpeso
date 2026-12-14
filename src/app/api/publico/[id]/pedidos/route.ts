import { obtenerDependencias } from "@/server/entorno";
import { crearPedido, huellaVisitante, usarCupo } from "@/server/pedidos";
import { esUuid } from "@/server/respuesta";

// Propósito: POST /api/publico/:id/pedidos — el cliente manda su pedido { cliente, renglones, forma, celular? }.
// Público y sin llave: el total lo calcula la base y el pago lo confirma Pey.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!esUuid(id)) return Response.json({ error: "Esta tienda no existe." }, { status: 404 });
  const cuerpo = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!cuerpo) return Response.json({ error: "Cuerpo JSON inválido." }, { status: 400 });

  try {
    const deps = obtenerDependencias();
    // Cada pedido CoDi pide un QR a Pey (que tiene límite de llamadas): tope por visitante.
    if (!(await usarCupo(deps.db, `pedido:${id}:${huellaVisitante(request)}`, 10, 3600))) {
      return Response.json({ error: "Hiciste muchos pedidos seguidos. Espera un rato." }, { status: 429 });
    }
    const r = await crearPedido(deps, id, {
      cliente: cuerpo.cliente,
      renglones: cuerpo.renglones,
      forma: cuerpo.forma,
      celular: cuerpo.celular,
    });
    if (!r.ok) return Response.json({ error: r.mensaje }, { status: r.status });
    return Response.json({ id: r.id, numero: r.numero, cobro_id: r.cobroId }, { status: 201 });
  } catch (error) {
    console.error("[api/publico/:id/pedidos] error", error);
    return Response.json({ error: "No se pudo enviar el pedido." }, { status: 500 });
  }
}
