"use client";

import { useEffect, useState } from "react";

// Pantallas de la historia, dibujadas con código y no con capturas: así no se
// desactualizan cuando cambia la app y pesan casi nada en un celular con datos.

export const TOTAL_ESCENAS = 17;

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

/** Propósito: avanza una pantalla por etapas (mensaje, respuesta, tarjeta…) mientras está activa; vuelve a 0 al salir. */
function useEtapa(activo: boolean, tiempos: number[]) {
  const [etapa, setEtapa] = useState(0);
  const clave = tiempos.join(",");
  useEffect(() => {
    // Todo con temporizadores (también el reinicio) para no cambiar estado dentro del efecto mismo.
    const relojes = [setTimeout(() => setEtapa(0), 0)];
    if (activo) clave.split(",").forEach((t, i) => relojes.push(setTimeout(() => setEtapa(i + 1), Number(t))));
    return () => relojes.forEach(clearTimeout);
  }, [activo, clave]);
  return etapa;
}

/** Propósito: burbuja de chat que aparece con la misma animación en todas las pantallas. */
function Burbuja({ de, children, visible }: { de: "yo" | "otro"; children: React.ReactNode; visible: boolean }) {
  if (!visible) return null;
  return (
    <div
      className={`aparecer max-w-[85%] rounded-2xl px-3 py-2 text-[11px] leading-snug ${
        de === "yo" ? "self-end bg-emerald-600 text-white" : "self-start bg-gray-100 text-gray-900"
      }`}
    >
      {children}
    </div>
  );
}

/** Propósito: puntos de "escribiendo" mientras el agente piensa. */
function Pensando({ visible }: { visible: boolean }) {
  if (!visible) return null;
  return (
    <div className="flex gap-1 self-start rounded-2xl bg-gray-100 px-3 py-3">
      {[0, 1, 2].map((i) => (
        <span key={i} className="latido h-1.5 w-1.5 rounded-full bg-gray-400" style={{ animationDelay: `${i * 200}ms` }} />
      ))}
    </div>
  );
}

/** Propósito: pantalla 7, el vendedor le pregunta al asistente por voz y le llegan datos reales y una propuesta. */
function PantallaAsistente({ activo }: { activo: boolean }) {
  const etapa = useEtapa(activo, [500, 1400, 2700, 4300]);
  return (
    <div className="flex h-full flex-col bg-white">
      <div className="bg-emerald-600 px-4 py-3 text-white">
        <div className="text-[10px] font-bold opacity-80">Frutas Lupita</div>
        <div className="text-base font-black">✨ Pregúntale a AlPeso</div>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-3">
        <Burbuja de="yo" visible={etapa >= 1}>🎤 ¿Cuánto vendí hoy y cuánto pilón regalé?</Burbuja>
        <Pensando visible={etapa === 2} />
        <Burbuja de="otro" visible={etapa >= 3}>
          Llevas $2,184.00 en 38 ventas. Regalaste 3.4 kg de pilón: $95.20. Ojo: al aguacate le quedan 6 kg.
        </Burbuja>
        {etapa >= 4 && (
          <div className="aparecer self-start rounded-2xl border-2 border-gray-900 p-3 text-[11px]">
            <div className="font-black">Llegaron 20 kg de Aguacate</div>
            <div className="mt-2 flex gap-2">
              <span className="rounded-lg bg-emerald-600 px-3 py-1 font-black text-white">Confirmar</span>
              <span className="px-2 py-1 font-bold text-gray-500">No</span>
            </div>
          </div>
        )}
      </div>
      <div className="m-3 rounded-2xl bg-emerald-600 py-3 text-center text-sm font-black text-white">
        <span className={etapa === 0 || etapa === 1 ? "latido" : ""}>🎤 Hablar</span>
      </div>
    </div>
  );
}

/** Propósito: pantalla 8, el cliente pide hablando en el link de la tienda y el agente arma su carrito. */
function PantallaTiendaEnLinea({ activo }: { activo: boolean }) {
  const etapa = useEtapa(activo, [500, 1500, 2700, 3500, 4300]);
  return (
    <div className="flex h-full flex-col bg-white">
      <div className="bg-orange-500 px-4 py-3 text-white">
        <div className="text-[10px] font-bold opacity-80">Pide en línea</div>
        <div className="text-base font-black">Frutas Lupita</div>
      </div>
      <div className="flex flex-col gap-2 p-3">
        <Burbuja de="yo" visible={etapa >= 1}>🎤 Dos kilos de jitomate y tres aguacates</Burbuja>
        <Pensando visible={etapa === 2} />
        <Burbuja de="otro" visible={etapa >= 3}>¡Listo, marchante! 2 kg de jitomate y 3 aguacates. Van $101.00.</Burbuja>
      </div>
      <div className="mt-auto px-3 pb-3 text-[11px]">
        {etapa >= 4 && (
          <div className="aparecer space-y-1">
            <div className="flex justify-between rounded-xl bg-gray-100 px-3 py-2"><span className="font-bold">Jitomate · 2 kg</span><span>$56.00</span></div>
            <div className="flex justify-between rounded-xl bg-gray-100 px-3 py-2"><span className="font-bold">Aguacate · 3 pz</span><span>$45.00</span></div>
          </div>
        )}
        <div
          className={`mt-2 rounded-2xl py-3 text-center text-xs font-black text-white transition-all duration-300 ${
            etapa >= 5 ? "scale-95 bg-orange-600" : "bg-orange-500"
          } ${etapa >= 4 ? "opacity-100" : "opacity-30"}`}
        >
          Pedir y pagar con CoDi · $101.00
        </div>
      </div>
    </div>
  );
}

/** Propósito: pantalla 9, el pedido aparece solo en el celular del vendedor, ya pagado. */
function PantallaPedidos({ activo }: { activo: boolean }) {
  const etapa = useEtapa(activo, [700, 2600]);
  return (
    <div className="relative flex h-full flex-col bg-white p-3">
      <div className="text-[10px] font-bold uppercase tracking-widest text-gray-400">Pedidos en línea</div>
      {etapa >= 1 ? (
        <div className="aparecer mt-3 rounded-2xl border-2 border-gray-900 p-3 text-[11px]">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-2xl font-black">#482</div>
              <div className="font-bold">Mary · 10:42 a.m.</div>
            </div>
            <span className="rounded-full bg-green-600 px-2 py-1 text-[9px] font-black text-white">Pagado con CoDi</span>
          </div>
          <div className="mt-2 flex justify-between border-b border-gray-100 py-1"><span><b>2 kg</b> Jitomate</span><span>$56.00</span></div>
          <div className="flex justify-between border-b border-gray-100 py-1"><span><b>3 pz</b> Aguacate</span><span>$45.00</span></div>
          <div className="mt-1 text-right text-base font-black">$101.00</div>
          <div className={`mt-2 rounded-xl py-2 text-center font-black text-white transition-colors ${etapa >= 2 ? "bg-gray-400" : "bg-emerald-600"}`}>
            {etapa >= 2 ? "✓ Entregado" : "Entregado"}
          </div>
        </div>
      ) : (
        <p className="mt-6 text-center text-xs text-gray-400">Esperando pedidos…</p>
      )}
      {etapa === 1 && (
        <div className="aparecer absolute inset-x-3 bottom-3 rounded-2xl bg-gray-900 px-3 py-2 text-[11px] font-bold text-white">
          🛒 Nuevo pedido de Mary · $101.00
        </div>
      )}
    </div>
  );
}

/** Propósito: pantalla 10, el ticket de la cuenta de Cliente 1 (la del QR) por WhatsApp, con el pilón como regalo. */
function PantallaTicket({ activo }: { activo: boolean }) {
  const etapa = useEtapa(activo, [600]);
  return (
    <div className="flex h-full flex-col bg-[#efe7dd]">
      <div className="bg-[#075e54] px-4 py-3 text-white">
        <div className="text-sm font-black">Doña Rosa</div>
        <div className="text-[10px] opacity-80">en línea</div>
      </div>
      <div className="flex-1 p-3">
        {etapa >= 1 && (
          <div className="aparecer ml-auto max-w-[92%] rounded-xl rounded-tr-none bg-[#dcf8c6] p-3 text-[11px] leading-relaxed text-gray-900 shadow-sm">
            <b>Frutas Lupita</b>
            <div className="text-gray-500">13 dic, 10:31 a.m.</div>
            <div className="mt-2">Jitomate 2 kg × $28.00/kg = $56.00</div>
            <div className="text-emerald-700">   + pilón 200 g de regalo 🎁</div>
            <div>Cebolla 1.5 kg × $25.00/kg = $37.50</div>
            <div>Limón 0.5 kg × $40.00/kg = $20.00</div>
            <div className="mt-2"><b>Total: $113.50</b></div>
            <div>Pagado con CoDi</div>
            <div className="mt-2">¡Gracias por su compra! — AlPeso</div>
            <div className="text-right text-[9px] text-gray-500">10:31 ✓✓</div>
          </div>
        )}
      </div>
    </div>
  );
}

/** Propósito: pantalla 11, el vendedor describe su puesto hablando y la IA arma el catálogo (borrador que él corrige). */
function PantallaCrear({ activo }: { activo: boolean }) {
  const etapa = useEtapa(activo, [500, 1700, 2600, 3000, 3400, 3800, 4600]);
  const productos = [
    ["🍅", "Jitomate", "$28.00/kg"],
    ["🧅", "Cebolla", "$25.00/kg"],
    ["🍋", "Limón", "$40.00/kg"],
    ["🥑", "Aguacate", "$15.00/pz"],
  ];
  return (
    <div className="flex h-full flex-col bg-white">
      <div className="px-4 pt-3 text-base font-black leading-tight">Crea tu tienda en un minuto</div>
      <div className="flex flex-col gap-2 p-3">
        <Burbuja de="yo" visible={etapa >= 1}>
          🎤 Soy Lupita, vendo jitomate a 28 el kilo, cebolla a 25, limón a 40 y aguacate a 15 la pieza.
        </Burbuja>
        {etapa === 2 && <div className="aparecer text-center text-[11px] font-bold text-gray-500">✨ Armando tu catálogo…</div>}
      </div>
      <div className="space-y-1.5 px-3">
        {productos.map(([icono, nombre, precio], i) =>
          etapa >= 3 + i ? (
            <div key={nombre} className="aparecer flex items-center justify-between rounded-xl bg-gray-100 px-3 py-2 text-[11px]">
              <span className="font-bold">{icono} {nombre}</span>
              <span className="rounded-md border border-gray-300 bg-white px-2 py-0.5 tabular-nums">{precio}</span>
            </div>
          ) : null,
        )}
      </div>
      <div className={`m-3 mt-auto rounded-2xl bg-emerald-600 py-3 text-center text-xs font-black text-white transition-opacity ${etapa >= 7 ? "opacity-100" : "opacity-30"}`}>
        Se ve bien, crear mi tienda
      </div>
    </div>
  );
}

/** Propósito: pantalla 12, se liga la CLABE del vendedor: cada cobro CoDi llega directo a su cuenta. */
function PantallaClabe({ activo }: { activo: boolean }) {
  const etapa = useEtapa(activo, [700, 1800, 3000, 4200]);
  const pasos = ["CLABE registrada en Pey", "Banxico la está validando", "CoDi activo"];
  return (
    <div className="flex h-full flex-col bg-white p-4">
      <div className="text-base font-black leading-tight">Liga tu CLABE para cobrar con CoDi</div>
      <div className="mt-3 rounded-xl border-2 border-gray-200 px-3 py-2 font-mono text-sm tabular-nums">
        {etapa >= 1 ? "012 180 •••• •••• 5678" : <span className="text-gray-300">18 dígitos</span>}
      </div>
      <div className="mt-4 space-y-2">
        {pasos.map((texto, i) => (
          <div key={texto} className={`flex items-center gap-2 text-xs font-bold transition-opacity ${etapa >= i + 2 ? "opacity-100" : "opacity-25"}`}>
            <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] text-white ${etapa >= i + 2 ? "bg-emerald-600" : "bg-gray-300"}`}>✓</span>
            {texto}
          </div>
        ))}
      </div>
      {etapa >= 4 && (
        <div className="aparecer mt-4 rounded-2xl bg-emerald-50 p-3 text-[11px] text-emerald-900">
          <b>Cada cobro llega directo a tu cuenta.</b> Sin terminal y sin comisión por transacción.
        </div>
      )}
      <p className="mt-auto text-[10px] text-gray-400">Banxico tarda hasta 5 días hábiles. Mientras, vendes en efectivo.</p>
    </div>
  );
}

/** Propósito: pantalla 13, la tienda en línea ya existe al terminar: un link para compartir por WhatsApp. */
function PantallaLink({ activo }: { activo: boolean }) {
  const etapa = useEtapa(activo, [600, 1800]);
  return (
    <div className="flex h-full flex-col bg-white p-4">
      <div className="rounded-2xl bg-orange-500 p-4 text-white">
        <div className="text-[10px] font-bold opacity-80">Tu tienda en línea ya existe</div>
        <div className="text-xl font-black">Frutas Lupita</div>
        <div className="mt-2 rounded-lg bg-white/20 px-2 py-1 font-mono text-[10px]">alpeso.vercel.app/t/frutas-lupita</div>
      </div>
      <div className={`mt-3 grid grid-cols-2 gap-2 text-center text-[11px] font-black transition-opacity ${etapa >= 1 ? "opacity-100" : "opacity-0"}`}>
        <span className="rounded-xl bg-gray-900 py-2 text-white">Copiar link</span>
        <span className="rounded-xl bg-[#25d366] py-2 text-white">Compartir</span>
      </div>
      {etapa >= 2 && (
        <div className="aparecer mt-4 space-y-1.5 text-[11px]">
          <div className="rounded-xl bg-gray-100 px-3 py-2">🎤 Tus clientes piden hablando o tocando</div>
          <div className="rounded-xl bg-gray-100 px-3 py-2">💸 Pagan con CoDi o al recoger</div>
          <div className="rounded-xl bg-gray-100 px-3 py-2">📦 Mismo catálogo e inventario que el puesto</div>
        </div>
      )}
      <p className="mt-auto text-[10px] text-gray-400">Sin programar y sin subir productos uno por uno.</p>
    </div>
  );
}

/** Propósito: pantalla 14, se conecta la báscula Bluetooth desde el navegador. */
function PantallaBascula({ activo }: { activo: boolean }) {
  const etapa = useEtapa(activo, [600, 1700, 2800]);
  return (
    <div className="flex h-full flex-col bg-white p-4">
      <div className="text-base font-black">Conectar báscula</div>
      <div className="relative mx-auto mt-6 flex h-28 w-28 items-center justify-center">
        {etapa >= 1 && etapa < 3 && [0, 1].map((i) => (
          <span key={i} className="onda absolute h-16 w-16 rounded-full border-4 border-blue-400/60" style={{ animationDelay: `${i * 400}ms` }} />
        ))}
        <span className={`relative flex h-16 w-16 items-center justify-center rounded-full text-3xl ${etapa >= 3 ? "bg-emerald-600" : "bg-blue-500"}`}>⚖️</span>
      </div>
      <div className="mt-4 rounded-2xl border-2 border-gray-200 p-3 text-[11px]">
        <div className="font-bold text-gray-500">Dispositivos cerca</div>
        {etapa >= 2 ? (
          <div className="aparecer mt-2 flex items-center justify-between rounded-xl bg-gray-100 px-3 py-2">
            <span className="font-bold">Báscula Bluetooth</span>
            <span className={`font-black ${etapa >= 3 ? "text-emerald-700" : "text-blue-600"}`}>{etapa >= 3 ? "Conectada ✓" : "Emparejar"}</span>
          </div>
        ) : (
          <div className="mt-2 text-gray-400">Buscando…</div>
        )}
      </div>
      {etapa >= 3 && <div className="aparecer mt-3 text-center text-xs font-black text-emerald-700">El peso entra solo al renglón</div>}
      <p className="mt-auto text-[10px] text-gray-400">Web Bluetooth: Chrome en Android o computadora.</p>
    </div>
  );
}

/** Propósito: pantalla 15 (próximamente), CoDi push: el cobro llega como notificación al celular del cliente. */
function PantallaPush({ activo }: { activo: boolean }) {
  const etapa = useEtapa(activo, [600, 1900, 3200]);
  return (
    <div className="relative flex h-full flex-col bg-gradient-to-b from-indigo-900 to-gray-900 p-3 text-white">
      <div className="mt-2 text-center text-4xl font-thin tabular-nums">10:42</div>
      <div className="text-center text-[10px] opacity-70">Celular del cliente</div>
      {etapa >= 1 && (
        <div className="aparecer mt-6 rounded-2xl bg-white/95 p-3 text-[11px] text-gray-900 shadow-xl">
          <div className="flex items-center gap-2 text-[10px] font-bold text-gray-500">🏦 TU BANCO · CoDi</div>
          <div className="mt-1 font-black">Frutas Lupita te cobra $101.00</div>
          <div className="text-gray-600">Pedido #482 · Jitomate y aguacate</div>
          <div className="mt-2 grid grid-cols-2 gap-2 text-center font-black">
            <span className="rounded-lg bg-gray-100 py-1.5">Rechazar</span>
            <span className={`rounded-lg py-1.5 text-white transition-colors ${etapa >= 2 ? "bg-emerald-700 scale-95" : "bg-emerald-600"}`}>Pagar</span>
          </div>
        </div>
      )}
      {etapa >= 3 && (
        <div className="aparecer mt-4 rounded-2xl bg-emerald-500 p-3 text-center text-sm font-black">✓ Pagado · $101.00</div>
      )}
      <p className="mt-auto text-center text-[10px] opacity-70">Sin escanear nada: solo su número de celular.</p>
    </div>
  );
}

/** Propósito: pantalla 16 (próximamente), el mismo agente de la tienda atendiendo por WhatsApp. */
function PantallaWhatsAgente({ activo }: { activo: boolean }) {
  const etapa = useEtapa(activo, [500, 1500, 2600, 3700]);
  return (
    <div className="flex h-full flex-col bg-[#efe7dd]">
      <div className="bg-[#075e54] px-4 py-3 text-white">
        <div className="text-sm font-black">Frutas Lupita</div>
        <div className="text-[10px] opacity-80">Cuenta de empresa · atiende AlPeso</div>
      </div>
      <div className="flex flex-col gap-2 p-3 text-[11px]">
        {etapa >= 1 && <div className="aparecer ml-auto max-w-[85%] rounded-xl rounded-tr-none bg-[#dcf8c6] px-3 py-2">🎤 Nota de voz · 0:06</div>}
        {etapa === 2 && <div className="aparecer max-w-[60%] rounded-xl bg-white px-3 py-2 text-gray-500">escribiendo…</div>}
        {etapa >= 3 && (
          <div className="aparecer max-w-[85%] rounded-xl rounded-tl-none bg-white px-3 py-2">
            ¡Claro! 2 kg de jitomate y 3 aguacates: $101.00. ¿Se lo cobro a este número con CoDi?
          </div>
        )}
        {etapa >= 4 && <div className="aparecer ml-auto max-w-[85%] rounded-xl rounded-tr-none bg-[#dcf8c6] px-3 py-2">Sí, porfa 🙏</div>}
      </div>
    </div>
  );
}

/** Propósito: pantalla 17 (próximamente), el catálogo sale de una foto de la lista de precios del puesto. */
function PantallaFoto({ activo }: { activo: boolean }) {
  const etapa = useEtapa(activo, [600, 1800, 2300, 2800, 3300]);
  const lineas = [["Jitomate", "28"], ["Cebolla", "25"], ["Limón", "40"], ["Papa", "22"]];
  return (
    <div className="flex h-full flex-col bg-white p-3">
      <div className="text-base font-black">Tu catálogo desde una foto</div>
      <div className={`relative mt-3 rounded-xl bg-gray-800 p-3 font-[cursive] text-[13px] leading-relaxed text-white ${etapa >= 1 ? "" : "opacity-40"}`}>
        {lineas.map(([n, p]) => (
          <div key={n}>{n} ....... ${p}</div>
        ))}
        {etapa === 1 && <span className="latido absolute inset-x-0 top-1/2 h-0.5 bg-emerald-400" />}
        <span className="absolute right-2 top-2 text-[9px] font-sans opacity-70">📷 Pizarrón</span>
      </div>
      <div className="mt-3 space-y-1.5">
        {lineas.map(([n, p], i) =>
          etapa >= i + 2 ? (
            <div key={n} className="aparecer flex justify-between rounded-xl bg-gray-100 px-3 py-2 text-[11px]">
              <span className="font-bold">{n}</span>
              <span className="tabular-nums">${p}.00/kg</span>
            </div>
          ) : null,
        )}
      </div>
      <p className="mt-auto text-[10px] text-gray-400">También desde la lista que ya mandas por WhatsApp.</p>
    </div>
  );
}

const PANTALLAS = [
  PantallaProductos,
  PantallaCuentas,
  PantallaPilon,
  PantallaQR,
  PantallaPagado,
  PantallaVentas,
  PantallaAsistente,
  PantallaTiendaEnLinea,
  PantallaPedidos,
  PantallaTicket,
  PantallaCrear,
  PantallaClabe,
  PantallaLink,
  PantallaBascula,
  PantallaPush,
  PantallaWhatsAgente,
  PantallaFoto,
];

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
      {/* text-gray-900: la página es oscura y el texto sin color propio saldría blanco sobre blanco. */}
      <div className="relative h-full w-full overflow-hidden rounded-[2rem] bg-white text-gray-900">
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
