"use client";

// Pantalla completa verde / roja con el monto grande (M4). Es la única
// pantalla que dice "pagado" o "no se pagó", y la única que hace vibrar: así
// el aviso se ve y se siente igual sin importar desde dónde llegó el pago.

import { useEffect, type ReactNode } from "react";
import { vibrar, type TipoAviso } from "@/lib/aviso";
import { formatearCentavos } from "@/lib/dinero";

interface Props {
  tipo: TipoAviso;
  // La palabra va siempre: el color solo no le sirve a una persona daltónica.
  titulo: string;
  // De quién es la cuenta. Importa cuando el aviso interrumpe mientras se atiende a otro cliente.
  nombre?: string;
  montoCentavos?: number;
  detalle?: string;
  // Advertencias que el vendedor debe leer antes de cerrar (p. ej. pago doble).
  children?: ReactNode;
  textoBoton: string;
  alCerrar: () => void;
  // Para resultados que el propio vendedor provocó (cancelar): ya lo sabe, no hay que avisarle.
  sinVibrar?: boolean;
}

export default function AvisoDePago({
  tipo,
  titulo,
  nombre,
  montoCentavos,
  detalle,
  children,
  textoBoton,
  alCerrar,
  sinVibrar = false,
}: Props) {
  // Vibra una vez al aparecer. Quien lo usa le pone una `key` por cobro para
  // que cada aviso nuevo vuelva a montar esta pantalla y vuelva a vibrar.
  useEffect(() => {
    if (!sinVibrar) vibrar(tipo);
  }, [tipo, sinVibrar]);

  const pagado = tipo === "pagado";
  return (
    <main
      role="alertdialog"
      aria-label={titulo}
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center gap-5 p-6 text-center text-white ${
        pagado ? "bg-green-600" : "bg-red-600"
      }`}
    >
      {nombre && <p className="rounded-full bg-black/25 px-5 py-2 text-2xl font-bold">{nombre}</p>}
      <p className="text-4xl font-black">{titulo}</p>
      {montoCentavos !== undefined && (
        <p className="text-7xl font-black tabular-nums">{formatearCentavos(montoCentavos)}</p>
      )}
      {detalle && <p className="text-xl">{detalle}</p>}
      {children}
      <button
        onClick={alCerrar}
        className={`rounded-2xl bg-white px-8 py-5 text-2xl font-bold ${pagado ? "text-green-700" : "text-red-700"}`}
      >
        {textoBoton}
      </button>
    </main>
  );
}
