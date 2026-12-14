import { cobrarCuenta } from "@/server/cuentas";
import { obtenerDependencias } from "@/server/entorno";
import { llaveDe } from "@/server/llave";
import { cobroPublico } from "@/server/respuesta";
import { autorizar, TIENDA_DEMO } from "@/server/tiendas";

// Propósito: POST /api/cuentas — cierra una cuenta armada en el celular.
// Recibe productos y gramos; el total lo calcula el servidor. Responde con el
// QR CoDi (forma_pago "codi") o con la cuenta ya cobrada ("efectivo").
export async function POST(request: Request) {
  const cuerpo = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!cuerpo) {
    return Response.json({ error: "Cuerpo JSON inválido." }, { status: 400 });
  }

  try {
    const deps = obtenerDependencias();
    // Solo el dueño vende en su tienda: si no, cualquiera podría meterle cuentas falsas.
    const permiso = await autorizar(deps.db, cuerpo.tienda_id ?? TIENDA_DEMO, llaveDe(request));
    if (!permiso.ok) return Response.json({ error: permiso.mensaje }, { status: permiso.status });
    const resultado = await cobrarCuenta(
      deps,
      {
        renglones: cuerpo.renglones,
        etiqueta: cuerpo.etiqueta,
        formaPago: cuerpo.forma_pago,
        celular: cuerpo.celular,
      },
      permiso.tiendaId,
    );
    if (!resultado.ok) {
      return Response.json({ error: resultado.mensaje }, { status: resultado.status });
    }
    if (resultado.forma === "efectivo") {
      return Response.json(
        { forma_pago: "efectivo", cuenta_id: resultado.cuentaId, total_centavos: resultado.totalCentavos },
        { status: 201 },
      );
    }
    return Response.json({ forma_pago: "codi", cobro: cobroPublico(resultado.cobro) }, { status: 201 });
  } catch (error) {
    console.error("[api/cuentas] error al cobrar", error);
    return Response.json({ error: "Error interno al cobrar la cuenta." }, { status: 500 });
  }
}
