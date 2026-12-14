// Corte de caja: cuánto se vendió desde el último corte, separado en efectivo
// y CoDi, y si el efectivo contado cuadra con lo esperado (fondo + ventas).

import type { ResumenVentas } from "./cuentas";
import type { Resultado } from "./tiendas";
import type { BaseDeDatos } from "./tipos";

export interface Corte {
  id: string;
  desde: string;
  hasta: string;
  cuentas: number;
  efectivo_centavos: number;
  codi_centavos: number;
  fondo_centavos: number;
  contado_centavos: number | null;
  diferencia_centavos: number | null;
  creado_en: string;
}

export interface VistaCorte {
  desde: string;
  resumen: ResumenVentas;
  cortes: Corte[];
}

// Tope de cordura: una caja de tianguis no tiene un millón de pesos.
const MAX_CENTAVOS = 100_000_000;

// Propósito: lo que lleva la caja abierta y los últimos cortes.
export async function verCorte(db: BaseDeDatos, tiendaId: string): Promise<VistaCorte> {
  return db.rpc<VistaCorte>("ver_corte", { p_tienda_id: tiendaId });
}

// Propósito: cerrar la caja con el fondo inicial y, si se contó, el efectivo real.
export async function hacerCorte(
  db: BaseDeDatos,
  tiendaId: string,
  entrada: { fondo: unknown; contado: unknown },
): Promise<Resultado<{ corte: Corte }>> {
  const esMonto = (v: unknown): v is number =>
    typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= MAX_CENTAVOS;
  const fondo = entrada.fondo ?? 0;
  if (!esMonto(fondo)) return { ok: false, status: 400, mensaje: "Revisa el fondo de caja." };
  const contado = entrada.contado ?? null;
  if (contado !== null && !esMonto(contado)) return { ok: false, status: 400, mensaje: "Revisa el efectivo contado." };

  const r = await db.rpc<{ ok: boolean; corte?: Corte }>("hacer_corte", {
    p_tienda_id: tiendaId,
    p_fondo_centavos: fondo,
    p_contado_centavos: contado,
  });
  if (!r.ok || !r.corte) return { ok: false, status: 404, mensaje: "Tienda desconocida." };
  return { ok: true, corte: r.corte };
}
