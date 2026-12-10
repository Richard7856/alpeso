"use client";

import { useEffect } from "react";
import type { CobroVista } from "@/components/EsperaDePago";

// Lo último que el servidor dijo de un cobro. "no_existe" = el servidor no lo conoce.
export type CobroConocido = CobroVista | "no_existe";

const INTERVALO_SONDEO_MS = 2000;

// Propósito: preguntar al servidor por los cobros que quedaron pendientes
// mientras el vendedor atiende a otro cliente ("Seguir atendiendo").
// Solo pregunta y reporta: quién está pagado lo sigue decidiendo el servidor.
//
// `llaveIds` son los ids unidos con coma: un texto se compara por valor, así
// el sondeo no se reinicia en cada pintado como pasaría con un arreglo nuevo.
export function useVigilanteDeCobros(
  llaveIds: string,
  alSaber: (cobroId: string, cobro: CobroConocido) => void,
): void {
  useEffect(() => {
    if (llaveIds === "") return;
    const ids = llaveIds.split(",");
    let vigente = true;

    const sondear = () => {
      for (const id of ids) {
        fetch(`/api/cobros/${id}`, { cache: "no-store" })
          .then(async (respuesta) => {
            if (!vigente) return;
            if (respuesta.status === 404) return alSaber(id, "no_existe");
            if (!respuesta.ok) return;
            const datos = (await respuesta.json()) as CobroVista;
            if (vigente) alSaber(id, datos);
          })
          .catch(() => {
            // Sin señal un momento: se reintenta en el siguiente ciclo.
          });
      }
    };

    const primero = setTimeout(sondear, 0);
    const intervalo = setInterval(sondear, INTERVALO_SONDEO_MS);
    return () => {
      vigente = false;
      clearTimeout(primero);
      clearInterval(intervalo);
    };
  }, [llaveIds, alSaber]);
}
