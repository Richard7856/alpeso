// Cliente de la API de Pey. Campos y rutas tomados de https://docs.pey.mx/openapi.json
// (versión 2026-10-20). Si Pey cambia la API, este es el único archivo que se toca.

import { centavosAPesos } from "@/lib/dinero";
import type { ClientePey, CuentaBancariaPey, EstadoCodi, PushCreado, QrCreado, TransaccionPey } from "./tipos";

const ESTADOS_CODI: readonly EstadoCodi[] = ["PENDING", "PROCESSING", "ACTIVE", "ERROR"];

// Propósito: revisar la forma de una cuenta bancaria que devuelve Pey. La
// respuesta trae la CLABE completa; aquí se descarta para que no viaje más lejos.
function leerCuenta(respuesta: Record<string, unknown>): CuentaBancariaPey {
  const estado = respuesta.codiStatus as EstadoCodi;
  if (typeof respuesta.id !== "string" || !ESTADOS_CODI.includes(estado)) {
    throw new ErrorPey("Pey respondió una cuenta bancaria sin id o sin codiStatus", 502, null, null);
  }
  return {
    id: respuesta.id,
    codiStatus: estado,
    ...(typeof respuesta.errorMessage === "string" ? { errorMessage: respuesta.errorMessage } : {}),
  };
}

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
          // El dinero va directo a la CLABE de la tienda. Sin este campo, Pey
          // deposita en la cuenta de la API key: solo válido para la tienda demo.
          ...(datos.bankAccountId ? { bankAccountId: datos.bankAccountId } : {}),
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

    // Propósito: mandar un cobro CoDi push: le llega al cliente como
    // notificación de su banco, sin escanear nada (POST /codi/pn).
    async crearPush(datos): Promise<PushCreado> {
      const respuesta = await llamar<{ transactionId?: unknown }>("/codi/pn", {
        method: "POST",
        body: JSON.stringify({
          amount: centavosAPesos(datos.montoCentavos),
          phoneNumber: datos.celular,
          concept: datos.concepto.slice(0, 40),
          expiration: datos.expiracionSeg,
          numRef: datos.numRef,
          metadata: { cobroId: datos.cobroId },
          ...(datos.bankAccountId ? { bankAccountId: datos.bankAccountId } : {}),
        }),
      });
      if (typeof respuesta.transactionId !== "string") {
        throw new ErrorPey("Pey respondió el push sin transactionId", 502, null, null);
      }
      return { transactionId: respuesta.transactionId };
    },

    // Propósito: plan B del push: preguntar a Pey si la transacción ya se pagó.
    async leerTransaccion(id): Promise<TransaccionPey | null> {
      try {
        return await llamar<TransaccionPey>(`/transaction/${encodeURIComponent(id)}`, { method: "GET" });
      } catch (error) {
        if (error instanceof ErrorPey && error.status === 404) return null;
        throw error;
      }
    },

    // Propósito: registrar la CLABE de una tienda para que reciba CoDi.
    // Pey la deja en PENDING y Banxico la activa en hasta 5 días hábiles.
    async registrarCuentaBancaria(datos): Promise<CuentaBancariaPey> {
      const respuesta = await llamar<Record<string, unknown>>("/bank-account", {
        method: "POST",
        body: JSON.stringify({
          alias: datos.alias.slice(0, 255),
          name: datos.titular.slice(0, 255),
          clabe: datos.clabe,
          entity: datos.entidad,
          ...(datos.rfc ? { taxId: datos.rfc } : {}),
        }),
      });
      return leerCuenta(respuesta);
    },

    // Propósito: preguntar en qué va el registro CoDi de una CLABE.
    async leerCuentaBancaria(id): Promise<CuentaBancariaPey> {
      const respuesta = await llamar<Record<string, unknown>>(`/bank-account/${encodeURIComponent(id)}`, {
        method: "GET",
      });
      return leerCuenta(respuesta);
    },
  };
}
