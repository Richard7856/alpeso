"use client";

// Pantalla mínima de M1: monto → QR CoDi → estado del pago.
// Es el "gate" de Pey; la cuenta por productos (M2) y el aviso con vibración (M4) vienen después.

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { formatearCentavos, textoACentavos } from "@/lib/dinero";

interface CobroVista {
  cobro_id: string;
  estado: "creando" | "esperando_pago" | "pagada" | "fallida" | "cancelada";
  monto_centavos: number;
  qr_string: string | null;
  expira_en: string | null;
  requiere_revision: boolean;
  pagos: number;
}

const INTERVALO_SONDEO_MS = 2000;

export default function PantallaCobro() {
  const [montoTexto, setMontoTexto] = useState("0.01");
  const [cobro, setCobro] = useState<CobroVista | null>(null);
  const [qrImagen, setQrImagen] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [segundosRestantes, setSegundosRestantes] = useState<number | null>(null);

  const montoCentavos = textoACentavos(montoTexto);
  const cobroId = cobro?.cobro_id ?? null;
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
    if (!cobroId || !esperando) return;
    let vigente = true;

    const sondear = async () => {
      try {
        const respuesta = await fetch(`/api/cobros/${cobroId}`, { cache: "no-store" });
        if (!respuesta.ok) return;
        const datos = (await respuesta.json()) as CobroVista;
        if (vigente) setCobro(datos);
      } catch {
        // Sin señal un momento: se reintenta en el siguiente ciclo, sin asustar al vendedor.
      }
    };

    const intervalo = setInterval(sondear, INTERVALO_SONDEO_MS);
    return () => {
      vigente = false;
      clearInterval(intervalo);
    };
  }, [cobroId, esperando]);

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

  // Propósito: pedir al servidor un cobro nuevo por el monto tecleado.
  async function generarQr() {
    if (montoCentavos === null || montoCentavos < 1) return;
    setEnviando(true);
    setError(null);
    try {
      const respuesta = await fetch("/api/cobros", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ monto_centavos: montoCentavos, concepto: "AlPeso" }),
      });
      const datos = await respuesta.json();
      if (!respuesta.ok) {
        setError(datos.error ?? "No se pudo crear el cobro.");
        return;
      }
      setQrImagen(null);
      setSegundosRestantes(null);
      setCobro(datos as CobroVista);
    } catch {
      setError("Sin conexión con el servidor. Revisa tu internet.");
    } finally {
      setEnviando(false);
    }
  }

  // Propósito: dejar de esperar este pago.
  async function cancelar() {
    if (!cobroId) return;
    try {
      const respuesta = await fetch(`/api/cobros/${cobroId}/cancelar`, { method: "POST" });
      if (respuesta.ok) setCobro((await respuesta.json()) as CobroVista);
    } catch {
      setError("No se pudo cancelar. Revisa tu internet.");
    }
  }

  // Propósito: volver a la captura de monto.
  function nuevoCobro() {
    setCobro(null);
    setQrImagen(null);
    setSegundosRestantes(null);
    setError(null);
  }

  if (cobro?.estado === "pagada") {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-6 bg-green-600 p-6 text-center text-white">
        <p className="text-3xl font-bold">PAGADO</p>
        <p className="text-7xl font-black tabular-nums">{formatearCentavos(cobro.monto_centavos)}</p>
        {cobro.pagos > 1 && (
          <p className="rounded-xl bg-white p-4 text-lg font-bold text-red-700">
            Este QR se pagó {cobro.pagos} veces. Hay que devolver la diferencia al cliente.
          </p>
        )}
        <button onClick={nuevoCobro} className="rounded-2xl bg-white px-8 py-5 text-2xl font-bold text-green-700">
          Nuevo cobro
        </button>
      </main>
    );
  }

  if (cobro?.estado === "fallida" || cobro?.estado === "cancelada") {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-6 bg-red-600 p-6 text-center text-white">
        <p className="text-3xl font-bold">{cobro.estado === "fallida" ? "NO SE PAGÓ" : "CANCELADO"}</p>
        <p className="text-6xl font-black tabular-nums">{formatearCentavos(cobro.monto_centavos)}</p>
        <p className="text-lg">
          {cobro.estado === "fallida" ? "El QR venció sin recibir el pago." : "Cancelaste este cobro."}
        </p>
        <button onClick={nuevoCobro} className="rounded-2xl bg-white px-8 py-5 text-2xl font-bold text-red-700">
          Nuevo cobro
        </button>
      </main>
    );
  }

  if (cobro && esperando) {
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

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-6">
      <h1 className="text-3xl font-black">AlPeso</h1>
      <label className="flex w-full max-w-sm flex-col gap-2 text-lg font-semibold text-gray-700">
        Monto a cobrar (pesos)
        <input
          type="text"
          inputMode="decimal"
          value={montoTexto}
          onChange={(e) => setMontoTexto(e.target.value)}
          className="rounded-2xl border-2 border-gray-300 p-4 text-center text-5xl font-black tabular-nums"
        />
      </label>
      {montoCentavos === null && montoTexto !== "" && (
        <p className="text-lg font-semibold text-red-700">Escribe un monto como 12.50</p>
      )}
      {error && <p className="max-w-sm text-center text-lg font-semibold text-red-700">{error}</p>}
      <button
        onClick={generarQr}
        disabled={enviando || montoCentavos === null || montoCentavos < 1}
        className="w-full max-w-sm rounded-2xl bg-green-600 px-8 py-6 text-2xl font-bold text-white disabled:opacity-40"
      >
        {enviando ? "Generando QR…" : "Cobrar con CoDi"}
      </button>
    </main>
  );
}
