import { crearCobro } from "@/server/cobros";
import { obtenerDependencias } from "@/server/entorno";
import { cobroPublico } from "@/server/respuesta";

// Propósito: POST /api/cobros — crea una cuenta por un monto y devuelve su QR CoDi.
export async function POST(request: Request) {
  const cuerpo = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!cuerpo) {
    return Response.json({ error: "Cuerpo JSON inválido." }, { status: 400 });
  }

  try {
    const resultado = await crearCobro(obtenerDependencias(), {
      montoCentavos: cuerpo.monto_centavos,
      concepto: cuerpo.concepto,
    });
    if (!resultado.ok) {
      return Response.json({ error: resultado.mensaje }, { status: resultado.status });
    }
    return Response.json(cobroPublico(resultado.cobro), { status: 201 });
  } catch (error) {
    // El detalle va al log del servidor, no al navegador: puede traer nombres de variables o de tablas.
    console.error("[api/cobros] error al crear", error);
    return Response.json({ error: "Error interno al crear el cobro." }, { status: 500 });
  }
}
