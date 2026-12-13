// Intérpretes de básculas Bluetooth (M5): bytes que manda la báscula → gramos enteros.
//
// COMPONENTE PREVIO: los protocolos vienen del POS anterior del fundador
// (Richard7856/POS, src/hooks/useBluetoothScale.ts, commit 867aaf2, abril 2026).
// En el hackatón se reescribieron para devolver gramos enteros (el POS usaba
// kilos con decimales) y se les pusieron pruebas.
//
// No se copió la báscula Etekcity "da": en el POS su fórmula era una
// aproximación sin confirmar, y un peso mal leído es un cobro mal hecho.

export interface DefinicionBascula {
  nombre: string;
  // Servicio Bluetooth (UUID completo en minúsculas) con el que se reconoce el modelo.
  servicio: string;
  // Si el modelo usa un canal fijo para avisar el peso; si no, se toma el primero que avise.
  canal?: string;
  // Devuelve gramos, o null si el mensaje no trae un peso válido.
  interpretar(bytes: Uint8Array): number | null;
}

// Mismo tope que acepta el servidor por renglón: lo que pase de aquí es una lectura rota.
const GRAMOS_MAXIMOS = 200_000;

// Propósito: descartar lecturas imposibles antes de que lleguen a una cuenta.
function gramosValidos(gramos: number): number | null {
  return Number.isInteger(gramos) && gramos >= 0 && gramos <= GRAMOS_MAXIMOS ? gramos : null;
}

// Propósito: leer la Femmto BWS12. Encabezado 0xAC; el peso va en los bytes
// 4 y 5 y ya viene en gramos.
function interpretarFemmto(b: Uint8Array): number | null {
  if (b.length < 6 || b[0] !== 0xac) return null;
  return gramosValidos((b[4] << 8) | b[5]);
}

// Propósito: leer la Arboleaf QN-KS. Encabezado 0x10; el peso va en los bytes
// 9 y 10. El byte 5 dice la escala: 0x02 = décimas de gramo.
function interpretarArboleaf(b: Uint8Array): number | null {
  if (b.length < 11 || b[0] !== 0x10) return null;
  const crudo = (b[9] << 8) | b[10];
  return gramosValidos(b[5] === 0x02 ? Math.round(crudo / 10) : crudo);
}

// Propósito: leer básculas que mandan el peso como texto ("  1.250 KG", "1250 G")
// por el servicio Nordic UART, como la Assistrus B03H.
// El formato exacto no está confirmado contra una báscula real: se aceptan las
// variantes comunes y, sin unidad, un entero mayor a 999 se toma como gramos.
export function interpretarTexto(b: Uint8Array): number | null {
  const texto = new TextDecoder("utf-8", { fatal: false }).decode(b);
  const partes = /(\d{1,6})(?:\.(\d{1,4}))?\s*(kg|g|lb)?/i.exec(texto);
  if (!partes) return null;
  const enteros = Number(partes[1]);
  // Milésimas de la unidad, armadas con enteros para no arrastrar errores de decimales.
  const milesimas = enteros * 1000 + Number((partes[2] ?? "").padEnd(3, "0").slice(0, 3));
  const unidad = (partes[3] ?? "").toLowerCase();

  if (unidad === "g" || (unidad === "" && partes[2] === undefined && enteros > 999)) {
    return gramosValidos(Math.round(milesimas / 1000));
  }
  // 1 libra = 453.592 g. Las milésimas de libra por 453592 dan millonésimas de gramo.
  if (unidad === "lb") return gramosValidos(Math.round((milesimas * 453_592) / 1_000_000));
  // "kg" o sin unidad: las milésimas de kilo ya son gramos.
  return gramosValidos(milesimas);
}

export const BASCULAS: DefinicionBascula[] = [
  { nombre: "Femmto BWS12", servicio: "0000ffb0-0000-1000-8000-00805f9b34fb", interpretar: interpretarFemmto },
  { nombre: "Arboleaf QN-KS", servicio: "0000fff0-0000-1000-8000-00805f9b34fb", interpretar: interpretarArboleaf },
  {
    nombre: "Assistrus B03H",
    servicio: "6e400001-b5a3-f393-e0a9-e50e24dcca9f",
    canal: "6e400003-b5a3-f393-e0a9-e50e24dcca9f",
    interpretar: interpretarTexto,
  },
];
