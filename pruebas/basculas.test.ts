// Un peso mal leído es un cobro mal hecho: cada intérprete debe dar gramos
// enteros exactos o nada (null), nunca un número aproximado.

import { describe, expect, it } from "vitest";
import { BASCULAS, interpretarTexto } from "@/lib/basculas";

const modelo = (nombre: string) => BASCULAS.find((b) => b.nombre === nombre)!;
const texto = (t: string) => interpretarTexto(new TextEncoder().encode(t));

describe("Femmto BWS12", () => {
  const { interpretar } = modelo("Femmto BWS12");
  it("lee gramos de los bytes 4 y 5", () => {
    // 0x04E2 = 1250 g
    expect(interpretar(new Uint8Array([0xac, 0, 0, 0, 0x04, 0xe2, 0]))).toBe(1250);
  });
  it("ignora mensajes con otro encabezado o incompletos", () => {
    expect(interpretar(new Uint8Array([0xab, 0, 0, 0, 0x04, 0xe2]))).toBeNull();
    expect(interpretar(new Uint8Array([0xac, 0, 0]))).toBeNull();
  });
});

describe("Arboleaf QN-KS", () => {
  const { interpretar } = modelo("Arboleaf QN-KS");
  it("lee gramos cuando la escala es de gramos", () => {
    expect(interpretar(new Uint8Array([0x10, 0, 0, 0, 0, 0x01, 0, 0, 0, 0x01, 0xf4]))).toBe(500);
  });
  it("convierte décimas de gramo a gramos enteros", () => {
    // 0x1388 = 5000 décimas = 500 g
    expect(interpretar(new Uint8Array([0x10, 0, 0, 0, 0, 0x02, 0, 0, 0, 0x13, 0x88]))).toBe(500);
  });
});

describe("básculas que mandan texto", () => {
  it("entiende kilos con decimales sin perder gramos", () => {
    expect(texto("  1.250 KG\r\n")).toBe(1250);
    expect(texto("0.5")).toBe(500);
    // 0.1 + 0.2 en decimales daría 300.00000000000006: aquí debe ser 300 exacto.
    expect(texto("0.3 kg")).toBe(300);
  });
  it("entiende gramos, con unidad o por tamaño", () => {
    expect(texto("1250 G")).toBe(1250);
    expect(texto("1250\r\n")).toBe(1250);
  });
  it("convierte libras", () => {
    expect(texto("1 lb")).toBe(454);
  });
  it("rechaza texto sin número y pesos imposibles", () => {
    expect(texto("ERR")).toBeNull();
    expect(texto("250 kg")).toBeNull();
  });
});
