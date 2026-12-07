import { consultarCobro } from "@/server/cobros";
import { obtenerDependencias } from "@/server/entorno";
import { cobroPublico, esUuid } from "@/server/respuesta";

// Propósito: GET /api/cobros/:id — estado del cobro. El celular lo llama cada
// 2 s; es la única fuente de "pagada": el navegador nunca lo decide por su cuenta.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!esUuid(id)) {
    return Response.json({ error: "Cobro no encontrado." }, { status: 404 });
  }

  try {
    const cobro = await consultarCobro(obtenerDependencias(), id);
    if (!cobro) {
      return Response.json({ error: "Cobro no encontrado." }, { status: 404 });
    }
    return Response.json(cobroPublico(cobro), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[api/cobros/:id] error al consultar", error);
    return Response.json({ error: "Error interno al consultar el cobro." }, { status: 500 });
  }
}
