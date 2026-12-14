import { connection } from "next/server";
import { hacerCorte, verCorte } from "@/server/corte";
import { obtenerBase } from "@/server/entorno";
import { llaveDe } from "@/server/llave";
import { autorizar, TIENDA_DEMO } from "@/server/tiendas";

// Propósito: GET /api/corte?tienda=<id> — caja abierta desde el último corte y cortes recientes.
export async function GET(request: Request) {
  await connection();
  const tienda = new URL(request.url).searchParams.get("tienda") || TIENDA_DEMO;
  try {
    const db = obtenerBase();
    const permiso = await autorizar(db, tienda, llaveDe(request));
    if (!permiso.ok) return Response.json({ error: permiso.mensaje }, { status: permiso.status });
    return Response.json(await verCorte(db, permiso.tiendaId), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[api/corte] error al leer", error);
    return Response.json({ error: "No se pudo cargar la caja." }, { status: 500 });
  }
}

// Propósito: POST /api/corte — cerrar la caja { tienda_id, fondo_centavos, contado_centavos }.
export async function POST(request: Request) {
  const cuerpo = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!cuerpo) return Response.json({ error: "Cuerpo JSON inválido." }, { status: 400 });
  try {
    const db = obtenerBase();
    const permiso = await autorizar(db, cuerpo.tienda_id, llaveDe(request));
    if (!permiso.ok) return Response.json({ error: permiso.mensaje }, { status: permiso.status });
    const r = await hacerCorte(db, permiso.tiendaId, { fondo: cuerpo.fondo_centavos, contado: cuerpo.contado_centavos });
    if (!r.ok) return Response.json({ error: r.mensaje }, { status: r.status });
    return Response.json({ corte: r.corte }, { status: 201 });
  } catch (error) {
    console.error("[api/corte] error al cortar", error);
    return Response.json({ error: "No se pudo hacer el corte." }, { status: 500 });
  }
}
