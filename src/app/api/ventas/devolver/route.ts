import { obtenerBase } from "@/server/entorno";
import { llaveDe } from "@/server/llave";
import { autorizar } from "@/server/tiendas";
import { devolverVenta } from "@/server/ventas";

// Propósito: POST /api/ventas/devolver — { tienda_id, cuenta_id }: devolver una venta en efectivo.
export async function POST(request: Request) {
  const cuerpo = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!cuerpo) return Response.json({ error: "Cuerpo JSON inválido." }, { status: 400 });
  try {
    const db = obtenerBase();
    const permiso = await autorizar(db, cuerpo.tienda_id, llaveDe(request));
    if (!permiso.ok) return Response.json({ error: permiso.mensaje }, { status: permiso.status });
    const r = await devolverVenta(db, permiso.tiendaId, cuerpo.cuenta_id);
    if (!r.ok) return Response.json({ error: r.mensaje }, { status: r.status });
    return Response.json({ monto_centavos: r.montoCentavos });
  } catch (error) {
    console.error("[api/ventas/devolver] error", error);
    return Response.json({ error: "No se pudo devolver la venta." }, { status: 500 });
  }
}
