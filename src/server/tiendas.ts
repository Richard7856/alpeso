// Tiendas: alta con catálogo, llave del dueño, CLABE en Pey y estado CoDi.
// No conoce Next: recibe la base y Pey ya armados, como cobros.ts, para
// probarse sin red.

import { createHash, randomBytes } from "node:crypto";
import { clabeValida, limpiarClabe } from "@/lib/clabe";
import { ErrorPey } from "./pey";
import { esUuid } from "./respuesta";
import type { BaseDeDatos, ClientePey, EstadoCodi } from "./tipos";

export const TIENDA_DEMO = "00000000-0000-4000-8000-000000000001";
export const COLORES = ["emerald", "sky", "violet", "rose", "amber", "slate"] as const;
export type Color = (typeof COLORES)[number];

// Topes de cordura para el catálogo: un puesto no vende 200 productos y un
// precio de $10,000/kg es un dedo equivocado.
const MAX_PRODUCTOS = 40;
const MAX_PRECIO_KG_CENTAVOS = 1_000_000;

// Consultar a Pey el estado de la CLABE como máximo cada 30 s: Banxico tarda
// días, preguntar más seguido no acelera nada y arriesga un 429.
const INTERVALO_CONSULTA_CODI_SEG = 30;

export interface TiendaVista {
  id: string;
  nombre: string;
  color: Color;
  es_demo: boolean;
  titular: string | null;
  clabe_ultimos4: string | null;
  codi_estado: "sin_cuenta" | EstadoCodi;
  codi_error: string | null;
}

interface TiendaGuardada extends TiendaVista {
  bank_account_id: string | null;
}

export interface ProductoNuevo {
  nombre: string;
  precio_kg_centavos: number;
}

export type Resultado<T> = ({ ok: true } & T) | { ok: false; status: number; mensaje: string };

/** Propósito: huella de la llave del dueño; la base solo guarda esto, nunca la llave. */
export function huellaLlave(llave: string): string {
  return createHash("sha256").update(llave).digest("hex");
}

/** Propósito: ¿quien llama es el dueño de la tienda? La demo la usa cualquiera. */
export async function autorizar(
  db: BaseDeDatos,
  tiendaId: unknown,
  llave: string | null,
): Promise<Resultado<{ tiendaId: string; esDemo: boolean }>> {
  if (typeof tiendaId !== "string" || !esUuid(tiendaId)) {
    return { ok: false, status: 404, mensaje: "Tienda desconocida." };
  }
  const r = await db.rpc<{ existe: boolean; autorizada: boolean; es_demo: boolean }>("autorizar_tienda", {
    p_tienda_id: tiendaId,
    p_llave_hash: llave ? huellaLlave(llave) : null,
  });
  if (!r.existe) return { ok: false, status: 404, mensaje: "Tienda desconocida." };
  // 403 y no 404: el dueño que perdió su llave debe saber que la tienda sí existe.
  if (!r.autorizada) return { ok: false, status: 403, mensaje: "Este celular no tiene la llave de la tienda." };
  return { ok: true, tiendaId, esDemo: r.es_demo };
}

/** Propósito: revisar el catálogo que manda el celular (o la IA) antes de guardarlo. */
export function validarCatalogo(entrada: unknown): ProductoNuevo[] | string {
  if (!Array.isArray(entrada) || entrada.length === 0) return "La tienda necesita al menos un producto.";
  if (entrada.length > MAX_PRODUCTOS) return `Máximo ${MAX_PRODUCTOS} productos.`;
  const vistos = new Set<string>();
  const productos: ProductoNuevo[] = [];
  for (const crudo of entrada) {
    const p = crudo as Partial<Record<keyof ProductoNuevo, unknown>> | null;
    const nombre = typeof p?.nombre === "string" ? p.nombre.replace(/\s+/g, " ").trim().slice(0, 40) : "";
    const precio = p?.precio_kg_centavos;
    if (!nombre) return "Hay un producto sin nombre.";
    if (typeof precio !== "number" || !Number.isInteger(precio) || precio < 1 || precio > MAX_PRECIO_KG_CENTAVOS) {
      return `Revisa el precio de ${nombre}.`;
    }
    // Dos "Jitomate" confunden los botones y el dictado: el segundo se descarta.
    const clave = nombre.toLocaleLowerCase("es-MX");
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    productos.push({ nombre, precio_kg_centavos: precio });
  }
  return productos;
}

/** Propósito: dar de alta una tienda y entregar UNA vez la llave del dueño. */
export async function crearTienda(
  db: BaseDeDatos,
  entrada: { nombre: unknown; color: unknown; productos: unknown },
): Promise<Resultado<{ tiendaId: string; llave: string }>> {
  const nombre = typeof entrada.nombre === "string" ? entrada.nombre.replace(/\s+/g, " ").trim().slice(0, 60) : "";
  if (!nombre) return { ok: false, status: 400, mensaje: "Ponle nombre a tu tienda." };
  const color = COLORES.includes(entrada.color as Color) ? (entrada.color as Color) : "emerald";
  const productos = validarCatalogo(entrada.productos);
  if (typeof productos === "string") return { ok: false, status: 400, mensaje: productos };

  // 32 bytes al azar: imposible de adivinar. Es la "contraseña" del dueño sin
  // que tenga que inventarse una; se guarda en su celular y en su link de respaldo.
  const llave = randomBytes(32).toString("base64url");
  const r = await db.rpc<{ tienda_id: string }>("crear_tienda", {
    p_nombre: nombre,
    p_color: color,
    p_llave_hash: huellaLlave(llave),
    p_productos: productos.map((p, i) => ({ ...p, orden: i + 1 })),
  });
  return { ok: true, tiendaId: r.tienda_id, llave };
}

/** Propósito: quitar del objeto lo que el celular no necesita ver (el id de Pey). */
function vista(t: TiendaGuardada): TiendaVista {
  return {
    id: t.id,
    nombre: t.nombre,
    color: t.color,
    es_demo: t.es_demo,
    titular: t.titular,
    clabe_ultimos4: t.clabe_ultimos4,
    codi_estado: t.codi_estado,
    codi_error: t.codi_error,
  };
}

/** Propósito: leer la tienda y, si su CLABE sigue en trámite, preguntarle a Pey en qué va. */
export async function consultarTienda(
  deps: { db: BaseDeDatos; pey: ClientePey },
  tiendaId: string,
): Promise<TiendaVista | null> {
  const tienda = await deps.db.rpc<TiendaGuardada | null>("leer_tienda", { p_tienda_id: tiendaId });
  if (!tienda) return null;
  if (!tienda.bank_account_id || (tienda.codi_estado !== "PENDING" && tienda.codi_estado !== "PROCESSING")) {
    return vista(tienda);
  }

  const { toca } = await deps.db.rpc<{ toca: boolean }>("reclamar_consulta_codi", {
    p_tienda_id: tiendaId,
    p_intervalo_seg: INTERVALO_CONSULTA_CODI_SEG,
  });
  if (!toca) return vista(tienda);

  try {
    const cuenta = await deps.pey.leerCuentaBancaria(tienda.bank_account_id);
    await deps.db.rpc("actualizar_estado_codi", {
      p_bank_account_id: cuenta.id,
      p_estado: cuenta.codiStatus,
      p_error: cuenta.errorMessage ?? null,
    });
  } catch (error) {
    // Si Pey no responde, se queda el último estado conocido: no se inventa uno.
    console.error("[pey] consulta de cuenta bancaria falló", {
      tiendaId,
      mensaje: error instanceof Error ? error.message : String(error),
    });
  }
  const actual = await deps.db.rpc<TiendaGuardada | null>("leer_tienda", { p_tienda_id: tiendaId });
  return actual ? vista(actual) : null;
}

const RFC = /^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$/;

/** Propósito: registrar en Pey la CLABE de la tienda para que los cobros le lleguen directo. */
export async function ligarClabe(
  deps: { db: BaseDeDatos; pey: ClientePey },
  tiendaId: string,
  entrada: { titular: unknown; clabe: unknown; entidad: unknown; rfc: unknown; alias: unknown },
): Promise<Resultado<{ tienda: TiendaVista }>> {
  const titular = typeof entrada.titular === "string" ? entrada.titular.replace(/\s+/g, " ").trim() : "";
  if (titular.length < 3) return { ok: false, status: 400, mensaje: "Escribe el nombre completo del titular." };
  const clabe = typeof entrada.clabe === "string" ? limpiarClabe(entrada.clabe) : "";
  if (!clabeValida(clabe)) return { ok: false, status: 400, mensaje: "La CLABE no es válida. Revisa los 18 dígitos." };
  const entidad = entrada.entidad === "BUSINESS" ? "BUSINESS" : "PERSON";
  const rfc = typeof entrada.rfc === "string" ? entrada.rfc.trim().toUpperCase() : "";
  // Pey pide 13 caracteres para persona y 12 para empresa.
  if (rfc && (!RFC.test(rfc) || rfc.length !== (entidad === "PERSON" ? 13 : 12))) {
    return { ok: false, status: 400, mensaje: "El RFC no tiene el formato correcto. Puedes dejarlo vacío." };
  }
  const alias = typeof entrada.alias === "string" && entrada.alias.trim() ? entrada.alias.trim() : "AlPeso";

  let cuenta;
  try {
    cuenta = await deps.pey.registrarCuentaBancaria({ alias, titular, clabe, entidad, rfc: rfc || undefined });
  } catch (error) {
    if (error instanceof ErrorPey) {
      // Sin la CLABE en el log: es un dato bancario de una persona.
      console.error("[pey] registro de CLABE falló", { tiendaId, status: error.status, tipo: error.tipo, requestId: error.requestId });
      const mensaje =
        error.tipo === "INVALID_CLABE" || /clabe/i.test(error.message)
          ? "Pey rechazó la CLABE. Revisa que sea correcta y que tu banco tenga CoDi."
          : "No se pudo registrar la CLABE en este momento. Intenta de nuevo.";
      return { ok: false, status: 400, mensaje };
    }
    throw error;
  }

  await deps.db.rpc("ligar_cuenta_bancaria", {
    p_tienda_id: tiendaId,
    p_bank_account_id: cuenta.id,
    p_estado: cuenta.codiStatus,
    p_ultimos4: clabe.slice(-4),
    p_titular: titular.slice(0, 255),
  });
  const tienda = await deps.db.rpc<TiendaGuardada>("leer_tienda", { p_tienda_id: tiendaId });
  return { ok: true, tienda: vista(tienda) };
}

/** Propósito: armar un catálogo sin IA a partir de renglones "jitomate 28". Respaldo si la IA falla. */
export function catalogoDesdeTexto(texto: string): ProductoNuevo[] {
  const productos: ProductoNuevo[] = [];
  // Se corta también en ". " (fin de oración) pero no en "24.50": el punto decimal no lleva espacio.
  for (const linea of texto.split(/[\n,;:]+|\.\s+/)) {
    const m = /^\s*(\p{L}[\p{L} ]*?)(?:\s+a)?\s+\$?\s*(\d{1,5})(?:[.,](\d{1,2}))?\s*(?:\/?\s*(?:kg|kilo|el kilo))?\s*\.?\s*$/iu.exec(linea);
    if (!m) continue;
    // "Vendo mango a 40" → "mango": el verbo no es parte del producto.
    const nombre = m[1].replace(/^(?:(?:vendo|tengo|manejo|tambi[eé]n|y)\s+)+/iu, "").trim();
    const centavos = Number(m[2]) * 100 + (m[3] ? Number(m[3].padEnd(2, "0")) : 0);
    if (nombre && centavos > 0) {
      productos.push({ nombre: nombre[0].toLocaleUpperCase("es-MX") + nombre.slice(1), precio_kg_centavos: centavos });
    }
  }
  return productos;
}
