// Aviso silencioso de pago (M4): vibración en vez de sonido.
//
// En un tianguis el "ding" no se oye y una persona sorda no lo oye nunca.
// Los dos patrones se distinguen sin mirar: varios golpes cortos = entró el
// dinero; uno solo y largo = no entró.

export type TipoAviso = "pagado" | "no_pagado";

// Milisegundos: vibra, pausa, vibra… Pulsos de 200 ms porque por debajo de
// ~100 ms muchos teléfonos baratos no alcanzan a mover el motor.
const PATRONES: Record<TipoAviso, number[]> = {
  pagado: [200, 120, 200, 120, 200],
  no_pagado: [1000],
};

// Propósito: saber si este navegador puede vibrar (iPhone y computadoras no).
export function puedeVibrar(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
}

// Propósito: hacer vibrar el teléfono con el patrón del aviso. Devuelve false
// si el navegador no vibra o lo rechazó; "true" no garantiza que se sintió
// (el modo "No molestar" puede silenciarlo sin avisar a la página).
export function vibrar(tipo: TipoAviso): boolean {
  if (!puedeVibrar()) return false;
  try {
    return navigator.vibrate(PATRONES[tipo]);
  } catch {
    return false;
  }
}
