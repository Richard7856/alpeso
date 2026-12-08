// Cuentas por peso: gramos enteros y centavos enteros. Lo usan el celular
// (para mostrar el total mientras se arma la cuenta) y las pruebas. El importe
// que de verdad se cobra lo recalcula el servidor con sus propios precios.

// Propósito: importe de un renglón. Misma fórmula que crear_cuenta en SQL:
// gramos × precio por kg ÷ 1000, al centavo más cercano (el medio centavo sube).
// Con enteros, "+ 500 y cortar" es ese redondeo sin pasar por decimales.
export function importeCentavos(gramos: number, precioKgCentavos: number): number {
  return Math.floor((gramos * precioKgCentavos + 500) / 1000);
}

// Propósito: convertir lo tecleado en kilos ("1.25", "0.350", "2") a gramos.
// Con texto y no con parseFloat: 1.15 * 1000 da 1149.9999999999998 en floats.
// Devuelve null si no es un peso válido.
export function textoAGramos(texto: string): number | null {
  const limpio = texto.trim().replace(",", ".");
  const partes = /^(\d{0,3})(?:\.(\d{0,3}))?$/.exec(limpio);
  if (!partes || (partes[1] === "" && !partes[2])) return null;

  const kilos = Number(partes[1] || "0");
  const gramos = Number((partes[2] ?? "").padEnd(3, "0"));
  const total = kilos * 1000 + gramos;
  return total > 0 ? total : null;
}

// Propósito: mostrar gramos como los dice un vendedor: "350 g", "1 kg", "1.25 kg".
export function formatearGramos(gramos: number): string {
  if (gramos < 1000) return `${gramos} g`;
  const kilos = Math.trunc(gramos / 1000);
  const resto = String(gramos % 1000).padStart(3, "0").replace(/0+$/, "");
  return resto ? `${kilos}.${resto} kg` : `${kilos} kg`;
}
