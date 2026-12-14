import { obtenerBase } from "@/server/entorno";
import { crearTienda } from "@/server/tiendas";

// Propósito: POST /api/tiendas — dar de alta una tienda con su catálogo.
// Responde la llave del dueño una sola vez: el servidor solo guarda su huella.
export async function POST(request: Request) {
  const cuerpo = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!cuerpo) return Response.json({ error: "Cuerpo JSON inválido." }, { status: 400 });

  try {
    const r = await crearTienda(obtenerBase(), {
      nombre: cuerpo.nombre,
      color: cuerpo.color,
      productos: cuerpo.productos,
    });
    if (!r.ok) return Response.json({ error: r.mensaje }, { status: r.status });
    return Response.json({ tienda_id: r.tiendaId, llave: r.llave }, { status: 201 });
  } catch (error) {
    console.error("[api/tiendas] error al crear", error);
    return Response.json({ error: "No se pudo crear la tienda." }, { status: 500 });
  }
}
