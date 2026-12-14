"use client";

// Demo guiada de AlPeso: la historia completa en ~90 s con datos de ejemplo.
// No llama a Pey, a la IA ni al servidor: así funciona igual frente al jurado
// sin red estable y sirve para grabar el video. Dice "Simulación" en todo
// momento para no confundirla con la app real.

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { vibrar } from "@/lib/aviso";
import Telefono from "./Telefono";

interface Paso {
  escena: number;
  quien: "Vendedor" | "Cliente";
  titulo: string;
  texto: string;
  ms: number;
}

// Índices de escena de Telefono.tsx. El orden cuenta un día en el puesto.
const PASOS: Paso[] = [
  { escena: 0, quien: "Vendedor", titulo: "Un toque y el peso entra solo", texto: "Botón grande del producto y la báscula Bluetooth pone los kilos en el renglón.", ms: 7500 },
  { escena: 1, quien: "Vendedor", titulo: "Tres clientes a la vez", texto: "Cada uno con su cuenta abierta y su total a la vista. Ninguna se pierde.", ms: 7500 },
  { escena: 2, quien: "Vendedor", titulo: "El pilón queda anotado", texto: "Se cobra 1 kg, se entrega 1.2 kg. El cobro sale de lo cobrado; la diferencia es el pilón.", ms: 7500 },
  { escena: 3, quien: "Vendedor", titulo: "Cobro con CoDi", texto: "AlPeso pide el QR a Pey. El cliente paga desde la app de su banco, sin terminal ni comisión.", ms: 7000 },
  { escena: 4, quien: "Vendedor", titulo: "Pagado: vibra y se pone verde", texto: "Sin sonido. El servidor confirma el pago con el banco y el celular vibra tres veces.", ms: 7000 },
  { escena: 9, quien: "Cliente", titulo: "Su ticket, por WhatsApp", texto: "Con lo que pagó y el pilón que le regalaron.", ms: 7000 },
  { escena: 7, quien: "Cliente", titulo: "Otro cliente pide hablando", texto: "Abre el link de la tienda, dice lo que quiere y un agente con IA arma el pedido con los precios del puesto.", ms: 9500 },
  { escena: 8, quien: "Vendedor", titulo: "El pedido llega solo, ya pagado", texto: "Con número para llamarlo en el puesto. Se prepara y se marca entregado.", ms: 7500 },
  { escena: 5, quien: "Vendedor", titulo: "Cierre del día", texto: "Lo vendido y el pilón regalado, en kilos y en pesos. Con corte de caja y devoluciones.", ms: 7000 },
  { escena: 6, quien: "Vendedor", titulo: "Pregúntale a tu tienda", texto: "El asistente responde por voz con datos reales y propone cambios que el vendedor confirma.", ms: 9000 },
];

const TOTAL_MS = PASOS.reduce((s, p) => s + p.ms, 0);
const ID_DEMO = "00000000-0000-4000-8000-000000000001";

/** Propósito: reproductor de la demo con avance automático, pausa y pasos manuales. */
export default function Demo() {
  const [iniciada, setIniciada] = useState(false);
  const [paso, setPaso] = useState(0);
  const [pausa, setPausa] = useState(false);
  const [terminada, setTerminada] = useState(false);

  // Propósito: ir a un paso; en "pagado" vibra de verdad si el navegador puede (Android).
  const irA = useCallback((n: number) => {
    if (n >= PASOS.length) return setTerminada(true);
    const destino = Math.max(0, n);
    setTerminada(false);
    setPaso(destino);
    if (PASOS[destino].escena === 4) vibrar("pagado");
  }, []);

  // Avance automático: cada paso dura lo suyo; la pausa lo detiene.
  useEffect(() => {
    if (!iniciada || pausa || terminada) return;
    const reloj = setTimeout(() => irA(paso + 1), PASOS[paso].ms);
    return () => clearTimeout(reloj);
  }, [iniciada, pausa, terminada, paso, irA]);

  // Flechas y espacio, para presentarla desde una computadora.
  useEffect(() => {
    if (!iniciada) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") irA(paso + 1);
      else if (e.key === "ArrowLeft") irA(paso - 1);
      else if (e.key === " ") {
        e.preventDefault();
        setPausa((p) => !p);
      }
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [iniciada, paso, irA]);

  const actual = PASOS[paso];

  return (
    <main className="flex min-h-dvh flex-col bg-gray-950 text-white">
      <style>{`
        @keyframes aparecer { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
        .aparecer { animation: aparecer .4s ease-out both; }
        @keyframes latido { 0%,100% { opacity: 1; } 50% { opacity: .3; } }
        .latido { animation: latido 1.2s ease-in-out infinite; }
        @keyframes agotar { from { width: 100%; } to { width: 8%; } }
        .agotar { animation: agotar 6s linear both; }
        @keyframes onda { from { transform: scale(.6); opacity: .9; } to { transform: scale(2.6); opacity: 0; } }
        .onda { animation: onda 1.3s ease-out infinite; }
        @keyframes vibrar {
          0%,6%,12%,18% { transform: translateX(0); } 3%,15% { transform: translateX(-5px) rotate(-1deg); } 9% { transform: translateX(5px) rotate(1deg); }
          24%,30%,36% { transform: translateX(0); } 27% { transform: translateX(5px) rotate(1deg); } 33% { transform: translateX(-5px) rotate(-1deg); }
          42%,48%,54% { transform: translateX(0); } 45% { transform: translateX(-5px) rotate(-1deg); } 51% { transform: translateX(5px) rotate(1deg); }
          100% { transform: translateX(0); }
        }
        .vibrar { animation: vibrar 1.6s ease-in-out .3s infinite; }
        @keyframes barra { from { width: 0%; } to { width: 100%; } }
        @media (prefers-reduced-motion: reduce) { .aparecer,.latido,.agotar,.onda,.vibrar { animation: none !important; } }
      `}</style>

      <header className="flex items-center justify-between px-4 pt-4">
        <Link href="/idea" className="font-black">AlPeso</Link>
        <span className="rounded-full bg-amber-400 px-3 py-1 text-xs font-black text-amber-950">SIMULACIÓN · datos de ejemplo</span>
      </header>

      {!iniciada ? (
        <section className="mx-auto flex max-w-xl flex-1 flex-col items-center justify-center px-6 text-center">
          <h1 className="text-4xl font-black leading-tight sm:text-6xl">Un día en el puesto, en 90 segundos.</h1>
          <p className="mt-4 text-lg text-gray-300">
            Cuenta rápida, pilón, cobro con CoDi, aviso sin sonido, pedidos por voz y el asistente. Todo con datos de
            ejemplo: aquí no se cobra nada.
          </p>
          <button
            onClick={() => {
              setIniciada(true);
              irA(0);
            }}
            className="mt-10 rounded-2xl bg-emerald-500 px-10 py-5 text-xl font-black text-gray-950 shadow-lg shadow-emerald-500/30 active:scale-95"
          >
            ▶ Empezar
          </button>
          <p className="mt-4 text-sm text-gray-500">En Android, el celular vibra cuando llega el pago. Duración: {Math.round(TOTAL_MS / 1000)} s.</p>
        </section>
      ) : terminada ? (
        <section className="mx-auto flex max-w-xl flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
          <h2 className="text-4xl font-black leading-tight">Eso fue una simulación.</h2>
          <p className="text-lg text-gray-300">La app real ya hace todo esto. Pruébala con la tienda de ejemplo:</p>
          <Link href="/" className="w-full rounded-2xl bg-emerald-500 py-4 text-lg font-black text-gray-950">Abrir la app (vendedor)</Link>
          <Link href={`/t/${ID_DEMO}`} className="w-full rounded-2xl border border-white/20 py-4 text-lg font-black">Pedir en la tienda en línea (cliente)</Link>
          <button onClick={() => irA(0)} className="font-bold text-gray-400 underline">Ver otra vez</button>
        </section>
      ) : (
        <section className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center gap-4 px-4 pb-4 lg:flex-row lg:justify-center lg:gap-16">
          <div className="flex h-[400px] items-center justify-center sm:h-[540px]">
            <div className="origin-center scale-[0.72] sm:scale-100">
              <Telefono escena={actual.escena} />
            </div>
          </div>
          <div className="w-full max-w-md">
            <p className="text-sm font-black uppercase tracking-[0.2em] text-emerald-400">
              {String(paso + 1).padStart(2, "0")}/{PASOS.length} · {actual.quien}
            </p>
            <h2 key={paso} className="aparecer mt-2 text-3xl font-black leading-tight sm:text-4xl">{actual.titulo}</h2>
            <p key={`t${paso}`} className="aparecer mt-3 text-lg text-gray-300">{actual.texto}</p>

            <div className="mt-6 flex gap-1">
              {PASOS.map((p, i) => (
                <button key={i} onClick={() => irA(i)} aria-label={`Paso ${i + 1}`} className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
                  <span
                    key={i === paso ? `${paso}-${pausa}` : i}
                    className="block h-full bg-emerald-400"
                    style={
                      i < paso
                        ? { width: "100%" }
                        : i === paso
                          ? { animation: `barra ${p.ms}ms linear both`, animationPlayState: pausa ? "paused" : "running" }
                          : { width: "0%" }
                    }
                  />
                </button>
              ))}
            </div>
            <div className="mt-4 flex gap-2">
              <button onClick={() => irA(paso - 1)} disabled={paso === 0} className="rounded-xl border border-white/20 px-5 py-3 font-black disabled:opacity-30">◀</button>
              <button onClick={() => setPausa((p) => !p)} className="flex-1 rounded-xl border border-white/20 py-3 font-black">
                {pausa ? "▶ Seguir" : "❚❚ Pausa"}
              </button>
              <button onClick={() => irA(paso + 1)} className="rounded-xl bg-emerald-500 px-5 py-3 font-black text-gray-950">▶</button>
            </div>
          </div>
        </section>
      )}
    </main>
  );
}
