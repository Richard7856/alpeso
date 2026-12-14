// Qué tienda está usando este celular y la llave de su dueño (localStorage).
// La llave es la única prueba de que el celular es del dueño: sin ella no se
// puede vender en la tienda, ver sus ventas ni cambiar su CLABE.

import { reiniciarCuentas } from "./almacenCuentas";

export const TIENDA_DEMO = "00000000-0000-4000-8000-000000000001";
export const ENCABEZADO_LLAVE = "x-alpeso-llave";

export type ColorTienda = "emerald" | "sky" | "violet" | "rose" | "amber" | "slate";

export interface TiendaLocal {
  id: string;
  llave: string | null;
  nombre: string;
  color: ColorTienda;
}

// Clases completas escritas a mano: Tailwind solo incluye las que encuentra
// literalmente en el código, no las que se arman con texto ("bg-" + color).
export const COLORES: Record<ColorTienda, { nombre: string; fuerte: string; suave: string; texto: string; anillo: string }> = {
  emerald: { nombre: "Verde", fuerte: "bg-emerald-600", suave: "bg-emerald-50", texto: "text-emerald-700", anillo: "ring-emerald-600" },
  sky: { nombre: "Azul", fuerte: "bg-sky-600", suave: "bg-sky-50", texto: "text-sky-700", anillo: "ring-sky-600" },
  violet: { nombre: "Morado", fuerte: "bg-violet-600", suave: "bg-violet-50", texto: "text-violet-700", anillo: "ring-violet-600" },
  rose: { nombre: "Rosa", fuerte: "bg-rose-600", suave: "bg-rose-50", texto: "text-rose-700", anillo: "ring-rose-600" },
  amber: { nombre: "Naranja", fuerte: "bg-amber-500", suave: "bg-amber-50", texto: "text-amber-700", anillo: "ring-amber-500" },
  slate: { nombre: "Gris", fuerte: "bg-slate-700", suave: "bg-slate-50", texto: "text-slate-700", anillo: "ring-slate-700" },
};

const LLAVE = "alpeso.tienda.v1";
const DEMO: TiendaLocal = { id: TIENDA_DEMO, llave: null, nombre: "Recaudería demo", color: "emerald" };

let actual: TiendaLocal | null = null;
const oyentes = new Set<() => void>();

// Propósito: revisar lo guardado; si viene de otra versión, se vuelve a la demo.
function esValida(v: unknown): v is TiendaLocal {
  const t = v as TiendaLocal | null;
  return !!t && typeof t.id === "string" && (t.llave === null || typeof t.llave === "string") && typeof t.nombre === "string" && t.color in COLORES;
}

/** Propósito: tienda activa del celular; la demo si nunca se creó una. */
export function leerTienda(): TiendaLocal {
  if (actual) return actual;
  try {
    const guardada: unknown = JSON.parse(window.localStorage.getItem(LLAVE) ?? "null");
    actual = esValida(guardada) ? guardada : DEMO;
  } catch {
    actual = DEMO;
  }
  return actual;
}

/** Propósito: lo que se pinta en el servidor, donde no hay celular que leer. */
export function leerTiendaServidor(): TiendaLocal {
  return DEMO;
}

/** Propósito: avisar a React cuando cambia la tienda activa. */
export function suscribirTienda(oyente: () => void): () => void {
  oyentes.add(oyente);
  return () => oyentes.delete(oyente);
}

/** Propósito: cambiar de tienda (nueva, recuperada o la demo). Vacía las cuentas abiertas de la anterior. */
export function usarTienda(tienda: TiendaLocal | null): void {
  const nueva = tienda ?? DEMO;
  const cambio = leerTienda().id !== nueva.id;
  actual = nueva;
  try {
    window.localStorage.setItem(LLAVE, JSON.stringify(nueva));
  } catch {
    // Sin almacenamiento la tienda vive hasta recargar; el link de respaldo la recupera.
  }
  if (cambio) reiniciarCuentas();
  oyentes.forEach((o) => o());
}

/** Propósito: encabezado con la llave del dueño para las rutas que la piden. */
export function encabezadosTienda(tienda: TiendaLocal): Record<string, string> {
  return tienda.llave ? { [ENCABEZADO_LLAVE]: tienda.llave } : {};
}

/** Propósito: link para recuperar la tienda en otro celular. La llave va después
 * del "#": esa parte nunca se manda al servidor ni queda en sus logs. */
export function linkDeRespaldo(tienda: TiendaLocal): string {
  return `${window.location.origin}/mi-tienda#t=${tienda.id}.${tienda.llave ?? ""}`;
}
