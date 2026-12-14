// Dictado de la cuenta (M6): texto hablado → renglones contra el catálogo.
//
// "dos kilos de jitomate kilo y medio de cebolla medio de limón" →
//   Jitomate 2000 g, Cebolla 1500 g, Limón 500 g.
//
// Es código normal, sin IA: lo mismo dictado da siempre el mismo resultado y
// se puede probar frase por frase. Lo que no se entiende NO se adivina: sale
// marcado para que el vendedor lo capture a mano. Nada de aquí se cobra sin
// pasar por la pantalla de revisión.

export interface RenglonDictado<P> {
  // Lo que se oyó para este renglón, para que el vendedor compare.
  frase: string;
  // null = se dijo una cantidad pero no un producto del catálogo.
  producto: P | null;
  // null = no se dijo cuánto, o se pidió por pieza ("tres limones") y falta pesar.
  gramos: number | null;
}

// Mismo tope que acepta el servidor por renglón.
const GRAMOS_MAXIMOS = 200_000;

const NUMEROS: Record<string, number> = {
  un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8,
  nueve: 9, diez: 10, once: 11, doce: 12, quince: 15, veinte: 20,
};
const KILOS = new Set(["kilo", "kilos", "kg", "kgs", "kilogramo", "kilogramos"]);
const GRAMOS = new Set(["gramo", "gramos", "g", "gr", "grs"]);
const FRACCIONES: Record<string, number> = { medio: 500, media: 500, "1/2": 500, "1/4": 250, "3/4": 750 };

type Ficha =
  // `mil` = milésimas (2.5 → 2500): así "2.5 kilos" se vuelve gramos sin usar decimales.
  | { t: "num"; mil: number; entero: boolean }
  | { t: "frac"; g: number }
  | { t: "cuarto" }
  | { t: "kg" }
  | { t: "g" }
  | { t: "y" }
  | { t: "de" }
  | { t: "otro" };

// Propósito: dejar el texto en una forma única: sin acentos, sin mayúsculas ni
// signos, y con los números separados de las letras ("2kg" → "2 kg").
export function normalizar(texto: string): string[] {
  return texto
    .toLowerCase()
    .replace(/½/g, " 1/2 ")
    .replace(/¼/g, " 1/4 ")
    .replace(/¾/g, " 3/4 ")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    // "1,5 kilos": al dictar en español el decimal puede llegar con coma.
    .replace(/(\d),(\d)/g, "$1.$2")
    .replace(/[^a-z0-9./ ]/g, " ")
    .replace(/(\d)([a-z])/g, "$1 $2")
    // Un punto que no está entre dos dígitos es puntuación, no decimal.
    .replace(/\.(?!\d)|(?<!\d)\./g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

// Propósito: decir qué papel juega cada palabra dentro de una cantidad.
function clasificar(palabra: string): Ficha {
  if (palabra in NUMEROS) return { t: "num", mil: NUMEROS[palabra] * 1000, entero: true };
  const numero = /^(\d{1,6})(?:\.(\d{1,3}))?$/.exec(palabra);
  if (numero) {
    return {
      t: "num",
      mil: Number(numero[1]) * 1000 + Number((numero[2] ?? "").padEnd(3, "0")),
      entero: numero[2] === undefined,
    };
  }
  if (palabra in FRACCIONES) return { t: "frac", g: FRACCIONES[palabra] };
  if (palabra === "cuarto" || palabra === "cuartos") return { t: "cuarto" };
  if (KILOS.has(palabra)) return { t: "kg" };
  if (GRAMOS.has(palabra)) return { t: "g" };
  if (palabra === "y" || palabra === "con") return { t: "y" };
  if (palabra === "de" || palabra === "del") return { t: "de" };
  return { t: "otro" };
}

interface Cantidad {
  // null = número suelto sin unidad pegado al producto: son piezas, no peso.
  gramos: number | null;
  // El número suelto de "tres limones": sirve si el producto se vende por pieza.
  piezas?: number;
  inicio: number;
  fin: number;
}

// Propósito: encontrar todas las cantidades dentro de un tramo de palabras
// ("dos kilos y medio", "250 gramos", "un cuarto", "medio").
function leerCantidades(palabras: string[]): Cantidad[] {
  const f = palabras.map(clasificar);
  const cantidades: Cantidad[] = [];
  let i = 0;

  // Propósito: sumar lo que viene después de los kilos: "y medio", "con 200 gramos", "y un cuarto".
  const extra = (): number => {
    const salto = f[i]?.t === "y" ? 1 : 0;
    const a = f[i + salto];
    const b = f[i + salto + 1];
    // Las fracciones solo suman si van con "y": "un medio kilo" es medio kilo, no kilo y medio.
    if (salto === 1 && a?.t === "frac") return (i += 2), a.g;
    if (salto === 1 && a?.t === "cuarto") return (i += 2), 250;
    if (salto === 1 && a?.t === "num" && b?.t === "cuarto") return (i += 3), Math.round(a.mil / 4);
    if (a?.t === "num" && b?.t === "g") return (i += salto + 2), Math.round(a.mil / 1000);
    return 0;
  };
  // Propósito: saltar "de kilo" después de una fracción ("un cuarto de kilo").
  const saltarDeKilo = () => {
    if (f[i]?.t === "kg") i += 1;
    else if (f[i]?.t === "de" && f[i + 1]?.t === "kg") i += 2;
  };

  while (i < f.length) {
    const inicio = i;
    const actual = f[i];
    let gramos: number | null | undefined;
    let piezas: number | undefined;

    if (actual.t === "num") {
      const sig = f[i + 1];
      if (sig?.t === "cuarto") {
        i += 2;
        gramos = Math.round(actual.mil / 4);
        saltarDeKilo();
      } else if (sig?.t === "g") {
        i += 2;
        gramos = Math.round(actual.mil / 1000);
      } else if (sig?.t === "kg") {
        i += 2;
        gramos = actual.mil + extra();
      } else {
        i += 1;
        const sobra = extra();
        const unidades = actual.mil / 1000;
        if (sobra > 0 || !actual.entero) gramos = actual.mil + sobra; // "dos y medio", "1.5": kilos
        else if (unidades >= 50) gramos = unidades; // "250 de queso": nadie pide 250 kilos
        else if (f[i]?.t === "de") gramos = actual.mil; // "dos de jitomate": kilos
        else {
          gramos = null; // "tres limones": piezas
          piezas = unidades;
        }
      }
    } else if (actual.t === "frac") {
      i += 1;
      gramos = actual.g;
      saltarDeKilo();
    } else if (actual.t === "cuarto") {
      i += 1;
      gramos = 250;
      saltarDeKilo();
    } else if (actual.t === "kg") {
      i += 1;
      gramos = 1000 + extra();
    } else {
      i += 1;
    }

    if (gramos !== undefined) {
      const valido = gramos === null || (gramos > 0 && gramos <= GRAMOS_MAXIMOS);
      cantidades.push({ gramos: valido ? gramos : null, piezas, inicio, fin: i });
    }
  }
  return cantidades;
}

// Propósito: cantidad de un producto por pieza, en milésimas (3 pz = 3000).
// "tres aguacates" trae piezas; "dos de aguacate" trae 2000 "gramos" que aquí
// son 2 piezas. Medio o un cuarto no son piezas: se deja para capturar a mano.
function enPiezas(c: Cantidad | undefined): number | null {
  if (c?.piezas !== undefined) return c.piezas * 1000;
  if (c?.gramos && c.gramos % 1000 === 0 && c.gramos <= 100_000) return c.gramos;
  return null;
}

// Propósito: comparar una palabra dicha con una del catálogo aceptando el plural
// ("limones" = "limon", "papas" = "papa").
function mismaPalabra(dicha: string, catalogo: string): boolean {
  return dicha === catalogo || dicha === `${catalogo}s` || dicha === `${catalogo}es`;
}

// Propósito: convertir lo dictado en renglones. Cada producto mencionado toma
// la cantidad dicha justo antes ("<cantidad> de <producto>", como se pide en un puesto).
export function interpretarDictado<P extends { nombre: string; unidad?: string }>(
  texto: string,
  productos: P[],
): RenglonDictado<P>[] {
  const palabras = normalizar(texto);

  // Formas de nombrar cada producto: el nombre completo y, si no se confunde
  // con otro, solo su primera palabra ("chile" → Chile serrano).
  const nombres = productos.map((p) => ({ producto: p, partes: normalizar(p.nombre) }));
  const formas = nombres.flatMap(({ producto, partes }) => {
    const unica = nombres.filter((n) => n.partes[0] === partes[0]).length === 1;
    return partes.length > 1 && unica ? [{ producto, partes }, { producto, partes: [partes[0]] }] : [{ producto, partes }];
  });
  // Primero las formas largas: "tomate verde" debe ganar antes de probar "tomate".
  formas.sort((a, b) => b.partes.length - a.partes.length);

  const renglones: RenglonDictado<P>[] = [];
  let previas: string[] = [];

  // Propósito: cerrar el tramo acumulado. La última cantidad es del producto;
  // las anteriores se dijeron para algo que no está en el catálogo.
  const cerrar = (producto: P | null, dicho: string[]) => {
    const cantidades = leerCantidades(previas);
    const propia = producto ? cantidades.pop() : undefined;
    for (const c of cantidades) {
      // Un número suelto lejos de un producto ("el cliente 2") es ruido, no un renglón.
      if (c.gramos === null) continue;
      const hasta = cantidades[cantidades.indexOf(c) + 1]?.inicio ?? propia?.inicio ?? previas.length;
      renglones.push({ frase: previas.slice(c.inicio, hasta).join(" "), producto: null, gramos: c.gramos });
    }
    if (producto) {
      const desde = propia?.inicio ?? previas.length;
      renglones.push({
        frase: [...previas.slice(desde), ...dicho].join(" "),
        producto,
        gramos: producto.unidad === "pieza" ? enPiezas(propia) : (propia?.gramos ?? null),
      });
    }
    previas = [];
  };

  for (let i = 0; i < palabras.length; ) {
    const forma = formas.find((f) => f.partes.every((parte, k) => palabras[i + k] && mismaPalabra(palabras[i + k], parte)));
    if (forma) {
      cerrar(forma.producto, palabras.slice(i, i + forma.partes.length));
      i += forma.partes.length;
    } else {
      previas.push(palabras[i]);
      i += 1;
    }
  }
  cerrar(null, []);
  return renglones;
}
