// Voz del navegador: escuchar (reconocimiento de voz de Chrome) y hablar
// (síntesis de voz). Sin servicios externos: en Chrome de Android funciona con
// el reconocedor de Google que trae el teléfono. iOS/Safari puede no tenerlo;
// por eso todo lo que se dice también se puede escribir.
"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// Lo mínimo del reconocedor de voz del navegador. TypeScript no trae estos
// tipos y Chrome lo publica con el prefijo "webkit".
export interface Reconocedor {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((evento: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void) | null;
  onerror: ((evento: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

// Propósito: obtener el reconocedor de voz si este navegador lo tiene.
export function crearReconocedor(): Reconocedor | null {
  const w = window as unknown as Record<string, (new () => Reconocedor) | undefined>;
  const Clase = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return Clase ? new Clase() : null;
}

export const ERRORES_VOZ: Record<string, string> = {
  "not-allowed": "Falta el permiso del micrófono. Actívalo en el navegador o escribe.",
  "service-not-allowed": "Este navegador no deja usar el micrófono aquí. Escribe.",
  network: "Sin internet no se puede usar la voz. Escribe.",
  "audio-capture": "No se encontró un micrófono. Escribe.",
};

// Propósito: escuchar UNA frase (hasta la pausa) y entregarla completa.
// Por frases y no de corrido: en Chrome de Android el modo continuo repite palabras.
export function useEscucha(alOir: (texto: string) => void) {
  const [escuchando, setEscuchando] = useState(false);
  const [parcial, setParcial] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);
  const actual = useRef<Reconocedor | null>(null);
  // Copia de la última versión del callback: el reconocedor vive más que un pintado.
  const callback = useRef(alOir);
  useEffect(() => {
    callback.current = alOir;
  }, [alOir]);

  const escuchar = useCallback(() => {
    const nuevo = crearReconocedor();
    if (!nuevo) {
      setAviso("Este navegador no tiene reconocimiento de voz. Escribe tu mensaje.");
      return;
    }
    actual.current?.abort();
    actual.current = nuevo;
    let oido = "";
    nuevo.lang = "es-MX";
    nuevo.continuous = false;
    nuevo.interimResults = true;
    nuevo.onresult = (evento) => {
      oido = Array.from(evento.results, (r) => r[0].transcript).join(" ").trim();
      setParcial(oido);
    };
    nuevo.onerror = (evento) => {
      // "no-speech" y "aborted" no son fallas: nadie habló o se cerró a propósito.
      if (ERRORES_VOZ[evento.error]) setAviso(ERRORES_VOZ[evento.error]);
    };
    nuevo.onend = () => {
      if (actual.current !== nuevo) return;
      actual.current = null;
      setEscuchando(false);
      setParcial("");
      if (oido) callback.current(oido);
    };
    setAviso(null);
    setParcial("");
    setEscuchando(true);
    try {
      nuevo.start();
    } catch {
      setEscuchando(false);
      setAviso("No se pudo abrir el micrófono. Escribe tu mensaje.");
    }
  }, []);

  const parar = useCallback(() => actual.current?.stop(), []);

  // Al salir de la pantalla se suelta el micrófono.
  useEffect(() => () => actual.current?.abort(), []);

  return { escuchando, parcial, aviso, escuchar, parar };
}

// Propósito: leer en voz alta una respuesta (opcional: en el mercado puede no oírse).
export function hablar(texto: string): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const frase = new SpeechSynthesisUtterance(texto);
  frase.lang = "es-MX";
  window.speechSynthesis.speak(frase);
}

// Propósito: callar la voz al salir o al empezar a escuchar (si no, el micrófono se oye a sí mismo).
export function callar(): void {
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
}
