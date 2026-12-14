"use client";

// Dictado de la cuenta (M6): el vendedor dicta, la app propone renglones y
// nada entra a la cuenta hasta que él los revisa y toca "Agregar".
//
// El texto reconocido queda a la vista y se puede corregir con el teclado:
// en un mercado ruidoso el reconocedor se equivoca, y corregir una palabra
// es más rápido que volver a dictar todo.

import { useCallback, useEffect, useRef, useState } from "react";
import { importeCentavos } from "@/lib/cuenta";
import { interpretarDictado } from "@/lib/dictado";
import { formatearCentavos } from "@/lib/dinero";
import { formatearCantidad, sufijoUnidad, type ProductoVenta } from "@/lib/producto";

type Producto = ProductoVenta;

// Lo mínimo del reconocedor de voz del navegador. TypeScript no trae estos
// tipos y Chrome lo publica con el prefijo "webkit".
interface Reconocedor {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((evento: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((evento: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

// Propósito: obtener el reconocedor de voz si este navegador lo tiene.
function crearReconocedor(): Reconocedor | null {
  const w = window as unknown as Record<string, (new () => Reconocedor) | undefined>;
  const Clase = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return Clase ? new Clase() : null;
}

const ERRORES: Record<string, string> = {
  "not-allowed": "Falta el permiso del micrófono. Actívalo en el navegador o escribe la cuenta.",
  "service-not-allowed": "Este navegador no deja usar el micrófono aquí. Escribe la cuenta.",
  network: "Sin internet no se puede dictar. Escribe la cuenta.",
  "audio-capture": "No se encontró un micrófono. Escribe la cuenta.",
};

interface Props {
  productos: Producto[];
  alAgregar: (renglones: { producto: Producto; gramos: number }[]) => void;
  alCerrar: () => void;
}

export default function HojaDictado({ productos, alAgregar, alCerrar }: Props) {
  const [texto, setTexto] = useState("");
  const [escuchando, setEscuchando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  // Renglones que el vendedor descartó, por posición en la lista actual.
  const [descartados, setDescartados] = useState<Set<number>>(new Set());
  const reconocedor = useRef<Reconocedor | null>(null);
  // Copia del texto para leerla al empezar otra tanda sin depender del pintado.
  const textoActual = useRef("");

  // Propósito: cambiar el texto dictado; al cambiar, los descartes ya no corresponden a los mismos renglones.
  const ponerTexto = useCallback((nuevo: string) => {
    textoActual.current = nuevo;
    setTexto(nuevo);
    setDescartados(new Set());
  }, []);

  // Propósito: escuchar una tanda y sumarla a lo ya dictado.
  // Se escucha por tandas (hasta la primera pausa) y no de corrido: en Chrome
  // de Android el modo continuo repite palabras, y eso duplicaría renglones.
  const escuchar = useCallback(() => {
    const nuevo = crearReconocedor();
    if (!nuevo) {
      setAviso("Este navegador no tiene dictado. Escribe la cuenta aquí abajo.");
      return;
    }
    reconocedor.current?.abort();
    reconocedor.current = nuevo;
    const previo = textoActual.current;
    nuevo.lang = "es-MX";
    nuevo.continuous = false;
    nuevo.interimResults = true;
    nuevo.onresult = (evento) => {
      const oido = Array.from(evento.results, (r) => r[0].transcript).join(" ");
      ponerTexto([previo, oido].filter(Boolean).join(" "));
    };
    nuevo.onerror = (evento) => {
      // "no-speech" y "aborted" no son fallas: nadie habló o se cerró a propósito.
      if (ERRORES[evento.error]) setAviso(ERRORES[evento.error]);
    };
    nuevo.onend = () => {
      if (reconocedor.current === nuevo) setEscuchando(false);
    };
    setAviso(null);
    setEscuchando(true);
    try {
      nuevo.start();
    } catch {
      setEscuchando(false);
      setAviso("No se pudo abrir el micrófono. Escribe la cuenta.");
    }
  }, [ponerTexto]);

  // Al abrir la hoja se empieza a escuchar de una vez (un toque menos) y al
  // cerrarla se suelta el micrófono para que no siga encendido.
  useEffect(() => {
    const arranque = setTimeout(escuchar, 0);
    return () => {
      clearTimeout(arranque);
      const actual = reconocedor.current;
      reconocedor.current = null;
      actual?.abort();
    };
  }, [escuchar]);

  const renglones = interpretarDictado(texto, productos);
  const listos = renglones.flatMap((r, i) =>
    r.producto && r.gramos !== null && !descartados.has(i) ? [{ producto: r.producto, gramos: r.gramos }] : [],
  );
  const total = listos.reduce((suma, r) => suma + importeCentavos(r.gramos, r.producto.precio_kg_centavos), 0);

  return (
    <>
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-black">Dictar la cuenta</h2>
        <button onClick={alCerrar} className="rounded-lg px-3 py-2 font-bold text-gray-600">
          Cerrar
        </button>
      </div>

      <button
        onClick={() => (escuchando ? reconocedor.current?.stop() : escuchar())}
        className={`rounded-2xl py-4 text-xl font-black text-white ${escuchando ? "bg-red-600" : "bg-gray-900"}`}
      >
        {escuchando ? "Escuchando… toca para terminar" : texto ? "Seguir dictando" : "Dictar"}
      </button>
      {aviso && <p className="text-center font-semibold text-red-700">{aviso}</p>}

      <textarea
        value={texto}
        onChange={(e) => ponerTexto(e.target.value)}
        rows={2}
        placeholder="Ejemplo: dos kilos de jitomate, kilo y medio de cebolla, medio de limón"
        aria-label="Lo que se dictó"
        className="rounded-xl border-2 border-gray-300 p-3 text-lg"
      />

      <ul className="flex max-h-[38dvh] flex-col gap-2 overflow-y-auto">
        {renglones.map((r, i) => {
          const fuera = descartados.has(i);
          if (!r.producto || r.gramos === null) {
            // No se cobra a ciegas: lo que no se entendió se dice y se captura a mano.
            return (
              <li key={i} className="rounded-xl bg-red-50 p-3 text-red-800">
                <p className="font-bold">
                  {r.producto ? `${r.producto.nombre}: falta el peso` : `No está en tus productos: “${r.frase}”`}
                </p>
                <p className="text-sm">No se agrega. Captúralo con los botones.</p>
              </li>
            );
          }
          const { producto, gramos } = r;
          return (
            <li key={i}>
              <button
                onClick={() =>
                  setDescartados((actual) => {
                    const siguiente = new Set(actual);
                    if (!siguiente.delete(i)) siguiente.add(i);
                    return siguiente;
                  })
                }
                aria-pressed={!fuera}
                className={`flex w-full items-center justify-between gap-3 rounded-xl border-2 p-3 text-left ${
                  fuera ? "border-gray-200 text-gray-400 line-through" : "border-green-600 bg-green-50"
                }`}
              >
                <span className="flex flex-col">
                  <span className="text-lg font-bold">{producto.nombre}</span>
                  <span className="text-sm">
                    {formatearCantidad(gramos, producto.unidad)} × {formatearCentavos(producto.precio_kg_centavos)}
                    {sufijoUnidad(producto.unidad)}
                  </span>
                </span>
                <span className="text-xl font-black tabular-nums">
                  {formatearCentavos(importeCentavos(gramos, producto.precio_kg_centavos))}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {renglones.length > 0 && <p className="text-center text-sm text-gray-600">Toca un renglón para quitarlo o volver a ponerlo.</p>}

      <button
        onClick={() => alAgregar(listos)}
        disabled={listos.length === 0}
        className="rounded-2xl bg-green-600 py-4 text-xl font-bold text-white disabled:opacity-40"
      >
        {listos.length === 0
          ? "Agregar a la cuenta"
          : `Agregar ${listos.length} ${listos.length === 1 ? "renglón" : "renglones"} · ${formatearCentavos(total)}`}
      </button>
    </>
  );
}
