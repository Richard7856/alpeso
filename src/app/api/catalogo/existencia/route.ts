import { sumarExistencia } from "@/server/catalogo";
import { obtenerBase } from "@/server/entorno";
import { llaveDe } from "@/server/llave";
import { autorizar } from "@/server/tiendas";

// Propósito: POST /api/catalogo/existencia — "llegó mercancía" { tienda_id, producto_id, cantidad }.
// Se permite en la demo: solo suma inventario, no cambia nombres ni precios.
export async function POST(request: Request) {
  const cuerpo = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!cuerpo) return Response.json({ error: "Cuerpo JSON inválido." }, { status: 400 });
  try {
    const db = obtenerBase();
    const permiso = await autorizar(db, cuerpo.tienda_id, llaveDe(request));
    if (!permiso.ok) return Response.json({ error: permiso.mensaje }, { status: permiso.status });
    const r = await sumarExistencia(db, permiso.tiendaId, cuerpo.producto_id, cuerpo.cantidad);
    if (!r.ok) return Response.json({ error: r.mensaje }, { status: r.status });
    return Response.json({ existencia: r.existencia });
  } catch (error) {
    console.error("[api/catalogo/existencia] error al sumar", error);
    return Response.json({ error: "No se pudo registrar la mercancía." }, { status: 500 });
  }
}
