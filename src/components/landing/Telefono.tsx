"use client";

import { useEffect, useState } from "react";

// Pantallas de la historia, dibujadas con código y no con capturas: así no se
// desactualizan cuando cambia la app y pesan casi nada en un celular con datos.

export const TOTAL_ESCENAS = 6;

const PRODUCTOS = [
  ["🍅", "Jitomate", "$28"],
  ["🧅", "Cebolla", "$25"],
  ["🍋", "Limón", "$40"],
  ["🥑", "Aguacate", "$65"],
  ["🥔", "Papa", "$22"],
  ["🌶️", "Chile", "$45"],
  ["🍌", "Plátano", "$18"],
  ["🍊", "Naranja", "$16"],
  ["🥕", "Zanahoria", "$20"],
] as const;

const CUENTAS = [
  { nombre: "Cliente 1", renglones: [["Jitomate", "2.000", "$56.00"], ["Cebolla", "1.500", "$37.50"], ["Limón", "0.500", "$20.00"]], total: "$113.50" },
  { nombre: "Cliente 2", renglones: [["Aguacate", "1.000", "$65.00"], ["Papa", "2.000", "$44.00"]], total: "$109.00" },
  { nombre: "Cliente 3", renglones: [["Naranja", "3.000", "$48.00"], ["Plátano", "1.000", "$18.00"], ["Chile", "0.250", "$11.25"]], total: "$77.25" },
];

// QR de adorno: patrón fijo (no aleatorio en cada render) para que el HTML del
// servidor y el del navegador coincidan. No es escaneable a propósito.
const QR = (() => {
  const n = 21;
  let semilla = 7;
  const celdas: boolean[] = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      semilla = (semilla * 1103515245 + 12345) % 2147483648;
      const enEsquina = (cx: number, cy: number) => x >= cx && x < cx + 7 && y >= cy && y < cy + 7;
      const esquina = enEsquina(0, 0) || enEsquina(14, 0) || enEsquina(0, 14);
      if (esquina) {
        const lx = x >= 14 ? x - 14 : x;
        const ly = y >= 14 ? y - 14 : y;
        const borde = lx === 0 || lx === 6 || ly === 0 || ly === 6;
        const centro = lx >= 2 && lx <= 4 && ly >= 2 && ly <= 4;
        celdas.push(borde || centro);
      } else {
        celdas.push(semilla % 100 < 48);
      }
    }
  }
  return celdas;
})();

/** Propósito: anima un número de 0 al objetivo cuando la escena se activa, como la lectura de una báscula que se asienta. */
function useLectura(activo: boolean, objetivo: number, ms = 1100) {
  const [valor, setValor] = useState(0);
  useEffect(() => {
    if (!activo) return;
    let cuadro = 0;
    const inicio = performance.now();
    const paso = (ahora: number) => {
      const t = Math.min(1, (ahora - inicio) / ms);
      // Sube rápido y se asienta despacio, como el plato de una báscula real.
      setValor(Math.round(objetivo * (1 - Math.pow(1 - t, 3))));
      if (t < 1) cuadro = requestAnimationFrame(paso);
    };
    cuadro = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(cuadro);
  }, [activo, objetivo, ms]);
  return valor;
}

/** Propósito: pantalla 1, tocar producto y ver los kilos entrar solos. */
function PantallaProductos({ activo }: { activo: boolean }) {
  const gramos = useLectura(activo, 2000);
  return (
    <div className="flex h-full flex-col bg-white">
      <div className="px-4 pt-4 text-[11px] font-bold uppercase tracking-widest text-gray-400">Cliente 1</div>
      <div className="grid grid-cols-3 gap-2 p-3">
        {PRODUCTOS.map(([icono, nombre, precio], i) => (
          <div
            key={nombre}
            className={`rounded-xl p-2 text-center transition-all duration-500 ${
              i === 0 && activo ? "bg-emerald-600 text-white scale-105 shadow-lg shadow-emerald-600/40" : "bg-gray-100 text-gray-800"
            }`}
          >
            <div className="text-xl leading-none">{icono}</div>
            <div className="mt-1 text-[10px] font-bold leading-tight">{nombre}</div>
            <div className={`text-[9px] ${i === 0 && activo ? "text-emerald-100" : "text-gray-500"}`}>{precio}/kg</div>
          </div>
        ))}
      </div>
      <div className="mx-3 mt-auto mb-3 rounded-2xl bg-gray-900 p-4 text-white">
        <div className="text-[10px] uppercase tracking-widest text-emerald-300">En la báscula</div>
        <div className="font-mono text-4xl font-black tabular-nums">
          {(gramos / 1000).toFixed(3)}
          <span className="ml-1 text-base text-gray-400">kg</span>
        </div>
        <div className="mt-1 flex justify-between text-xs text-gray-400">
          <span>Jitomate · $28/kg</span>
          <span className="font-bold text-white tabular-nums">${((gramos * 28) / 1000).toFixed(2)}</span>
        </div>
      </div>
    </div>
  );
}

/** Propósito: pantalla 2, varias cuentas abiertas que se alternan solas para mostrar que ninguna se pierde. */
function PantallaCuentas({ activo }: { activo: boolean }) {
  const [actual, setActual] = useState(0);
  useEffect(() => {
    if (!activo) return;
    const reloj = setInterval(() => setActual((a) => (a + 1) % CUENTAS.length), 1300);
    return () => clearInterval(reloj);
  }, [activo]);
  const cuenta = CUENTAS[actual];
  return (
    <div className="flex h-full flex-col bg-white">
      <div className="flex gap-1 whitespace-nowrap border-b border-gray-100 p-3 text-[11px] font-bold">
        {CUENTAS.map((c, i) => (
          <span
            key={c.nombre}
            className={`rounded-lg px-2 py-1.5 transition-colors duration-300 ${i === actual ? "bg-emerald-600 text-white" : "bg-gray-100 text-gray-600"}`}
          >
            {c.nombre}
            <span className="block text-[9px] font-medium opacity-80">{c.total}</span>
          </span>
        ))}
      </div>
      <ul key={actual} className="flex-1 divide-y divide-gray-100 px-4 text-sm">
        {cuenta.renglones.map(([nombre, kg, monto], i) => (
          <li key={nombre} className="aparecer flex items-center justify-between py-3" style={{ animationDelay: `${i * 90}ms` }}>
            <span>
              <span className="block font-bold text-gray-900">{nombre}</span>
              <span className="text-xs text-gray-500">{kg} kg</span>
            </span>
            <span className="font-bold tabular-nums">{monto}</span>
          </li>
        ))}
      </ul>
      <div className="border-t border-gray-100 p-4">
        <div className="flex items-end justify-between">
          <span className="text-xs text-gray-500">Total</span>
          <span className="text-3xl font-black tabular-nums">{cuenta.total}</span>
        </div>
      </div>
    </div>
  );
}

/** Propósito: pantalla 3, el pilón como dos barras: lo que se cobra y lo que de verdad se entrega. */
function PantallaPilon({ activo }: { activo: boolean }) {
  return (
    <div className="flex h-full flex-col bg-white p-5">
      <div className="text-lg font-black">🍅 Jitomate</div>
      <div className="mt-6 space-y-5 text-xs">
        <div>
          <div className="mb-1 flex justify-between font-bold text-gray-600">
            <span>Se cobra</span>
            <span>1.000 kg · $28.00</span>
          </div>
          <div className="h-5 rounded-full bg-gray-100">
            <div className="h-5 rounded-full bg-emerald-600 transition-[width] duration-1000" style={{ width: activo ? "83%" : "0%" }} />
          </div>
        </div>
        <div>
          <div className="mb-1 flex justify-between font-bold text-gray-600">
            <span>Se entrega</span>
            <span>1.200 kg</span>
          </div>
          <div className="flex h-5 rounded-full bg-gray-100 overflow-hidden">
            <div className="h-5 bg-emerald-600 transition-[width] duration-1000" style={{ width: activo ? "83%" : "0%" }} />
            <div
              className="h-5 bg-amber-400 transition-[width] duration-700 delay-700"
              style={{
                width: activo ? "17%" : "0%",
                backgroundImage: "repeating-linear-gradient(45deg, transparent 0 4px, rgba(255,255,255,.45) 4px 8px)",
              }}
            />
          </div>
        </div>
      </div>
      <div
        className={`mt-8 rounded-2xl bg-amber-100 p-4 text-amber-900 transition-all duration-500 delay-1000 ${activo ? "opacity-100 translate-y-0" : "opacity-0 translate-y-3"}`}
      >
        <div className="text-[10px] font-bold uppercase tracking-widest">Pilón</div>
        <div className="text-3xl font-black">0.200 kg</div>
        <div className="text-xs">Regalado, pero anotado: vale $5.60</div>
      </div>
      <p className="mt-auto text-[11px] text-gray-400">El monto sale de lo cobrado.</p>
    </div>
  );
}

/** Propósito: pantalla 4, el QR de CoDi con su tiempo de vida (Pey lo vence a los 6 minutos). */
function PantallaQR({ activo }: { activo: boolean }) {
  return (
    <div className="flex h-full flex-col items-center bg-white p-5 text-center">
      <div className="text-xs font-bold uppercase tracking-widest text-gray-400">Cliente 1 · Cobrar con CoDi</div>
      <div className="mt-1 text-4xl font-black tabular-nums">$113.50</div>
      <div className={`mt-5 rounded-2xl border-4 border-gray-900 p-2 transition-transform duration-700 ${activo ? "scale-100" : "scale-90"}`}>
        <div className="grid grid-cols-[repeat(21,minmax(0,1fr))] w-40 h-40">
          {QR.map((negro, i) => (
            <span key={i} className={negro ? "bg-gray-900" : ""} />
          ))}
        </div>
      </div>
      <p className="mt-4 text-xs text-gray-500">El cliente lo escanea con la app de su banco</p>
      <div className="mt-auto w-full">
        <div className="h-1.5 w-full rounded-full bg-gray-100 overflow-hidden">
          <div className={`h-full bg-emerald-600 ${activo ? "agotar" : ""}`} />
        </div>
        <div className="mt-2 flex items-center justify-center gap-2 text-xs font-bold text-gray-500">
          <span className="h-2 w-2 rounded-full bg-emerald-500 latido" />
          Esperando pago…
        </div>
      </div>
    </div>
  );
}

/** Propósito: pantalla 5, el aviso silencioso: verde completo, monto grande y ondas que representan la vibración. */
function PantallaPagado({ activo }: { activo: boolean }) {
  return (
    <div className="relative flex h-full flex-col items-center justify-center overflow-hidden bg-emerald-500 text-center text-white">
      {activo &&
        [0, 1, 2].map((i) => (
          <span key={i} className="onda absolute h-40 w-40 rounded-full border-4 border-white/60" style={{ animationDelay: `${i * 320}ms` }} />
        ))}
      <div className="relative text-6xl">✓</div>
      <div className="relative mt-2 text-xl font-black uppercase tracking-widest">Pagado</div>
      <div className="relative mt-1 text-5xl font-black tabular-nums">$113.50</div>
      <div className="relative mt-2 text-sm text-emerald-50">Cliente 1</div>
      <div className="relative mt-10 rounded-full bg-white/20 px-3 py-1 text-[11px] font-bold">📳 Sin sonido</div>
    </div>
  );
}

/** Propósito: pantalla 6, el cierre del día con el pilón regalado en kilos y en pesos. */
function PantallaVentas({ activo }: { activo: boolean }) {
  const centavos = useLectura(activo, 9520, 1400);
  return (
    <div className="flex h-full flex-col bg-gray-50 p-5">
      <div className="text-xs font-bold uppercase tracking-widest text-gray-400">Ventas de hoy</div>
      <div className="mt-4 rounded-2xl bg-white p-4 shadow-sm">
        <div className="text-xs text-gray-500">Cobrado con CoDi</div>
        <div className="text-3xl font-black">$2,184.00</div>
      </div>
      <div className="mt-3 rounded-2xl bg-amber-400 p-4 text-amber-950 shadow-lg shadow-amber-400/40">
        <div className="text-xs font-bold uppercase tracking-widest">Pilón regalado</div>
        <div className="text-4xl font-black tabular-nums">${(centavos / 100).toFixed(2)}</div>
        <div className="text-sm font-bold">3.400 kg</div>
      </div>
      <p className="mt-auto text-[11px] text-gray-400">Cifras de ejemplo.</p>
    </div>
  );
}

const PANTALLAS = [PantallaProductos, PantallaCuentas, PantallaPilon, PantallaQR, PantallaPagado, PantallaVentas];

/** Propósito: el celular que cuenta la historia; cambia de pantalla con un fundido según la escena. */
export default function Telefono({ escena }: { escena: number }) {
  return (
    <div
      key={escena === 4 ? "vibrando" : "quieto"}
      className={`relative h-[540px] w-[264px] shrink-0 rounded-[2.75rem] border-[10px] border-gray-950 bg-gray-950 shadow-2xl shadow-emerald-950/50 ${
        escena === 4 ? "vibrar" : ""
      }`}
    >
      <div className="absolute left-1/2 top-2 z-20 h-5 w-20 -translate-x-1/2 rounded-full bg-gray-950" />
      <div className="relative h-full w-full overflow-hidden rounded-[2rem] bg-white">
        {PANTALLAS.map((Pantalla, i) => (
          <div
            key={i}
            aria-hidden={i !== escena}
            className={`absolute inset-0 pt-7 transition-all duration-500 ${
              i === escena ? "opacity-100 scale-100" : "pointer-events-none opacity-0 scale-[0.97]"
            } ${i === 4 ? "bg-emerald-500" : "bg-white"}`}
          >
            <Pantalla activo={i === escena} />
          </div>
        ))}
      </div>
    </div>
  );
}
