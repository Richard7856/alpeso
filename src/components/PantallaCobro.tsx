"use client";

// Cobro por monto libre: monto → QR CoDi → estado del pago. Fue el "gate" de
// Pey (M1) y se queda como respaldo para cobrar algo que no está en el catálogo.

import Link from "next/link";
import { useState } from "react";
import EsperaDePago, { type CobroVista } from "@/components/EsperaDePago";
import { textoACentavos } from "@/lib/dinero";

export default function PantallaCobro() {
  const [montoTexto, setMontoTexto] = useState("0.01");
  const [cobro, setCobro] = useState<CobroVista | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const montoCentavos = textoACentavos(montoTexto);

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
      setCobro(datos as CobroVista);
    } catch {
      setError("Sin conexión con el servidor. Revisa tu internet.");
    } finally {
      setEnviando(false);
    }
  }

  if (cobro) {
    return (
      <EsperaDePago
        key={cobro.cobro_id}
        cobroId={cobro.cobro_id}
        cobroInicial={cobro}
        textoAlPagar="Nuevo cobro"
        textoAlNoPagar="Nuevo cobro"
        alTerminar={() => setCobro(null)}
      />
    );
  }

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-6">
      <h1 className="text-3xl font-black">Monto libre</h1>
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
      <Link href="/" className="text-lg font-semibold text-gray-600 underline">
        Volver a las cuentas
      </Link>
    </main>
  );
}
