"use client";

// QR CoDi en pantalla + espera del pago + resultado (verde / rojo).
// Lo comparten la cuenta por productos y el cobro por monto libre: así solo
// hay una pantalla que decide cómo se ve "pagado", y M4 (vibración) entra aquí.

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { formatearCentavos } from "@/lib/dinero";

export interface CobroVista {
  cobro_id: string;
  estado: "creando" | "esperando_pago" | "pagada" | "fallida" | "cancelada";
  monto_centavos: number;
  qr_string: string | null;
  expira_en: string | null;
  requiere_revision: boolean;
  pagos: number;
}

const INTERVALO_SONDEO_MS = 2000;

interface Props {
  cobroId: string;
  // Lo que respondió el servidor al crear el cobro. Si falta (por ejemplo, la
  // página se recargó con un cobro pendiente), se pide al servidor.
  cobroInicial?: CobroVista | null;
  textoAlPagar: string;
  textoAlNoPagar: string;
  alTerminar: (resultado: "pagada" | "no_pagada") => void;
}

export default function EsperaDePago({ cobroId, cobroInicial, textoAlPagar, textoAlNoPagar, alTerminar }: Props) {
  const [cobro, setCobro] = useState<CobroVista | null>(
    cobroInicial && cobroInicial.cobro_id === cobroId ? cobroInicial : null,
  );
  const [qrImagen, setQrImagen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [noExiste, setNoExiste] = useState(false);
  const [segundosRestantes, setSegundosRestantes] = useState<number | null>(null);

  const cargando = cobro === null;
  const esperando = cobro?.estado === "esperando_pago";
  const qrString = cobro?.qr_string ?? null;
  const expiraEn = cobro?.expira_en ?? null;

  // Dibuja el QR en el celular a partir del texto que dio Pey (Pey recomienda
  // esto en vez de pedirle la imagen, que hace más lenta su respuesta).
  useEffect(() => {
    if (!qrString) return;
    let vigente = true;
    QRCode.toDataURL(qrString, { errorCorrectionLevel: "M", margin: 4, width: 640 })
      .then((url) => {
        if (vigente) setQrImagen(url);
      })
      .catch(() => {
        if (vigente) setError("No se pudo dibujar el QR.");
      });
    return () => {
      vigente = false;
    };
  }, [qrString]);

  // Pregunta al servidor cada 2 s mientras se espera el pago. El estado "pagada"
  // solo sale de esta respuesta: el navegador nunca lo decide por su cuenta.
  useEffect(() => {
    if (noExiste || (!cargando && !esperando)) return;
    let vigente = true;

    const sondear = async () => {
      try {
        const respuesta = await fetch(`/api/cobros/${cobroId}`, { cache: "no-store" });
        if (!vigente) return;
        if (respuesta.status === 404) {
          // El celular recordaba un cobro que el servidor no conoce: sin esto
          // la pantalla se quedaría "cargando" para siempre.
          setNoExiste(true);
          return;
        }
        if (!respuesta.ok) return;
        const datos = (await respuesta.json()) as CobroVista;
        if (vigente) setCobro(datos);
      } catch {
        // Sin señal un momento: se reintenta en el siguiente ciclo, sin asustar al vendedor.
      }
    };

    // Si no hay datos todavía, la primera pregunta sale de inmediato.
    const primero = cargando ? setTimeout(sondear, 0) : null;
    const intervalo = setInterval(sondear, INTERVALO_SONDEO_MS);
    return () => {
      vigente = false;
      if (primero) clearTimeout(primero);
      clearInterval(intervalo);
    };
  }, [cobroId, cargando, esperando, noExiste]);

  // Cuenta regresiva: el vendedor necesita saber cuánto le queda al QR para decidir si genera otro.
  useEffect(() => {
    if (!esperando || !expiraEn) return;
    const vence = new Date(expiraEn).getTime();
    const actualizar = () => setSegundosRestantes(Math.max(0, Math.round((vence - Date.now()) / 1000)));
    const primero = setTimeout(actualizar, 0);
    const intervalo = setInterval(actualizar, 1000);
    return () => {
      clearTimeout(primero);
      clearInterval(intervalo);
    };
  }, [esperando, expiraEn]);

  // Propósito: dejar de esperar este pago.
  async function cancelar() {
    try {
      const respuesta = await fetch(`/api/cobros/${cobroId}/cancelar`, { method: "POST" });
      if (respuesta.ok) setCobro((await respuesta.json()) as CobroVista);
      else setError("No se pudo cancelar. Intenta de nuevo.");
    } catch {
      setError("No se pudo cancelar. Revisa tu internet.");
    }
  }

  if (noExiste) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-6 bg-red-600 p-6 text-center text-white">
        <p className="text-3xl font-bold">COBRO NO ENCONTRADO</p>
        <p className="text-lg">Este cobro ya no existe en el servidor. No se recibió ningún pago.</p>
        <button onClick={() => alTerminar("no_pagada")} className="rounded-2xl bg-white px-8 py-5 text-2xl font-bold text-red-700">
          {textoAlNoPagar}
        </button>
      </main>
    );
  }

  if (!cobro) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-2xl font-bold text-gray-600">Cargando cobro…</p>
      </main>
    );
  }

  if (cobro.estado === "pagada") {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-6 bg-green-600 p-6 text-center text-white">
        <p className="text-3xl font-bold">PAGADO</p>
        <p className="text-7xl font-black tabular-nums">{formatearCentavos(cobro.monto_centavos)}</p>
        {cobro.pagos > 1 && (
          <p className="rounded-xl bg-white p-4 text-lg font-bold text-red-700">
            Este QR se pagó {cobro.pagos} veces. Hay que devolver la diferencia al cliente.
          </p>
        )}
        <button onClick={() => alTerminar("pagada")} className="rounded-2xl bg-white px-8 py-5 text-2xl font-bold text-green-700">
          {textoAlPagar}
        </button>
      </main>
    );
  }

  if (cobro.estado === "fallida" || cobro.estado === "cancelada") {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-6 bg-red-600 p-6 text-center text-white">
        <p className="text-3xl font-bold">{cobro.estado === "fallida" ? "NO SE PAGÓ" : "CANCELADO"}</p>
        <p className="text-6xl font-black tabular-nums">{formatearCentavos(cobro.monto_centavos)}</p>
        <p className="text-lg">
          {cobro.estado === "fallida" ? "El QR venció sin recibir el pago." : "Cancelaste este cobro."}
        </p>
        <button onClick={() => alTerminar("no_pagada")} className="rounded-2xl bg-white px-8 py-5 text-2xl font-bold text-red-700">
          {textoAlNoPagar}
        </button>
      </main>
    );
  }

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="text-xl font-semibold text-gray-600">Escanea con la app de tu banco</p>
      <p className="text-6xl font-black tabular-nums">{formatearCentavos(cobro.monto_centavos)}</p>
      {qrImagen ? (
        // eslint-disable-next-line @next/next/no-img-element -- es un data: URL generado en el celular; next/image no aporta nada aquí
        <img src={qrImagen} alt="Código QR de CoDi para pagar" className="w-full max-w-sm" />
      ) : (
        <div className="flex aspect-square w-full max-w-sm items-center justify-center text-gray-400">
          Dibujando QR…
        </div>
      )}
      <p className="text-lg text-gray-600">
        Esperando pago
        {segundosRestantes !== null &&
          ` · vence en ${Math.floor(segundosRestantes / 60)}:${String(segundosRestantes % 60).padStart(2, "0")}`}
      </p>
      {cobro.requiere_revision && (
        <p className="rounded-xl bg-amber-100 p-4 text-lg font-bold text-amber-900">
          Llegó un pago por otro monto. Revisa con el cliente antes de entregar.
        </p>
      )}
      {error && <p className="text-lg font-semibold text-red-700">{error}</p>}
      <button onClick={cancelar} className="rounded-2xl border-2 border-gray-300 px-8 py-4 text-xl font-bold text-gray-700">
        Cancelar cobro
      </button>
    </main>
  );
}
