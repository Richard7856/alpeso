// Cuentas abiertas guardadas en el celular (localStorage).
//
// Por qué aquí y no en el servidor: cada toque debe responder al instante
// aunque la señal del mercado sea mala. El servidor solo entra al cobrar.
// Costo: las cuentas abiertas no se ven desde otro teléfono.
//
// Tiene forma de "almacén externo" (suscribir / leer) para usarse con
// useSyncExternalStore: es la manera en que React lee algo que vive fuera de
// él sin que la página pintada en el servidor choque con la del celular.

import { importeCentavos } from "@/lib/cuenta";

export interface RenglonLocal {
  id: string;
  productoId: string;
  nombre: string;
  // Precio con el que se muestra el total en pantalla. El que se cobra lo pone el servidor.
  precioKgCentavos: number;
  // Milésimas de la unidad: gramos si es por kg, milésimas de pieza si es por pieza.
  gramosCobrados: number;
  gramosEntregados: number;
  // Falta en cuentas guardadas antes de la venta por pieza: se leen como kg.
  unidad?: "kg" | "pieza";
}

export interface CuentaLocal {
  id: string;
  nombre: string;
  renglones: RenglonLocal[];
  // Cobro CoDi en curso. Se guarda para que una recarga de la página no
  // pierda de vista un QR que el cliente quizá ya está pagando.
  cobroId: string | null;
}

export interface EstadoCuentas {
  cuentas: CuentaLocal[];
  activaId: string;
}

const LLAVE = "alpeso.cuentas.v1";

// Mismo objeto siempre: es lo que se pinta en el servidor y antes de leer el celular.
const ESTADO_INICIAL: EstadoCuentas = {
  cuentas: [{ id: "inicial", nombre: "Cliente 1", renglones: [], cobroId: null }],
  activaId: "inicial",
};

let estado: EstadoCuentas | null = null;
const oyentes = new Set<() => void>();

// Propósito: comprobar que lo guardado tiene la forma esperada. Si otra
// versión de la app dejó algo distinto, se empieza de cero en vez de tronar.
function esEstadoValido(valor: unknown): valor is EstadoCuentas {
  const v = valor as EstadoCuentas | null;
  return (
    !!v &&
    typeof v.activaId === "string" &&
    Array.isArray(v.cuentas) &&
    v.cuentas.length > 0 &&
    v.cuentas.every(
      (c) =>
        typeof c.id === "string" &&
        typeof c.nombre === "string" &&
        Array.isArray(c.renglones) &&
        c.renglones.every(
          (r) =>
            typeof r.id === "string" &&
            typeof r.productoId === "string" &&
            Number.isInteger(r.precioKgCentavos) &&
            Number.isInteger(r.gramosCobrados) &&
            Number.isInteger(r.gramosEntregados),
        ),
    )
  );
}

// Propósito: leer el estado actual; la primera vez lo carga del celular.
export function leerCuentas(): EstadoCuentas {
  if (estado) return estado;
  try {
    const guardado: unknown = JSON.parse(window.localStorage.getItem(LLAVE) ?? "null");
    estado = esEstadoValido(guardado) ? guardado : ESTADO_INICIAL;
  } catch {
    // Modo incógnito estricto o almacenamiento lleno: se trabaja solo en memoria.
    estado = ESTADO_INICIAL;
  }
  return estado;
}

// Propósito: lo que se pinta en el servidor, donde no hay celular que leer.
export function leerCuentasServidor(): EstadoCuentas {
  return ESTADO_INICIAL;
}

// Propósito: avisar a React cada vez que cambian las cuentas.
export function suscribirCuentas(oyente: () => void): () => void {
  oyentes.add(oyente);
  return () => oyentes.delete(oyente);
}

// Propósito: aplicar un cambio, guardarlo en el celular y avisar a la pantalla.
export function actualizarCuentas(cambio: (actual: EstadoCuentas) => EstadoCuentas): void {
  estado = cambio(leerCuentas());
  try {
    window.localStorage.setItem(LLAVE, JSON.stringify(estado));
  } catch {
    // Si no se puede guardar, la cuenta sigue viva en memoria hasta recargar.
  }
  oyentes.forEach((oyente) => oyente());
}

// Propósito: empezar de cero al cambiar de tienda: los renglones apuntan a
// productos de la tienda anterior y el servidor los rechazaría.
export function reiniciarCuentas(): void {
  actualizarCuentas(() => ESTADO_INICIAL);
}

// Propósito: total de una cuenta tal como se muestra mientras se arma.
export function totalDeCuenta(cuenta: CuentaLocal): number {
  return cuenta.renglones.reduce((suma, r) => suma + importeCentavos(r.gramosCobrados, r.precioKgCentavos), 0);
}

// Propósito: nombre para una cuenta nueva: el "Cliente N" más bajo que esté libre.
function siguienteNombre(cuentas: CuentaLocal[]): string {
  const usados = new Set(cuentas.map((c) => c.nombre));
  let n = 1;
  while (usados.has(`Cliente ${n}`)) n += 1;
  return `Cliente ${n}`;
}

// Propósito: abrir otra cuenta y dejarla activa (llegó otro cliente).
export function abrirCuenta(): void {
  actualizarCuentas((actual) => {
    const nueva: CuentaLocal = {
      id: crypto.randomUUID(),
      nombre: siguienteNombre(actual.cuentas),
      renglones: [],
      cobroId: null,
    };
    return { cuentas: [...actual.cuentas, nueva], activaId: nueva.id };
  });
}

// Propósito: quitar una cuenta (ya cobrada o descartada). Siempre queda al
// menos una abierta: la pantalla nunca debe quedarse sin dónde capturar.
export function quitarCuenta(cuentaId: string): void {
  actualizarCuentas((actual) => {
    const resto = actual.cuentas.filter((c) => c.id !== cuentaId);
    if (resto.length === 0) {
      const nueva: CuentaLocal = { id: crypto.randomUUID(), nombre: "Cliente 1", renglones: [], cobroId: null };
      return { cuentas: [nueva], activaId: nueva.id };
    }
    // Si se quitó la activa, se pasa a una sin QR pendiente: saltar a otro QR
    // justo después de cerrar un cobro confunde.
    const activaId = resto.some((c) => c.id === actual.activaId)
      ? actual.activaId
      : (resto.find((c) => !c.cobroId) ?? resto[0]).id;
    return { cuentas: resto, activaId };
  });
}

// Propósito: "Seguir atendiendo". Deja pendiente el QR de la cuenta activa y
// pasa a una cuenta sin cobro en curso; si no hay ninguna, abre una nueva.
export function atenderOtraCuenta(): void {
  actualizarCuentas((actual) => {
    const libre = actual.cuentas.find((c) => !c.cobroId);
    if (libre) return { ...actual, activaId: libre.id };
    const nueva: CuentaLocal = {
      id: crypto.randomUUID(),
      nombre: siguienteNombre(actual.cuentas),
      renglones: [],
      cobroId: null,
    };
    return { cuentas: [...actual.cuentas, nueva], activaId: nueva.id };
  });
}

// Propósito: cambiar una sola cuenta sin tocar las demás.
export function cambiarCuenta(cuentaId: string, cambio: (cuenta: CuentaLocal) => CuentaLocal): void {
  actualizarCuentas((actual) => ({
    ...actual,
    cuentas: actual.cuentas.map((c) => (c.id === cuentaId ? cambio(c) : c)),
  }));
}

// Propósito: pasar a la caja un pedido en línea que se paga al recoger. Usa la
// cuenta activa si está vacía (así no se acumulan "Cliente N" sin nada) o abre otra.
export function abrirCuentaConRenglones(nombre: string, renglones: Omit<RenglonLocal, "id">[]): void {
  actualizarCuentas((actual) => {
    const nueva: CuentaLocal = {
      id: crypto.randomUUID(),
      nombre: nombre.slice(0, 30),
      renglones: renglones.map((r) => ({ ...r, id: crypto.randomUUID() })),
      cobroId: null,
    };
    const activa = actual.cuentas.find((c) => c.id === actual.activaId);
    const resto = activa && activa.renglones.length === 0 && !activa.cobroId
      ? actual.cuentas.filter((c) => c.id !== activa.id)
      : actual.cuentas;
    return { cuentas: [...resto, nueva], activaId: nueva.id };
  });
}
