import { connection } from "next/server";
import { resumenDeHoy } from "@/server/cuentas";
import { obtenerBase } from "@/server/entorno";

// Propósito: GET /api/ventas/hoy — total vendido y pilón regalado en el día (hora de CDMX).
export async function GET() {
  // Sin esto Next intenta ejecutar la ruta al compilar (no usa datos de la
  // petición) y consultaría la base durante el build. connection() la deja
  // para cuando llega una petición real.
  await connection();
  try {
    const resumen = await resumenDeHoy({ db: obtenerBase(), ahora: () => new Date() });
    return Response.json(resumen, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[api/ventas/hoy] error al resumir", error);
    return Response.json({ error: "No se pudo cargar el resumen de ventas." }, { status: 500 });
  }
}
