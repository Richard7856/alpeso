import { obtenerBase, obtenerSecretoWebhook } from "@/server/entorno";
import { procesarWebhook } from "@/server/webhook";

// Propósito: POST /api/webhooks/pey — URL que se registra en portal.pey.mx.
// Pey la llama cuando alguien paga un QR.
export async function POST(request: Request) {
  // request.text() y no request.json(): la firma se verifica contra el texto exacto recibido.
  const cuerpoCrudo = await request.text();

  try {
    const respuesta = await procesarWebhook({
      cuerpoCrudo,
      headers: request.headers,
      secreto: obtenerSecretoWebhook(),
      db: obtenerBase(),
    });
    return Response.json(respuesta.cuerpo, { status: respuesta.status });
  } catch (error) {
    // Llega aquí si falta configuración (secreto o base). 500 para que Pey reintente cuando se arregle.
    console.error("[api/webhooks/pey] error de configuración", error);
    return Response.json({ error: "Error interno." }, { status: 500 });
  }
}
