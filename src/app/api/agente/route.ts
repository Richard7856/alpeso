import { modeloReal, registrarErrorModelo, validarHistorial } from "@/server/agente";
import { agenteVendedor } from "@/server/agenteVendedor";
import { obtenerDependencias } from "@/server/entorno";
import { llaveDe } from "@/server/llave";
import { catalogoPublico, usarCupo } from "@/server/pedidos";
import { autorizar } from "@/server/tiendas";

// El ciclo de herramientas puede tardar varias llamadas al modelo.
export const maxDuration = 60;

// Propósito: POST /api/agente — el vendedor le pregunta al asistente de SU tienda.
export async function POST(request: Request) {
  const cuerpo = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!cuerpo) return Response.json({ error: "Cuerpo JSON inválido." }, { status: 400 });
  const historial = validarHistorial(cuerpo.historial);
  if (typeof historial === "string") return Response.json({ error: historial }, { status: 400 });

  try {
    const deps = obtenerDependencias();
    const permiso = await autorizar(deps.db, cuerpo.tienda_id, llaveDe(request));
    if (!permiso.ok) return Response.json({ error: permiso.mensaje }, { status: permiso.status });

    const modelo = modeloReal();
    if (!modelo) {
      return Response.json(
        { respuesta: "El asistente no está disponible ahora (falta configurar la IA). Mientras, usa las pantallas de Catálogo, Ventas y Corte.", propuestas: [] },
      );
    }
    // Tope por tienda: cada mensaje cuesta créditos de Anthropic. La demo la
    // comparten todos, así que su tope es el que más importa.
    const tope = permiso.esDemo ? 300 : 150;
    if (!(await usarCupo(deps.db, `vendedor:${permiso.tiendaId}`, tope, 3600))) {
      return Response.json({ error: "Muchas preguntas en poco tiempo. Espera unos minutos." }, { status: 429 });
    }

    const datos = await catalogoPublico(deps.db, permiso.tiendaId);
    try {
      const r = await agenteVendedor({
        deps,
        modelo,
        tienda: { id: permiso.tiendaId, nombre: datos?.tienda.nombre ?? "tu tienda", esDemo: permiso.esDemo },
        historial,
      });
      return Response.json(r);
    } catch (error) {
      registrarErrorModelo("api/agente", error);
      return Response.json({ error: "El asistente no respondió. Intenta otra vez." }, { status: 502 });
    }
  } catch (error) {
    console.error("[api/agente] error", error);
    return Response.json({ error: "Error interno del asistente." }, { status: 500 });
  }
}
