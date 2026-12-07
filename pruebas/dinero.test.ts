import { describe, expect, it } from "vitest";
import { centavosAPesos, formatearCentavos, pesosACentavos, textoACentavos } from "@/lib/dinero";

describe("dinero", () => {
  it("convierte texto a centavos sin floats", () => {
    expect(textoACentavos("0.01")).toBe(1);
    expect(textoACentavos("12.5")).toBe(1250);
    expect(textoACentavos("12,50")).toBe(1250);
    expect(textoACentavos("7")).toBe(700);
    expect(textoACentavos(" 1500.99 ")).toBe(150099);
  });

  it("rechaza texto que no es un monto", () => {
    for (const malo of ["", "abc", "1.234", "-5", "1e3", ".5", "12."]) {
      expect(textoACentavos(malo)).toBeNull();
    }
  });

  it("convierte entre centavos y los pesos de Pey", () => {
    expect(centavosAPesos(1)).toBe(0.01);
    expect(centavosAPesos(15000)).toBe(150);
    // 0.29 * 100 = 28.999999999999996 en floats
    expect(pesosACentavos(0.29)).toBe(29);
    expect(pesosACentavos(150)).toBe(15000);
    expect(() => centavosAPesos(1.5)).toThrow();
  });

  it("formatea para pantalla", () => {
    expect(formatearCentavos(1)).toBe("$0.01");
    expect(formatearCentavos(123456)).toBe("$1,234.56");
  });
});
