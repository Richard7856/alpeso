// Catálogo editable y existencias (paquete A del POS).
// Cantidades en milésimas de la unidad: gramos para kg, milésimas de pieza
// para pieza (1 pz = 1000). Así el importe y el pilón usan la misma fórmula.

import type { Producto, Unidad } from "./cuentas";
import type { Resultado } from "./tiendas";
import type { BaseDeDatos } from "./tipos";
import { esUuid } from "./respuesta";

export interface ProductoCatalogo extends Producto {
  activo: boolean;
}

export interface ProductoEntrada {
  id: string | null;
  nombre: string;
  precio_centavos: number;
  unidad: Unidad;
  existencia: number | null;
  minimo: number | null;
  activo: boolean;
}

// Topes de cordura: un precio de $10,000 es un dedo equivocado y 10 toneladas
// de existencia no caben en un puesto.
const MAX_PRECIO_CENTAVOS = 1_000_000;
const MAX_EXISTENCIA = 10_000_000; // 10,000 kg o 10,000 piezas
const MAX_NOMBRE = 40;

// Propósito: revisar lo que mandó el celular antes de tocar la base. Devuelve
// solo los campos conocidos; cualquier otra cosa en el cuerpo se ignora.
export function validarProducto(crudo: unknown): ProductoEntrada | string {
  const p = (crudo ?? {}) as Record<string, unknown>;
  const id = p.id === null || p.id === undefined ? null : p.id;
  if (id !== null && (typeof id !== "string" || !esUuid(id))) return "Producto desconocido.";

  const nombre = typeof p.nombre === "string" ? p.nombre.trim() : "";
  if (!nombre) return "Ponle nombre al producto.";
  if (nombre.length > MAX_NOMBRE) return `El nombre admite máximo ${MAX_NOMBRE} letras.`;

  const precio = p.precio_centavos;
  if (typeof precio !== "number" || !Number.isInteger(precio) || precio < 1 || precio > MAX_PRECIO_CENTAVOS) {
    return "Revisa el precio.";
  }

  const unidad = p.unidad;
  if (unidad !== "kg" && unidad !== "pieza") return "Elige si se vende por kilo o por pieza.";

  const cantidad = (v: unknown, nombreCampo: string, minimoPermitido: number): number | null | string => {
    if (v === null || v === undefined) return null;
    if (typeof v !== "number" || !Number.isInteger(v) || v < minimoPermitido || v > MAX_EXISTENCIA) {
      return `Revisa ${nombreCampo}.`;
    }
    // Por pieza solo hay piezas enteras: 2.5 aguacates en inventario es un error de captura.
    if (unidad === "pieza" && v % 1000 !== 0) return `${nombreCampo[0].toUpperCase()}${nombreCampo.slice(1)} debe ser en piezas enteras.`;
    return v;
  };
  // La existencia puede ser negativa (se vendió más de lo registrado); el mínimo no.
  const existencia = cantidad(p.existencia, "la existencia", -MAX_EXISTENCIA);
  if (typeof existencia === "string") return existencia;
  const minimo = cantidad(p.minimo, "el mínimo", 0);
  if (typeof minimo === "string") return minimo;

  const activo = p.activo === undefined ? true : p.activo;
  if (typeof activo !== "boolean") return "Dato inválido.";

  return { id, nombre, precio_centavos: precio, unidad, existencia, minimo, activo };
}

// Propósito: catálogo completo del dueño, incluidos los productos ocultos.
export async function listarCatalogo(db: BaseDeDatos, tiendaId: string): Promise<ProductoCatalogo[]> {
  return db.rpc<ProductoCatalogo[]>("listar_catalogo", { p_tienda_id: tiendaId });
}

// Propósito: crear o cambiar un producto de la tienda (ya autorizada por quien llama).
export async function guardarProducto(
  db: BaseDeDatos,
  tiendaId: string,
  crudo: unknown,
): Promise<Resultado<{ id: string }>> {
  const p = validarProducto(crudo);
  if (typeof p === "string") return { ok: false, status: 400, mensaje: p };
  const r = await db.rpc<{ ok: boolean; id?: string }>("guardar_producto", {
    p_tienda_id: tiendaId,
    p_producto_id: p.id,
    p_nombre: p.nombre,
    p_precio_centavos: p.precio_centavos,
    p_unidad: p.unidad,
    p_existencia: p.existencia,
    p_minimo: p.minimo,
    p_activo: p.activo,
  });
  if (!r.ok || !r.id) return { ok: false, status: 404, mensaje: "Ese producto no es de tu tienda." };
  return { ok: true, id: r.id };
}

// Propósito: "llegó mercancía": sumar a la existencia de un producto.
export async function sumarExistencia(
  db: BaseDeDatos,
  tiendaId: string,
  productoId: unknown,
  cantidad: unknown,
): Promise<Resultado<{ existencia: number }>> {
  if (typeof productoId !== "string" || !esUuid(productoId)) {
    return { ok: false, status: 404, mensaje: "Producto desconocido." };
  }
  if (typeof cantidad !== "number" || !Number.isInteger(cantidad) || cantidad < 1 || cantidad > MAX_EXISTENCIA) {
    return { ok: false, status: 400, mensaje: "Revisa la cantidad que llegó." };
  }
  const r = await db.rpc<{ ok: boolean; existencia?: number }>("sumar_existencia", {
    p_tienda_id: tiendaId,
    p_producto_id: productoId,
    p_cantidad: cantidad,
  });
  if (!r.ok || typeof r.existencia !== "number") {
    return { ok: false, status: 404, mensaje: "Ese producto no es de tu tienda." };
  }
  return { ok: true, existencia: r.existencia };
}
