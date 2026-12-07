import { cancelarCobro } from "@/server/cobros";
import { obtenerDependencias } from "@/server/entorno";
import { cobroPublico, esUuid } from "@/server/respuesta";

// Propósito: POST /api/cobros/:id/cancelar — el vendedor deja de esperar este pago.
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!esUuid(id)) {
    return Response.json({ error: "Cobro no encontrado." }, { status: 404 });
  }

  try {
    const cobro = await cancelarCobro(obtenerDependencias(), id);
    if (!cobro) {
      return Response.json({ error: "Cobro no encontrado." }, { status: 404 });
    }
    return Response.json(cobroPublico(cobro));
  } catch (error) {
    console.error("[api/cobros/:id/cancelar] error", error);
    return Response.json({ error: "Error interno al cancelar el cobro." }, { status: 500 });
  }
}
