// Cliente de la API de Pey. Campos y rutas tomados de https://docs.pey.mx/openapi.json
// (versión 2026-10-20). Si Pey cambia la API, este es el único archivo que se toca.

import { centavosAPesos } from "@/lib/dinero";
import type { ClientePey, QrCreado, TransaccionPey } from "./tipos";

// Error con el tipo y requestId que devuelve Pey, para poder reportarlo a su soporte.
export class ErrorPey extends Error {
  constructor(
    mensaje: string,
    readonly status: number,
    readonly tipo: string | null,
    readonly requestId: string | null,
  ) {
    super(mensaje);
    this.name = "ErrorPey";
  }
}

// Propósito: construir el cliente con la API key ya leída del entorno del servidor.
// La key entra por parámetro (no se lee aquí) para que las pruebas no necesiten una real.
export function crearClientePey(config: {
  apiKey: string;
  baseUrl: string;
}): ClientePey {
  // Propósito: una llamada a Pey con autenticación, límite de tiempo y errores uniformes.
  async function llamar<T>(ruta: string, opciones: RequestInit): Promise<T> {
    let respuesta: Response;
    try {
      respuesta = await fetch(`${config.baseUrl}${ruta}`, {
        ...opciones,
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        // Sin límite, un Pey lento dejaría al vendedor viendo "generando QR" sin fin.
        signal: AbortSignal.timeout(10_000),
        cache: "no-store",
      });
    } catch (causa) {
      throw new ErrorPey(
        `No se pudo contactar a Pey: ${causa instanceof Error ? causa.message : "error de red"}`,
        0,
        null,
        null,
      );
    }

    const cuerpo: unknown = await respuesta.json().catch(() => null);

    if (!respuesta.ok) {
      const error = (cuerpo as { error?: Record<string, unknown> } | null)?.error;
      throw new ErrorPey(
        typeof error?.message === "string" ? error.message : `Pey respondió ${respuesta.status}`,
        respuesta.status,
        typeof error?.type === "string" ? error.type : null,
        typeof error?.requestId === "string" ? error.requestId : null,
      );
    }

    return cuerpo as T;
  }

  return {
    // Propósito: pedir a Pey un QR CoDi por un monto fijo.
    async crearQr(datos): Promise<QrCreado> {
      const respuesta = await llamar<{ id?: unknown; qrString?: unknown }>("/codi/qr", {
        method: "POST",
        body: JSON.stringify({
          amount: centavosAPesos(datos.montoCentavos),
          // Pey corta en 40 caracteres; lo recortamos nosotros para que no rechace el cobro.
          concept: datos.concepto.slice(0, 40),
          expiration: datos.expiracionSeg,
          // Siempre mandamos numRef propio: el valor por defecto es "0" y hay
          // reportes (no verificados) de bancos que rechazan cobros sin referencia.
          numRef: datos.numRef,
          // El QR lo dibuja el celular a partir de qrString; Pey advierte que
          // pedir la imagen hace más lenta la respuesta.
          generateImage: false,
          // Regresa en el webhook dentro de metadata.externalMetadata: sirve
          // para rastrear un pago aunque algo falle con codiQrId.
          metadata: { cobroId: datos.cobroId },
        }),
      });

      if (typeof respuesta.id !== "string" || typeof respuesta.qrString !== "string") {
        throw new ErrorPey("Pey respondió sin id o sin qrString", 502, null, null);
      }
      return { codiQrId: respuesta.id, qrString: respuesta.qrString };
    },

    // Propósito: plan B si el webhook no llega: preguntar a Pey qué pagos tiene un QR.
    // Solo se lee la primera página (20 más recientes): un QR de un cobro no junta más.
    async listarTransaccionesQr(codiQrId): Promise<TransaccionPey[]> {
      const respuesta = await llamar<{ items?: unknown }>(
        `/transaction/codi/qr/${encodeURIComponent(codiQrId)}`,
        { method: "GET" },
      );
      return Array.isArray(respuesta.items) ? (respuesta.items as TransaccionPey[]) : [];
    },
  };
}
