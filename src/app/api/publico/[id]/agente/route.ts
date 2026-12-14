import { modeloReal, registrarErrorModelo, validarHistorial } from "@/server/agente";
import { agenteCliente, carritoSinIa, limpiarCarrito } from "@/server/agenteCliente";
import { obtenerBase } from "@/server/entorno";
import { catalogoPublico, huellaVisitante, usarCupo } from "@/server/pedidos";

export const maxDuration = 60;

// Propósito: POST /api/publico/:id/agente — el cliente le dice al agente qué quiere y
// recibe la respuesta y el carrito actualizado. Público: por eso los cupos.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const cuerpo = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!cuerpo) return Response.json({ error: "Cuerpo JSON inválido." }, { status: 400 });
  const historial = validarHistorial(cuerpo.historial);
  if (typeof historial === "string") return Response.json({ error: historial }, { status: 400 });

  try {
    const db = obtenerBase();
    const catalogo = await catalogoPublico(db, id);
    if (!catalogo) return Response.json({ error: "Esta tienda no existe." }, { status: 404 });
    const carrito = limpiarCarrito(cuerpo.carrito, catalogo.productos);
    const ultimo = historial[historial.length - 1].texto;

    const modelo = modeloReal();
    if (!modelo) return Response.json(carritoSinIa(ultimo, catalogo, carrito));

    // Dos topes: por visitante (que una persona no lo use de chat gratis) y por
    // tienda al día (que un ataque no gaste todos los créditos).
    const visitante = huellaVisitante(request);
    const conCupo =
      (await usarCupo(db, `cliente:${id}:${visitante}`, 40, 3600)) &&
      (await usarCupo(db, `cliente-tienda:${id}`, 500, 86_400));
    if (!conCupo) return Response.json({ ...carritoSinIa(ultimo, catalogo, carrito), sin_ia: true });

    try {
      return Response.json(await agenteCliente({ modelo, catalogo, carrito, historial }));
    } catch (error) {
      registrarErrorModelo("api/publico/agente", error);
      // Si la IA falla, el cliente igual puede pedir: se usa el intérprete sin IA.
      return Response.json({ ...carritoSinIa(ultimo, catalogo, carrito), sin_ia: true });
    }
  } catch (error) {
    console.error("[api/publico/:id/agente] error", error);
    return Response.json({ error: "Error interno." }, { status: 500 });
  }
}
