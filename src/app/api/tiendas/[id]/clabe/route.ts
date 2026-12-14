import { obtenerDependencias } from "@/server/entorno";
import { llaveDe } from "@/server/llave";
import { autorizar, ligarClabe } from "@/server/tiendas";

// Propósito: POST /api/tiendas/:id/clabe — registrar en Pey la CLABE donde la tienda recibe sus cobros.
// Solo el dueño: si cualquiera pudiera cambiarla, podría desviar el dinero a su cuenta.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const cuerpo = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!cuerpo) return Response.json({ error: "Cuerpo JSON inválido." }, { status: 400 });

  try {
    const deps = obtenerDependencias();
    const permiso = await autorizar(deps.db, id, llaveDe(request));
    if (!permiso.ok) return Response.json({ error: permiso.mensaje }, { status: permiso.status });
    if (permiso.esDemo) {
      return Response.json({ error: "La tienda demo no se puede modificar. Crea tu propia tienda." }, { status: 403 });
    }
    const r = await ligarClabe(deps, permiso.tiendaId, {
      titular: cuerpo.titular,
      clabe: cuerpo.clabe,
      entidad: cuerpo.entidad,
      rfc: cuerpo.rfc,
      alias: cuerpo.alias,
    });
    if (!r.ok) return Response.json({ error: r.mensaje }, { status: r.status });
    return Response.json({ tienda: r.tienda });
  } catch (error) {
    console.error("[api/tiendas/:id/clabe] error al ligar", error);
    return Response.json({ error: "No se pudo registrar la CLABE." }, { status: 500 });
  }
}
