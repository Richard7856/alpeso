// Productos por kilo o por pieza, vistos desde el celular.
// Las cantidades van en milésimas de la unidad: gramos para kg y milésimas de
// pieza para pieza (1 pz = 1000). Así el importe usa la misma fórmula para
// los dos (cantidad × precio ÷ 1000) y el pilón también.

import { formatearGramos } from "./cuenta";

export type Unidad = "kg" | "pieza";

export interface ProductoVenta {
  id: string;
  nombre: string;
  // Precio por kg, o por pieza si unidad = "pieza".
  precio_kg_centavos: number;
  unidad?: Unidad;
  existencia?: number | null;
  minimo?: number | null;
}

/** Propósito: mostrar una cantidad como la dice el vendedor: "350 g", "1.5 kg", "3 pz". */
export function formatearCantidad(milesimas: number, unidad: Unidad = "kg"): string {
  if (unidad === "pieza") return `${Math.trunc(milesimas / 1000)} pz`;
  return formatearGramos(milesimas);
}

/** Propósito: lo que va después del precio: "/kg" o "/pz". */
export function sufijoUnidad(unidad: Unidad = "kg"): string {
  return unidad === "pieza" ? "/pz" : "/kg";
}

/** Propósito: saber si hay que avisar que un producto se acaba. null = sin inventario o con suficiente. */
export function avisoExistencia(p: Pick<ProductoVenta, "existencia" | "minimo">): "agotado" | "se_acaba" | null {
  if (p.existencia === null || p.existencia === undefined) return null;
  if (p.existencia <= 0) return "agotado";
  if (p.minimo !== null && p.minimo !== undefined && p.existencia <= p.minimo) return "se_acaba";
  return null;
}

/** Propósito: convertir lo tecleado en el inventario ("12.5" kg, "30" piezas) a milésimas,
 * con texto y no parseFloat para no arrastrar errores de decimales. null = inválido. */
export function textoAMilesimas(texto: string, unidad: Unidad): number | null {
  const limpio = texto.trim().replace(",", ".");
  if (unidad === "pieza") {
    if (!/^\d{1,5}$/.test(limpio)) return null;
    return Number(limpio) * 1000;
  }
  const m = /^(\d{1,5})(?:\.(\d{1,3}))?$/.exec(limpio);
  if (!m) return null;
  return Number(m[1]) * 1000 + Number((m[2] ?? "").padEnd(3, "0"));
}

/** Propósito: milésimas a texto editable ("12.5", "30") para llenar el formulario. */
export function milesimasATexto(milesimas: number, unidad: Unidad): string {
  if (unidad === "pieza") return String(Math.trunc(milesimas / 1000));
  const entero = Math.trunc(milesimas / 1000);
  const resto = String(Math.abs(milesimas % 1000)).padStart(3, "0").replace(/0+$/, "");
  return resto ? `${entero}.${resto}` : String(entero);
}
