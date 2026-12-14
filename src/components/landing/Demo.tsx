"use client";

// Demo guiada de AlPeso: para quién es, qué ya funciona y qué viene, en ~2 min.
// No llama a Pey, a la IA ni al servidor: así funciona igual frente al jurado
// sin red estable y sirve para grabar el video. Dice "Simulación" en todo
// momento para no confundirla con la app real.

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { vibrar } from "@/lib/aviso";
import Telefono from "./Telefono";

type Estado = "real" | "pronto";

interface Paso {
  capitulo: string;
  // null: lámina de texto (sin celular), para contar para quién es y qué cambia.
  escena: number | null;
  quien?: "Vendedor" | "Cliente";
  estado?: Estado;
  titulo: string;
  texto: string;
  puntos?: string[];
  ms: number;
}

// Índices de escena de Telefono.tsx. Cada paso dice si ya funciona en la app
// real o si es lo que viene: la demo muestra la meta, pero sin engañar.
const PASOS: Paso[] = [
  {
    capitulo: "Para quién",
    escena: null,
    titulo: "Para el puesto del tianguis y la recaudería.",
    texto: "Venden por kilo, atienden a varios clientes a la vez, cobran casi todo en efectivo y no tienen tienda en línea.",
    puntos: ["Sin terminal ni comisión por transacción", "Sin computadora: el celular que ya tienen", "Para mercados ruidosos y vendedores sordos"],
    ms: 8000,
  },
  {
    capitulo: "El problema",
    escena: null,
    titulo: "Las herramientas de hoy están pensadas para otra tienda.",
    texto: "Productos con código de barras y precio fijo, terminales que cobran por cada pago y tiendas en línea que se arman producto por producto. En el puesto se pesa, se regala pilón y no se oye el timbre de un pago.",
    ms: 9000,
  },
  { capitulo: "1 · Arranca hablando", escena: 10, quien: "Vendedor", estado: "real", titulo: "Cuenta tu puesto y la IA arma el catálogo", texto: "Habla o escribe qué vendes y a cuánto. La IA propone productos y precios; tú los corriges antes de guardar.", ms: 8000 },
  { capitulo: "1 · Arranca hablando", escena: 16, quien: "Vendedor", estado: "pronto", titulo: "O con una foto de tu lista de precios", texto: "Del pizarrón del puesto o de la lista que ya mandas por WhatsApp, directo al catálogo.", ms: 7000 },
  { capitulo: "1 · Arranca hablando", escena: 11, quien: "Vendedor", estado: "real", titulo: "CoDi listo con tu CLABE", texto: "AlPeso la registra en Pey. Cada cobro llega directo a tu cuenta, al instante y sin comisión por transacción.", ms: 7500 },
  { capitulo: "1 · Arranca hablando", escena: 12, quien: "Vendedor", estado: "real", titulo: "Tu tienda en línea ya existe", texto: "Un link con tu catálogo e inventario para compartir por WhatsApp. Sin programar nada.", ms: 7000 },
  { capitulo: "1 · Arranca hablando", escena: 13, quien: "Vendedor", estado: "real", titulo: "Conecta tu báscula Bluetooth", texto: "Desde el navegador, sin instalar nada. El peso entra solo al renglón.", ms: 6500 },
  { capitulo: "2 · Vende en el puesto", escena: 1, quien: "Vendedor", estado: "real", titulo: "Tres clientes a la vez", texto: "Un toque al producto, el peso de la báscula y cada cliente con su cuenta y su total. Ninguna se pierde.", ms: 6500 },
  { capitulo: "2 · Vende en el puesto", escena: 2, quien: "Vendedor", estado: "real", titulo: "El pilón queda anotado", texto: "Se cobra 1 kg y se entrega 1.2 kg. Se cobra lo cobrado y al final del día sabes cuánto regalaste.", ms: 6500 },
  { capitulo: "2 · Vende en el puesto", escena: 3, quien: "Vendedor", estado: "real", titulo: "QR CoDi, generado con la API de Pey", texto: "El cliente lo escanea con la app de su banco. El servidor confirma el pago con Pey (firma verificada, sin cobros dobles).", ms: 7000 },
  { capitulo: "2 · Vende en el puesto", escena: 4, quien: "Vendedor", estado: "real", titulo: "Pagado: vibra y se pone verde", texto: "Sin sonido. Tres vibraciones y la pantalla completa en verde con el monto.", ms: 6500 },
  { capitulo: "2 · Vende en el puesto", escena: 9, quien: "Cliente", estado: "real", titulo: "Ticket por WhatsApp", texto: "Con lo que pagó y el pilón como regalo.", ms: 6000 },
  { capitulo: "3 · Vende en línea", escena: 7, quien: "Cliente", estado: "real", titulo: "El cliente le habla a la página", texto: "Sin WhatsApp ni app: en el link de la tienda, un agente con IA arma el pedido con los precios del puesto y contesta en voz alta. El total lo calcula el servidor.", ms: 8000 },
  { capitulo: "3 · Vende en línea", escena: 15, quien: "Cliente", estado: "pronto", titulo: "O por WhatsApp, con una nota de voz", texto: "El mismo agente atiende en el WhatsApp del puesto.", ms: 7000 },
  { capitulo: "3 · Vende en línea", escena: 14, quien: "Cliente", estado: "real", titulo: "CoDi directo a su celular", texto: "Sin escanear: escribe su celular y el cobro le llega como notificación de su banco (CoDi push vía la API de Pey). Paga con un toque.", ms: 7500 },
  { capitulo: "3 · Vende en línea", escena: 8, quien: "Vendedor", estado: "real", titulo: "El pedido llega solo, ya pagado", texto: "Con número para llamarlo en el puesto. Los que pagan al recoger pasan a la caja con un toque.", ms: 6500 },
  { capitulo: "4 · Control del día", escena: 5, quien: "Vendedor", estado: "real", titulo: "Ventas, pilón y corte de caja", texto: "CoDi y efectivo por separado, devoluciones descontadas y el pilón regalado en pesos.", ms: 6500 },
  { capitulo: "4 · Control del día", escena: 6, quien: "Vendedor", estado: "real", titulo: "Pregúntale a tu tienda", texto: "El asistente responde por voz con datos reales y propone cambios que tú confirmas.", ms: 8000 },
  {
    capitulo: "Lo nuevo",
    escena: null,
    titulo: "Lo que AlPeso junta en una sola app.",
    texto: "",
    puntos: [
      "Cobro por peso con pilón anotado: cuánto regalas, en pesos",
      "Aviso de pago sin sonido: accesible para vendedores sordos",
      "Catálogo, tienda en línea y CoDi listos hablando, sin capturar",
      "CoDi por QR o push al celular, en el puesto y en línea, directo a la CLABE de cada vendedor",
    ],
    ms: 9000,
  },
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
          <h1 className="text-4xl font-black leading-tight sm:text-6xl">AlPeso en 2 minutos.</h1>
          <p className="mt-4 text-lg text-gray-300">
            Para quién es, cómo arranca un puesto hablando, cómo cobra con CoDi en el puesto y en línea, y lo que
            viene. Con datos de ejemplo: aquí no se cobra nada.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2 text-sm font-black">
            <span className="rounded-full bg-emerald-400 px-3 py-1 text-emerald-950">Ya funciona</span>
            <span className="rounded-full bg-sky-300 px-3 py-1 text-sky-950">Próximamente</span>
          </div>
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
          <p className="text-lg text-gray-300">
            Lo marcado <b className="text-emerald-300">Ya funciona</b> lo puedes probar ahora con la tienda de ejemplo:
          </p>
          <Link href="/" className="w-full rounded-2xl bg-emerald-500 py-4 text-lg font-black text-gray-950">Abrir la app (vendedor)</Link>
          <Link href={`/t/${ID_DEMO}`} className="w-full rounded-2xl border border-white/20 py-4 text-lg font-black">Pedir en la tienda en línea (cliente)</Link>
          <button onClick={() => irA(0)} className="font-bold text-gray-400 underline">Ver otra vez</button>
        </section>
      ) : (
        <section className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center gap-4 px-4 pb-4 lg:flex-row lg:justify-center lg:gap-16">
          <div className="flex h-[400px] w-full items-center justify-center sm:h-[540px] lg:w-auto">
            {actual.escena === null ? (
              <div key={paso} className="aparecer w-full max-w-sm rounded-3xl border border-white/10 bg-white/5 p-6">
                <p className="text-sm font-black uppercase tracking-[0.2em] text-emerald-400">{actual.capitulo}</p>
                {actual.puntos ? (
                  <ul className="mt-4 space-y-3">
                    {actual.puntos.map((punto) => (
                      <li key={punto} className="flex gap-3 text-lg font-bold leading-snug">
                        <span className="text-emerald-400">✓</span>
                        {punto}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs font-bold text-gray-300">
                    <span className="rounded-2xl bg-white/5 p-3"><span className="block text-3xl">⚖️</span>Se pesa</span>
                    <span className="rounded-2xl bg-white/5 p-3"><span className="block text-3xl">🎁</span>Pilón</span>
                    <span className="rounded-2xl bg-white/5 p-3"><span className="block text-3xl">🔇</span>No se oye</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="origin-center scale-[0.72] sm:scale-100">
                <Telefono escena={actual.escena} />
              </div>
            )}
          </div>
          <div className="w-full max-w-md">
            <p className="flex flex-wrap items-center gap-2 text-sm font-black uppercase tracking-[0.15em] text-emerald-400">
              <span>{actual.capitulo}</span>
              {actual.quien && <span className="text-gray-500">· {actual.quien}</span>}
              {actual.estado && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] normal-case tracking-normal ${
                    actual.estado === "real" ? "bg-emerald-400 text-emerald-950" : "bg-sky-300 text-sky-950"
                  }`}
                >
                  {actual.estado === "real" ? "Ya funciona" : "Próximamente"}
                </span>
              )}
            </p>
            <h2 key={paso} className="aparecer mt-2 text-3xl font-black leading-tight sm:text-4xl">{actual.titulo}</h2>
            {actual.texto && <p key={`t${paso}`} className="aparecer mt-3 text-lg text-gray-300">{actual.texto}</p>}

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
