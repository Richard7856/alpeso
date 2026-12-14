import { MAX_DESCRIPCION, sugerirCatalogo } from "@/server/ia";

// Tope simple por IP para que nadie use la ruta para gastar la cuenta de IA.
// Vive en memoria de una instancia: no es exacto en Vercel, pero frena el abuso obvio.
const VENTANA_MS = 10 * 60 * 1000;
const MAX_POR_VENTANA = 8;
const usos = new Map<string, number[]>();

// Propósito: ¿esta IP ya pidió demasiadas sugerencias en los últimos 10 minutos?
function excedido(ip: string): boolean {
  const ahora = Date.now();
  const recientes = (usos.get(ip) ?? []).filter((t) => ahora - t < VENTANA_MS);
  recientes.push(ahora);
  usos.set(ip, recientes);
  return recientes.length > MAX_POR_VENTANA;
}

// Propósito: POST /api/tiendas/sugerir — la IA propone nombre y catálogo a partir de la descripción del puesto.
export async function POST(request: Request) {
  const cuerpo = (await request.json().catch(() => null)) as { descripcion?: unknown } | null;
  const descripcion = typeof cuerpo?.descripcion === "string" ? cuerpo.descripcion.trim() : "";
  if (descripcion.length < 3) {
    return Response.json({ error: "Cuéntanos qué vendes." }, { status: 400 });
  }
  if (descripcion.length > MAX_DESCRIPCION) {
    return Response.json({ error: `Máximo ${MAX_DESCRIPCION} letras.` }, { status: 400 });
  }
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (excedido(ip)) {
    return Response.json({ error: "Muchos intentos seguidos. Espera unos minutos." }, { status: 429 });
  }

  const sugerencia = await sugerirCatalogo(descripcion);
  return Response.json(sugerencia);
}
