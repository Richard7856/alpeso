// "Seguir atendiendo" (M4): al dejar un QR pendiente, la pantalla debe quedar
// en una cuenta donde se pueda capturar, nunca en otro QR ni en una cuenta bloqueada.
// Corre sin navegador: el almacén trabaja solo en memoria si no hay localStorage.

import { beforeEach, describe, expect, it } from "vitest";
import {
  abrirCuenta,
  actualizarCuentas,
  atenderOtraCuenta,
  cambiarCuenta,
  leerCuentas,
  quitarCuenta,
} from "@/lib/almacenCuentas";

beforeEach(() => {
  actualizarCuentas(() => ({
    cuentas: [{ id: "a", nombre: "Cliente 1", renglones: [], cobroId: null }],
    activaId: "a",
  }));
});

describe("atenderOtraCuenta", () => {
  it("abre una cuenta nueva si la única que hay tiene un QR pendiente", () => {
    cambiarCuenta("a", (c) => ({ ...c, cobroId: "cobro-1" }));
    atenderOtraCuenta();
    const estado = leerCuentas();
    expect(estado.cuentas).toHaveLength(2);
    expect(estado.activaId).not.toBe("a");
    expect(estado.cuentas[1].nombre).toBe("Cliente 2");
    // El QR pendiente no se pierde: sigue amarrado a su cuenta.
    expect(estado.cuentas[0].cobroId).toBe("cobro-1");
  });

  it("reutiliza una cuenta libre en vez de abrir otra", () => {
    abrirCuenta();
    const libre = leerCuentas().activaId;
    actualizarCuentas((actual) => ({ ...actual, activaId: "a" }));
    cambiarCuenta("a", (c) => ({ ...c, cobroId: "cobro-1" }));
    atenderOtraCuenta();
    expect(leerCuentas().cuentas).toHaveLength(2);
    expect(leerCuentas().activaId).toBe(libre);
  });
});

describe("quitarCuenta", () => {
  it("al cerrar la cuenta activa pasa a una sin QR pendiente", () => {
    abrirCuenta();
    abrirCuenta();
    const [, segunda, tercera] = leerCuentas().cuentas;
    cambiarCuenta(segunda.id, (c) => ({ ...c, cobroId: "cobro-2" }));
    actualizarCuentas((actual) => ({ ...actual, activaId: "a" }));
    quitarCuenta("a");
    expect(leerCuentas().activaId).toBe(tercera.id);
  });
});
