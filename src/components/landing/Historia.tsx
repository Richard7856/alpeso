"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Telefono, { TOTAL_ESCENAS } from "./Telefono";

// Landing en scrollytelling: el texto avanza con el scroll y el celular de al
// lado cambia de pantalla. Todo es código (sin video ni imágenes) para que
// cargue rápido en datos móviles y no haya archivos pesados que mantener.

const ESCENAS = [
  {
    etiqueta: "Cuenta rápida",
    titulo: "Un toque al producto. El peso entra solo.",
    texto: "Botones grandes con lo que más se vende. Con báscula Bluetooth el peso llega directo al renglón; sin báscula, un teclado grande.",
  },
  {
    etiqueta: "Varios clientes",
    titulo: "Tres clientes a la vez. Ninguna cuenta perdida.",
    texto: "Cada quien tiene su cuenta abierta con el total a la vista. Saltas de una a otra sin borrar nada.",
  },
  {
    etiqueta: "Pilón",
    titulo: "Se cobra un kilo. Se entrega más. Queda anotado.",
    texto: "Cada renglón guarda lo cobrado y lo entregado. El cobro sale de lo cobrado; la diferencia es tu pilón.",
  },
  {
    etiqueta: "CoDi",
    titulo: "El cliente paga desde la app de su banco.",
    texto: "AlPeso genera el QR de CoDi. Sin terminal y sin tarjeta. El servidor confirma el pago con el banco, no el celular.",
  },
  {
    etiqueta: "Aviso silencioso",
    titulo: "No suena. Vibra y se pone verde.",
    texto: "Tres golpes cortos si pagaron, uno largo si no. La pantalla completa en verde o rojo con el monto enorme. Puedes seguir atendiendo: te interrumpe cuando paguen.",
  },
  {
    etiqueta: "Cierre del día",
    titulo: "Al final sabes cuánto regalaste.",
    texto: "Lo vendido y el pilón del día, en kilos y en pesos. Lo que antes era a ojo ahora es un número.",
  },
  {
    etiqueta: "Asistente",
    titulo: "Pregúntale a tu tienda, en voz alta.",
    texto: "“¿Cuánto vendí? ¿Qué se está acabando?” Responde con tus datos reales. Si le dices “llegaron 20 kilos de aguacate”, te lo deja listo y tú confirmas: nada se guarda sin tu toque.",
  },
  {
    etiqueta: "Tienda en línea",
    titulo: "Tus clientes piden hablando.",
    texto: "Al crear tu tienda ya tienes un link. El cliente le habla a la página, sin WhatsApp ni app: un agente con IA arma su pedido con tu catálogo y tus precios y le contesta en voz alta. Paga con CoDi o al recoger.",
  },
  {
    etiqueta: "Pedidos",
    titulo: "El pedido te llega solo, ya pagado.",
    texto: "Aparece en tu celular con su número, lo que lleva y si ya pagó. Los que pagan al recoger pasan a la caja con un toque.",
  },
  {
    etiqueta: "Ticket por WhatsApp",
    titulo: "El ticket, al WhatsApp del cliente.",
    texto: "Con lo que pagó y el pilón que le regalaste, para que se note el detalle. Y si hay que devolver, la devolución queda anotada y se descuenta del corte de caja.",
  },
  {
    etiqueta: "Arranca hablando",
    titulo: "Tu tienda, armada con lo que dices.",
    texto: "Cuentas qué vendes y a cuánto; la IA arma el catálogo y tú lo corriges. Nadie captura producto por producto.",
  },
  {
    etiqueta: "CoDi con tu CLABE",
    titulo: "Cada cobro llega directo a tu cuenta.",
    texto: "AlPeso registra tu CLABE en Pey. CoDi es instantáneo y sin comisión por transacción. Banxico la activa en hasta 5 días hábiles; mientras, vendes en efectivo.",
  },
  {
    etiqueta: "Tu link",
    titulo: "Tu tienda en línea ya existe.",
    texto: "Mismo catálogo e inventario que el puesto, en un link para mandar por WhatsApp. Sin programar.",
  },
  {
    etiqueta: "Báscula",
    titulo: "Conecta tu báscula desde el navegador.",
    texto: "Báscula Bluetooth con Chrome en Android o computadora. El peso entra solo al renglón.",
  },
  {
    etiqueta: "CoDi push",
    titulo: "El cobro, directo al celular del cliente.",
    texto: "Sin escanear un QR: escribes su celular y le llega la notificación de su banco con el monto; paga con un toque. En el puesto y en los pedidos en línea.",
  },
  {
    etiqueta: "Próximamente · WhatsApp",
    titulo: "El agente también atiende tu WhatsApp.",
    texto: "El cliente manda una nota de voz, el agente arma el pedido y le cobra con CoDi.",
  },
  {
    etiqueta: "Próximamente · Foto",
    titulo: "Tu catálogo desde una foto.",
    texto: "Del pizarrón de precios del puesto o de la lista que ya mandas por WhatsApp.",
  },
];

const FRASE =
  "En un tianguis nadie espera en silencio. Tres clientes preguntan precios a la vez, la báscula no para, y el timbre de un pago no se oye.";

/** Propósito: avanza las escenas solas en la portada para que haya movimiento antes del primer scroll. */
function useCicloAutomatico(ms: number) {
  const [escena, setEscena] = useState(0);
  useEffect(() => {
    const reloj = setInterval(() => setEscena((e) => (e + 1) % TOTAL_ESCENAS), ms);
    return () => clearInterval(reloj);
  }, [ms]);
  return escena;
}

/** Propósito: devuelve qué tan avanzado va el scroll dentro de una sección (0 a 1), para animar con el dedo. */
function useAvance<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [avance, setAvance] = useState(0);
  useEffect(() => {
    let cuadro = 0;
    const medir = () => {
      cuadro = 0;
      const el = ref.current;
      if (!el) return;
      const caja = el.getBoundingClientRect();
      const recorrido = caja.height - window.innerHeight;
      setAvance(Math.min(1, Math.max(0, -caja.top / (recorrido || 1))));
    };
    // Un cálculo por cuadro como máximo: el evento scroll dispara muchas veces y en un celular barato se nota.
    const alMover = () => {
      if (!cuadro) cuadro = requestAnimationFrame(medir);
    };
    window.addEventListener("scroll", alMover, { passive: true });
    window.addEventListener("resize", alMover);
    alMover();
    return () => {
      window.removeEventListener("scroll", alMover);
      window.removeEventListener("resize", alMover);
      cancelAnimationFrame(cuadro);
    };
  }, []);
  return { ref, avance };
}

/** Propósito: detecta cuál texto de la historia está en la franja de lectura para cambiar la pantalla del celular. */
function useEscenaVisible(cantidad: number) {
  const refs = useRef<(HTMLElement | null)[]>([]);
  const [activa, setActiva] = useState(0);
  useEffect(() => {
    const observador = new IntersectionObserver(
      (entradas) => {
        for (const e of entradas) {
          if (e.isIntersecting) setActiva(Number((e.target as HTMLElement).dataset.escena));
        }
      },
      // Franja angosta abajo del teléfono fijo (que en celular ocupa el 56% de arriba):
      // la escena cambia cuando su texto entra a la zona donde se puede leer.
      { rootMargin: "-60% 0px -30% 0px" },
    );
    refs.current.slice(0, cantidad).forEach((el) => el && observador.observe(el));
    return () => observador.disconnect();
  }, [cantidad]);
  return { refs, activa };
}

/** Propósito: portada con el celular ya contando la historia, para enganchar en el primer segundo. */
function Portada() {
  const escena = useCicloAutomatico(2600);
  return (
    <section className="relative isolate overflow-hidden bg-gray-950 text-white">
      <div className="brillo absolute -top-40 left-1/2 -z-10 h-[40rem] w-[40rem] -translate-x-1/2 rounded-full bg-emerald-500/30 blur-3xl" />
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 pt-16 pb-24 lg:grid-cols-[1.2fr_1fr] lg:pt-24">
        <div>
          <p className="entrar flex flex-col">
            <span className="text-2xl font-black tracking-tight text-white">AlPeso</span>
            <span className="text-base font-semibold text-gray-400">Cobro por peso con CoDi, sin comisión</span>
          </p>
          <h1 className="mt-6 text-5xl font-black leading-[0.95] tracking-tight sm:text-7xl">
            <span className="entrar block" style={{ animationDelay: "100ms" }}>Pesa.</span>
            <span className="entrar block" style={{ animationDelay: "250ms" }}>Cobra.</span>
            <span
              className="entrar block bg-gradient-to-r from-emerald-300 via-emerald-400 to-amber-300 bg-clip-text text-transparent"
              style={{ animationDelay: "400ms" }}
            >
              Siente el pago.
            </span>
          </h1>
          <p className="entrar mt-6 max-w-xl text-lg text-gray-300 sm:text-xl" style={{ animationDelay: "600ms" }}>
            La cuenta rápida para tianguis y recauderías: varios clientes a la vez, el pilón bajo control y el cobro
            con CoDi. El aviso llega sin sonido. Y con IA: un asistente que te responde por voz y una tienda en línea
            donde tus clientes piden hablando.
          </p>
          <div className="entrar mt-10 flex flex-wrap gap-4" style={{ animationDelay: "800ms" }}>
            <Link
              href="/"
              className="rounded-2xl bg-emerald-500 px-8 py-4 text-lg font-black text-gray-950 shadow-lg shadow-emerald-500/30 transition active:scale-95 hover:bg-emerald-400"
            >
              Abrir la app
            </Link>
            <Link href="/demo" className="rounded-2xl border border-white/20 px-8 py-4 text-lg font-bold text-white transition hover:bg-white/10">
              ▶ Ver la demo (2 min)
            </Link>
          </div>
          <p className="entrar mt-4 text-sm text-gray-500" style={{ animationDelay: "900ms" }}>
            Es un link. Se abre en el navegador, no hay nada que instalar.
          </p>
        </div>
        <div className="flex justify-center">
          <div className="flotar scale-[0.85] sm:scale-100">
            <Telefono escena={escena} />
          </div>
        </div>
      </div>
    </section>
  );
}

/** Propósito: el problema contado palabra por palabra; cada palabra se enciende al avanzar el scroll. */
function Problema() {
  const { ref, avance } = useAvance<HTMLElement>();
  const palabras = FRASE.split(" ");
  const encendidas = Math.floor(avance * (palabras.length + 2));
  return (
    <section ref={ref} className="relative h-[220vh] bg-gray-950">
      <div className="sticky top-0 flex h-screen items-center">
        <p className="mx-auto max-w-4xl px-6 text-3xl font-black leading-tight tracking-tight sm:text-5xl">
          {palabras.map((p, i) => (
            <span
              key={i}
              className={`transition-colors duration-300 ${
                i < encendidas ? (p.startsWith("oye") || p === "pago" ? "text-amber-300" : "text-white") : "text-white/15"
              }`}
            >
              {p}{" "}
            </span>
          ))}
        </p>
      </div>
    </section>
  );
}

/** Propósito: la historia principal; texto a la izquierda y celular fijo que cambia según la escena leída. */
function Recorrido() {
  const { refs, activa } = useEscenaVisible(ESCENAS.length);
  return (
    <section id="historia" className="relative bg-gradient-to-b from-gray-950 via-gray-900 to-gray-950 text-white">
      <div className="mx-auto grid max-w-6xl gap-x-16 px-6 lg:grid-cols-2">
        {/* En celular el teléfono ocupa la parte de arriba con fondo sólido y el texto
            pasa por debajo de él: así nunca se enciman y no se pierde lo que muestra la animación. */}
        <div className="sticky top-0 z-20 -mx-6 flex h-[56vh] items-center justify-center bg-gray-950 px-6 shadow-[0_24px_24px_-8px_rgb(3,7,18)] lg:order-2 lg:mx-0 lg:h-screen lg:bg-transparent lg:px-0 lg:shadow-none">
          <div className="origin-center scale-[0.66] sm:scale-90 lg:scale-100">
            <Telefono escena={activa} />
          </div>
          <div className="absolute bottom-2 left-1/2 flex -translate-x-1/2 gap-1.5 lg:bottom-10">
            {ESCENAS.map((_, i) => (
              <span key={i} className={`h-1.5 rounded-full transition-all duration-300 ${i === activa ? "w-6 bg-emerald-400" : "w-1.5 bg-white/25"}`} />
            ))}
          </div>
        </div>
        <div className="relative z-0 pb-[30vh] lg:order-1 lg:pb-0">
          {ESCENAS.map((e, i) => (
            <article
              key={e.etiqueta}
              ref={(el) => {
                refs.current[i] = el;
              }}
              data-escena={i}
              className="flex min-h-[46vh] items-start pt-8 lg:min-h-screen lg:items-center lg:pt-0"
            >
              <div
                className={`transition-all duration-500 ${
                  i === activa ? "opacity-100 translate-y-0" : "opacity-40 translate-y-4"
                }`}
              >
                <p className={`text-sm font-black uppercase tracking-[0.2em] ${e.etiqueta.startsWith("Próximamente") ? "text-sky-300" : "text-emerald-400"}`}>
                  {String(i + 1).padStart(2, "0")} · {e.etiqueta}
                </p>
                <h2 className="mt-3 text-2xl font-black leading-tight tracking-tight sm:text-5xl">{e.titulo}</h2>
                <p className="mt-4 max-w-lg text-lg text-gray-300">{e.texto}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Propósito: dibuja los dos patrones de vibración reales de la app para que se "vean" sin sentirlos. */
function Patrones() {
  // Mismos milisegundos que src/lib/aviso.ts: si cambian allá, cambiar aquí.
  const filas = [
    { nombre: "Pagado", color: "bg-emerald-400", patron: [200, 120, 200, 120, 200] },
    { nombre: "No pagado", color: "bg-red-500", patron: [1000] },
  ];
  return (
    <section className="bg-gray-950 text-white">
      <div className="mx-auto max-w-6xl px-6 py-24">
        <p className="text-sm font-black uppercase tracking-[0.2em] text-emerald-400">Por qué sin sonido</p>
        <h2 className="mt-3 max-w-3xl text-4xl font-black leading-tight tracking-tight sm:text-6xl">
          El pago se siente en la mano y se ve desde lejos.
        </h2>
        <p className="mt-6 max-w-2xl text-lg text-gray-300">
          En el mercado el timbre no se oye, y un vendedor sordo nunca lo oyó. Cada resultado tiene su propio patrón
          de vibración, imposible de confundir.
        </p>
        <div className="mt-12 space-y-6">
          {filas.map((f) => (
            <div key={f.nombre} className="flex items-center gap-6">
              <span className="w-28 shrink-0 text-lg font-black">{f.nombre}</span>
              <div className="flex h-12 flex-1 items-center rounded-2xl bg-white/5 px-4">
                {f.patron.map((ms, i) => (
                  <span
                    key={i}
                    className={i % 2 === 0 ? `pulso h-8 rounded-lg ${f.color}` : "h-8"}
                    style={{ width: `${ms / 12}%`, animationDelay: `${i * 120}ms` }}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Propósito: cierre con lo que suma el producto y el acceso directo a la app real. */
function Cierre() {
  const puntos = [
    ["⚖️", "Báscula Bluetooth", "El peso entra solo. Chrome en Android o computadora."],
    ["🎙️", "Dictado", "“Dos kilos de jitomate, kilo y medio de cebolla”. Se confirma antes de cobrar."],
    ["📦", "Inventario", "Por kilo o por pieza. Baja solo al cobrar y avisa cuando algo se acaba."],
    ["🧾", "Corte de caja", "Fondo, efectivo contado y diferencia. CoDi y efectivo por separado."],
    ["↩️", "Devoluciones", "Se anotan, regresa la mercancía al inventario y se restan del corte."],
    ["🏪", "Crea tu tienda", "Cada puesto con su catálogo, su color y su CLABE para recibir CoDi."],
    ["🔒", "Pago confirmado por el servidor", "Firma del aviso verificada y sin cobros dobles."],
    ["📱", "Sin instalar", "Un link en el navegador del celular que ya tienes."],
  ];
  return (
    <section className="relative isolate overflow-hidden bg-gray-950 text-white">
      <div className="mx-auto max-w-6xl px-6 py-24">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {puntos.map(([icono, titulo, texto]) => (
            <div key={titulo} className="rounded-3xl border border-white/10 bg-white/5 p-6">
              <div className="text-3xl">{icono}</div>
              <h3 className="mt-3 text-lg font-black">{titulo}</h3>
              <p className="mt-1 text-sm text-gray-400">{texto}</p>
            </div>
          ))}
        </div>

        <div className="relative mt-24 text-center">
          <div className="brillo absolute left-1/2 top-1/2 -z-10 h-80 w-80 -translate-x-1/2 -translate-y-1/2 rounded-full bg-emerald-500/30 blur-3xl" />
          <h2 className="text-5xl font-black tracking-tight sm:text-7xl">Pruébalo ahora.</h2>
          <p className="mx-auto mt-4 max-w-xl text-lg text-gray-300">
            Mira la demo completa en 2 minutos o abre la app con la tienda de ejemplo.
          </p>
          <div className="mt-10 flex flex-wrap justify-center gap-4">
            <Link
              href="/demo"
              className="inline-block rounded-2xl bg-emerald-500 px-10 py-5 text-xl font-black text-gray-950 shadow-lg shadow-emerald-500/30 transition active:scale-95 hover:bg-emerald-400"
            >
              ▶ Ver la demo
            </Link>
            <Link href="/" className="inline-block rounded-2xl border border-white/20 px-10 py-5 text-xl font-black text-white transition hover:bg-white/10">
              Abrir AlPeso
            </Link>
          </div>
        </div>

        <div className="mt-24 border-t border-white/10 pt-8 text-sm text-gray-500">
          <p className="font-bold text-gray-400">Límites, dichos de frente</p>
          <ul className="mt-2 space-y-1">
            <li>La vibración y la báscula funcionan en Chrome para Android. En iPhone el aviso es solo visual.</li>
            <li>El dictado usa el reconocimiento de voz del navegador y siempre se confirma en pantalla.</li>
            <li>El asistente y el agente de la tienda usan IA (Claude). Los cambios al catálogo los confirma el vendedor y el total del pedido lo calcula el servidor, no la IA.</li>
            <li>Pey no tiene reembolsos: las devoluciones se entregan en efectivo y se restan del corte.</li>
            <li>CoDi push solo llega si el celular del cliente está registrado en CoDi con su banco; si no, se cobra con QR.</li>
            <li>Lo marcado “Próximamente” (agente en WhatsApp, catálogo desde foto) todavía no está construido.</li>
            <li>Las pantallas de esta página y la demo son ilustrativas; los precios y cifras son de ejemplo.</li>
          </ul>
          <p className="mt-6">AlPeso · Hackatón México 2026 · Cobro CoDi mediante la API de Pey.</p>
        </div>
      </div>
    </section>
  );
}

/** Propósito: arma la landing completa y declara las animaciones que comparten sus piezas. */
export default function Historia() {
  return (
    <main className="flex-1 bg-gray-950">
      <style>{`
        @keyframes entrar { from { opacity: 0; transform: translateY(24px); filter: blur(6px); } to { opacity: 1; transform: none; filter: none; } }
        .entrar { animation: entrar .8s cubic-bezier(.2,.8,.2,1) both; }
        @keyframes aparecer { from { opacity: 0; transform: translateX(-12px); } to { opacity: 1; transform: none; } }
        .aparecer { animation: aparecer .4s ease-out both; }
        @keyframes flotar { 0%,100% { transform: translateY(0) rotate(-2deg); } 50% { transform: translateY(-14px) rotate(1deg); } }
        .flotar { animation: flotar 6s ease-in-out infinite; }
        @keyframes brillo { 0%,100% { opacity: .6; } 50% { opacity: 1; } }
        .brillo { animation: brillo 5s ease-in-out infinite; }
        @keyframes latido { 0%,100% { opacity: 1; } 50% { opacity: .3; } }
        .latido { animation: latido 1.2s ease-in-out infinite; }
        @keyframes agotar { from { width: 100%; } to { width: 8%; } }
        .agotar { animation: agotar 2.4s linear both; }
        @keyframes onda { from { transform: scale(.6); opacity: .9; } to { transform: scale(2.6); opacity: 0; } }
        .onda { animation: onda 1.3s ease-out infinite; }
        /* Tres sacudidas como el patrón real de "pagado" (200-120-200-120-200 ms). */
        @keyframes vibrar {
          0%,6%,12%,18% { transform: translateX(0); } 3%,15% { transform: translateX(-5px) rotate(-1deg); } 9% { transform: translateX(5px) rotate(1deg); }
          24%,30%,36% { transform: translateX(0); } 27% { transform: translateX(5px) rotate(1deg); } 33% { transform: translateX(-5px) rotate(-1deg); }
          42%,48%,54% { transform: translateX(0); } 45% { transform: translateX(-5px) rotate(-1deg); } 51% { transform: translateX(5px) rotate(1deg); }
          100% { transform: translateX(0); }
        }
        .vibrar { animation: vibrar 1.6s ease-in-out .3s infinite; }
        @keyframes pulso { 0%,100% { opacity: .35; } 20%,60% { opacity: 1; } }
        .pulso { animation: pulso 2s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) {
          .entrar,.aparecer,.flotar,.brillo,.latido,.onda,.vibrar,.pulso,.agotar { animation: none !important; }
        }
      `}</style>
      <Portada />
      <Problema />
      <Recorrido />
      <Patrones />
      <Cierre />
    </main>
  );
}
