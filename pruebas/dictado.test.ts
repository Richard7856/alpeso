// El dictado llega del reconocimiento de voz sin comas y con números a veces
// en palabra y a veces en cifra. Estas frases son las formas comunes de pedir
// en un puesto; lo que no se entiende debe salir marcado, nunca adivinado.

import { describe, expect, it } from "vitest";
import { interpretarDictado } from "@/lib/dictado";

const CATALOGO = ["Jitomate", "Cebolla", "Papa", "Limón", "Aguacate", "Chile serrano", "Tomate verde", "Nopal", "Plátano"].map(
  (nombre) => ({ nombre }),
);

// Propósito: resumir el resultado como "Producto:gramos" para comparar de un vistazo.
const leer = (texto: string) =>
  interpretarDictado(texto, CATALOGO).map((r) => `${r.producto?.nombre ?? "?"}:${r.gramos ?? "sin peso"}`);

describe("interpretarDictado", () => {
  it("entiende la frase del brief, sin comas", () => {
    expect(leer("dos kilos de jitomate kilo y medio de cebolla medio de limón")).toEqual([
      "Jitomate:2000",
      "Cebolla:1500",
      "Limón:500",
    ]);
  });

  it("entiende cifras, abreviaturas y decimales como los escribe el reconocedor", () => {
    expect(leer("2 kg de papa, 1.5 kilos de jitomate, 250 g de chile serrano, 1/2 kilo de nopales")).toEqual([
      "Papa:2000",
      "Jitomate:1500",
      "Chile serrano:250",
      "Nopal:500",
    ]);
    expect(leer("1,5 kg de papa y ½ de limón")).toEqual(["Papa:1500", "Limón:500"]);
  });

  it("entiende cuartos y combinaciones", () => {
    expect(leer("un cuarto de chile, tres cuartos de aguacate, dos kilos y un cuarto de papa")).toEqual([
      "Chile serrano:250",
      "Aguacate:750",
      "Papa:2250",
    ]);
    expect(leer("un kilo con 200 gramos de cebolla, dos y medio de jitomate, un medio kilo de papa")).toEqual([
      "Cebolla:1200",
      "Jitomate:2500",
      "Papa:500",
    ]);
  });

  it("un número sin unidad son kilos solo si dice 'de'; pegado al producto son piezas", () => {
    expect(leer("dos de jitomate")).toEqual(["Jitomate:2000"]);
    expect(leer("tres limones y un aguacate")).toEqual(["Limón:sin peso", "Aguacate:sin peso"]);
    expect(leer("250 de chile")).toEqual(["Chile serrano:250"]);
  });

  it("distingue tomate verde de jitomate y acepta plurales", () => {
    expect(leer("un kilo de tomates verdes y uno de jitomates")).toEqual(["Tomate verde:1000", "Jitomate:1000"]);
    expect(leer("medio de tomate, un kilo de plátanos")).toEqual(["Tomate verde:500", "Plátano:1000"]);
  });

  it("marca lo que no está en el catálogo en vez de pegárselo al siguiente producto", () => {
    expect(leer("dos kilos de mango un kilo de cebolla")).toEqual(["?:2000", "Cebolla:1000"]);
    expect(leer("medio de mamey")).toEqual(["?:500"]);
  });

  it("producto sin cantidad queda sin peso, y el ruido no crea renglones", () => {
    expect(leer("dame por favor cebolla")).toEqual(["Cebolla:sin peso"]);
    expect(leer("el cliente 2 quiere un kilo de papa por favor")).toEqual(["Papa:1000"]);
    expect(leer("")).toEqual([]);
  });

  it("rechaza pesos imposibles", () => {
    expect(leer("500 kilos de papa")).toEqual(["Papa:sin peso"]);
  });
});

describe("dictado de productos por pieza", () => {
  const catalogo = [
    { nombre: "Aguacate", unidad: "pieza" },
    { nombre: "Jitomate", unidad: "kg" },
  ];
  it("'tres aguacates' son 3 piezas y medio kilo de aguacate no se adivina", () => {
    const r = interpretarDictado("tres aguacates y dos kilos de jitomate", catalogo);
    expect(r.map((x) => [x.producto?.nombre, x.gramos])).toEqual([
      ["Aguacate", 3000],
      ["Jitomate", 2000],
    ]);
    expect(interpretarDictado("medio de aguacate", catalogo)[0].gramos).toBeNull();
  });
});
