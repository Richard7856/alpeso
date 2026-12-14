"use client";

// Chat con un agente, por voz o por escrito. Lo usan el asistente del
// vendedor y el agente del cliente en el link público. El chat no sabe qué
// hace el agente: quien lo usa decide qué mandar al servidor y qué pintar
// debajo de cada respuesta (propuestas por confirmar, carrito, etc.).

import { useEffect, useRef, useState, type ReactNode } from "react";
import { callar, hablar, useEscucha } from "@/lib/voz";

export interface Mensaje {
  rol: "persona" | "agente";
  texto: string;
}

interface Props {
  saludo: string;
  sugerencias: string[];
  // Recibe el historial completo (terminando en la persona) y devuelve la respuesta del agente.
  enviar: (historial: Mensaje[]) => Promise<string>;
  // Lo que va debajo de la respuesta número `indice` del historial.
  despues?: (indice: number) => ReactNode;
  claseFuerte: string;
  placeholder?: string;
}

export default function ChatAgente({ saludo, sugerencias, enviar, despues, claseFuerte, placeholder }: Props) {
  const [mensajes, setMensajes] = useState<Mensaje[]>([{ rol: "agente", texto: saludo }]);
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [voz, setVoz] = useState(false);
  const fin = useRef<HTMLDivElement>(null);

  // Propósito: mandar un mensaje y agregar la respuesta del agente.
  // porVoz: quien habla espera oír la respuesta, así que se lee en voz alta
  // aunque no haya activado "leer respuestas" (es una conversación, no un chat).
  async function mandar(contenido: string, porVoz = false) {
    const limpio = contenido.trim();
    if (!limpio || pensando) return;
    const historial: Mensaje[] = [...mensajes, { rol: "persona", texto: limpio }];
    setMensajes(historial);
    setTexto("");
    setError(null);
    setPensando(true);
    try {
      const respuesta = await enviar(historial);
      setMensajes([...historial, { rol: "agente", texto: respuesta }]);
      if (voz || porVoz) hablar(respuesta);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No hubo respuesta. Intenta otra vez.");
    } finally {
      setPensando(false);
    }
  }

  const { escuchando, parcial, aviso, escuchar, parar } = useEscucha((oido) => void mandar(oido, true));

  // Siempre a la vista lo último que se dijo.
  useEffect(() => {
    fin.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [mensajes, pensando, parcial]);

  useEffect(() => () => callar(), []);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3">
        {mensajes.map((m, i) => (
          <div key={i} className={m.rol === "persona" ? "flex justify-end" : "flex flex-col items-start gap-2"}>
            <p
              className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-lg leading-snug ${
                m.rol === "persona" ? `${claseFuerte} text-white` : "bg-gray-100 text-gray-900"
              }`}
            >
              {m.texto}
            </p>
            {m.rol === "agente" && despues?.(i)}
          </div>
        ))}
        {escuchando && parcial && (
          <p className="ml-auto max-w-[85%] rounded-2xl border-2 border-dashed border-gray-300 px-4 py-3 text-lg text-gray-500">
            {parcial}…
          </p>
        )}
        {pensando && <p className="w-fit rounded-2xl bg-gray-100 px-4 py-3 text-lg text-gray-500">Pensando…</p>}
        <div ref={fin} />
      </div>

      {mensajes.length === 1 && (
        <div className="flex flex-wrap gap-2">
          {sugerencias.map((s) => (
            <button key={s} onClick={() => void mandar(s)} className="rounded-full border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700">
              {s}
            </button>
          ))}
        </div>
      )}

      {(error || aviso) && <p className="rounded-xl bg-red-50 px-4 py-3 font-semibold text-red-700">{error ?? aviso}</p>}

      <div className="sticky bottom-0 flex flex-col gap-2 bg-white pb-3 pt-2">
        <button
          onClick={() => {
            if (escuchando) return parar();
            callar();
            escuchar();
          }}
          disabled={pensando}
          className={`flex h-16 items-center justify-center gap-3 rounded-2xl text-xl font-black text-white disabled:opacity-50 ${
            escuchando ? "animate-pulse bg-red-600" : claseFuerte
          }`}
        >
          {escuchando ? "Te escucho… toca para terminar" : "🎤 Hablar"}
        </button>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void mandar(texto);
          }}
          className="flex gap-2"
        >
          <input
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder={placeholder ?? "O escribe aquí"}
            aria-label="Mensaje"
            maxLength={1500}
            className="min-w-0 flex-1 rounded-xl border-2 border-gray-200 px-4 py-3 text-lg"
          />
          <button type="submit" disabled={pensando || !texto.trim()} className="rounded-xl bg-gray-900 px-4 font-bold text-white disabled:opacity-40">
            Enviar
          </button>
        </form>
        <label className="flex items-center gap-2 text-sm text-gray-600">
          <input type="checkbox" checked={voz} onChange={(e) => (e.target.checked ? setVoz(true) : (setVoz(false), callar()))} />
          Leer las respuestas en voz alta
        </label>
      </div>
    </div>
  );
}
