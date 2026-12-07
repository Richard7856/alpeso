// Dinero en centavos enteros. Este archivo es la única frontera donde se
// convierte desde o hacia pesos con decimales (lo que teclea el vendedor y lo
// que pide la API de Pey). Fuera de aquí nadie multiplica ni divide entre 100.

// Propósito: convertir lo que el vendedor teclea ("12.50", "0.01", "7") a centavos.
// Se hace con texto y no con parseFloat porque 0.1 + 0.2 !== 0.3 en floats:
// con texto, "12.50" son exactamente 1250 centavos. Devuelve null si no es un monto válido.
export function textoACentavos(texto: string): number | null {
  const limpio = texto.trim().replace(",", ".");
  const partes = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(limpio);
  if (!partes) return null;

  const pesos = Number(partes[1]);
  const centavos = Number((partes[2] ?? "").padEnd(2, "0"));
  return pesos * 100 + centavos;
}

// Propósito: convertir centavos al número en pesos que espera Pey en `amount`.
// Pey documenta `amount` como number en MXN; 1 centavo se manda como 0.01.
export function centavosAPesos(centavos: number): number {
  if (!Number.isInteger(centavos) || centavos < 0) {
    throw new Error(`monto en centavos inválido: ${centavos}`);
  }
  return Number((centavos / 100).toFixed(2));
}

// Propósito: convertir el `amount` en pesos que manda Pey a centavos enteros.
// Math.round porque 0.29 * 100 da 28.999999999999996 en floats.
export function pesosACentavos(pesos: number): number {
  if (!Number.isFinite(pesos) || pesos < 0) {
    throw new Error(`monto en pesos inválido: ${pesos}`);
  }
  return Math.round(pesos * 100);
}

// Propósito: mostrar centavos como "$1,234.56" sin pasar por floats.
export function formatearCentavos(centavos: number): string {
  const pesos = Math.trunc(centavos / 100);
  const resto = String(Math.abs(centavos % 100)).padStart(2, "0");
  return `$${pesos.toLocaleString("es-MX")}.${resto}`;
}
