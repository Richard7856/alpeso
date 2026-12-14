"use client";

// Corte de caja: lo vendido desde el último corte, separado en efectivo y
// CoDi, y si el efectivo de la caja cuadra con lo que debería haber.
// CoDi no se cuenta en la caja: ese dinero ya está en la cuenta del banco.

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { formatearCentavos } from "@/lib/dinero";
import { COLORES, encabezadosTienda, leerTienda, leerTiendaServidor, suscribirTienda } from "@/lib/tiendaActiva";

interface Corte {
  id: string;
  desde: string;
  hasta: string;
  cuentas: number;
  efectivo_centavos: number;
  codi_centavos: number;
  fondo_centavos: number;
  contado_centavos: number | null;
  diferencia_centavos: number | null;
}

interface Vista {
  desde: string;
  resumen: {
    cuentas: number;
    efectivo_centavos: number;
    codi_centavos: number;
    total_centavos: number;
    // Salieron en efectivo de la caja (Pey no tiene reembolsos). Falta en respuestas viejas.
    devoluciones_centavos?: number;
  };
  cortes: Corte[];
}

/** Propósito: pesos tecleados ("250", "250.50") a centavos; vacío = 0. null = inválido. */
function pesosACentavos(texto: string): number | null {
  if (!texto.trim()) return 0;
  const m = /^\s*\$?\s*(\d{1,7})(?:[.,](\d{1,2}))?\s*$/.exec(texto);
  if (!m) return null;
  return Number(m[1]) * 100 + (m[2] ? Number(m[2].padEnd(2, "0")) : 0);
}

/** Propósito: hora corta de CDMX para mostrar el periodo de un corte. */
function hora(iso: string): string {
  return new Date(iso).toLocaleString("es-MX", {
    timeZone: "America/Mexico_City",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Propósito: decir la diferencia como la diría el vendedor. */
function textoDiferencia(d: number | null): { texto: string; clase: string } {
  if (d === null) return { texto: "Sin contar", clase: "text-gray-500" };
  if (d === 0) return { texto: "Cuadra", clase: "text-emerald-700" };
  return d < 0
    ? { texto: `Faltan ${formatearCentavos(-d)}`, clase: "text-red-700" }
    : { texto: `Sobran ${formatearCentavos(d)}`, clase: "text-amber-700" };
}

/** Propósito: pantalla de corte de caja de la tienda activa. */
export default function CorteCaja() {
  const tienda = useSyncExternalStore(suscribirTienda, leerTienda, leerTiendaServidor);
  const [vista, setVista] = useState<Vista | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [vuelta, setVuelta] = useState(0);
  const [fondo, setFondo] = useState("");
  const [contado, setContado] = useState("");
  const [cortando, setCortando] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [hecho, setHecho] = useState<Corte | null>(null);
  const tema = COLORES[tienda.color];

  // Carga la caja abierta al entrar y después de cada corte.
  useEffect(() => {
    let vigente = true;
    fetch(`/api/corte?tienda=${tienda.id}`, { cache: "no-store", headers: encabezadosTienda(tienda) })
      .then(async (r) => {
        const datos = await r.json();
        if (!vigente) return;
        if (!r.ok) throw new Error(datos.error);
        setVista(datos as Vista);
        setError(null);
      })
      .catch((e: unknown) => {
        if (vigente) setError(e instanceof Error && e.message ? e.message : "No se pudo cargar la caja.");
      });
    return () => {
      vigente = false;
    };
  }, [tienda, vuelta]);

  const fondoCentavos = pesosACentavos(fondo);
  const contadoCentavos = contado.trim() ? pesosACentavos(contado) : null;
  // Las devoluciones salieron del cajón: se restan de lo que debería haber.
  const esperado =
    vista && fondoCentavos !== null
      ? fondoCentavos + vista.resumen.efectivo_centavos - (vista.resumen.devoluciones_centavos ?? 0)
      : null;

  // Propósito: cerrar la caja. Dos toques: un corte reinicia la cuenta de la caja.
  async function cortar() {
    if (!confirmar) return setConfirmar(true);
    if (fondoCentavos === null || (contado.trim() && contadoCentavos === null)) {
      setConfirmar(false);
      return setError("Revisa las cantidades.");
    }
    setCortando(true);
    setError(null);
    try {
      const r = await fetch("/api/corte", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...encabezadosTienda(tienda) },
        body: JSON.stringify({ tienda_id: tienda.id, fondo_centavos: fondoCentavos, contado_centavos: contadoCentavos }),
      });
      const datos = await r.json();
      if (!r.ok) return setError(datos.error ?? "No se pudo hacer el corte.");
      setHecho(datos.corte as Corte);
      setFondo("");
      setContado("");
      setVuelta((v) => v + 1);
    } catch {
      setError("Sin conexión. Intenta de nuevo.");
    } finally {
      setCortando(false);
      setConfirmar(false);
    }
  }

  if (hecho) {
    const dif = textoDiferencia(hecho.diferencia_centavos);
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-sm font-bold uppercase tracking-widest text-gray-500">Corte hecho</p>
        <p className="text-6xl font-black tabular-nums">{formatearCentavos(hecho.efectivo_centavos + hecho.codi_centavos)}</p>
        <p className="text-gray-600">
          {hecho.cuentas} {hecho.cuentas === 1 ? "venta" : "ventas"} · efectivo {formatearCentavos(hecho.efectivo_centavos)} · CoDi{" "}
          {formatearCentavos(hecho.codi_centavos)}
        </p>
        <p className={`text-3xl font-black ${dif.clase}`}>{dif.texto}</p>
        <button onClick={() => setHecho(null)} className="mt-4 w-full rounded-2xl bg-gray-900 py-4 text-xl font-bold text-white">
          Listo
        </button>
      </main>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4">
      <header className="flex items-center justify-between">
        <Link href="/" className="text-sm font-bold text-gray-500">
          ← Vender
        </Link>
        <span className="text-xs font-bold uppercase tracking-widest text-gray-400">Corte de caja</span>
      </header>

      {error && <p className="font-semibold text-red-700">{error}</p>}
      {!vista && !error && <p className="text-center text-gray-500">Cargando…</p>}

      {vista && (
        <>
          <section className={`rounded-3xl ${tema.fuerte} p-5 text-white`}>
            <p className="text-sm font-bold opacity-80">Desde {hora(vista.desde)}</p>
            <p className="text-5xl font-black tabular-nums">{formatearCentavos(vista.resumen.total_centavos)}</p>
            <p className="font-bold opacity-90">
              {vista.resumen.cuentas} {vista.resumen.cuentas === 1 ? "venta" : "ventas"}
            </p>
          </section>

          <dl className="grid grid-cols-2 gap-2">
            <div className="rounded-2xl bg-gray-100 p-4">
              <dt className="text-sm font-bold text-gray-600">Efectivo</dt>
              <dd className="text-2xl font-black tabular-nums">{formatearCentavos(vista.resumen.efectivo_centavos)}</dd>
            </div>
            <div className="rounded-2xl bg-emerald-50 p-4">
              <dt className="text-sm font-bold text-emerald-800">CoDi (ya en tu banco)</dt>
              <dd className="text-2xl font-black tabular-nums text-emerald-800">
                {formatearCentavos(vista.resumen.codi_centavos)}
              </dd>
            </div>
          </dl>

          {!!vista.resumen.devoluciones_centavos && (
            <p className="rounded-2xl bg-red-50 px-4 py-3 font-bold text-red-800">
              Devoluciones: −{formatearCentavos(vista.resumen.devoluciones_centavos)} en efectivo
            </p>
          )}

          <section className="flex flex-col gap-3 rounded-3xl border border-gray-200 p-4">
            <label className="flex items-center gap-2">
              <span className="w-40 text-sm font-bold text-gray-700">Fondo con que abriste</span>
              <span className="text-gray-400">$</span>
              <input
                value={fondo}
                onChange={(e) => setFondo(e.target.value.slice(0, 10))}
                inputMode="decimal"
                placeholder="0"
                className="min-w-0 flex-1 rounded-xl border-2 border-gray-200 px-3 py-2 text-right text-xl tabular-nums focus:border-gray-900 focus:outline-none"
              />
            </label>
            <p className="flex justify-between text-sm text-gray-600">
              <span>Debe haber en caja</span>
              <span className="font-black tabular-nums text-gray-900">{esperado === null ? "—" : formatearCentavos(esperado)}</span>
            </p>
            <label className="flex items-center gap-2">
              <span className="w-40 text-sm font-bold text-gray-700">Contaste (opcional)</span>
              <span className="text-gray-400">$</span>
              <input
                value={contado}
                onChange={(e) => setContado(e.target.value.slice(0, 10))}
                inputMode="decimal"
                placeholder="0"
                className="min-w-0 flex-1 rounded-xl border-2 border-gray-200 px-3 py-2 text-right text-xl tabular-nums focus:border-gray-900 focus:outline-none"
              />
            </label>
            {esperado !== null && contadoCentavos !== null && (
              <p className={`text-right text-lg font-black ${textoDiferencia(contadoCentavos - esperado).clase}`}>
                {textoDiferencia(contadoCentavos - esperado).texto}
              </p>
            )}
            <button
              onClick={cortar}
              disabled={cortando}
              className={`rounded-2xl py-4 text-xl font-bold text-white disabled:opacity-40 ${confirmar ? "bg-red-600" : "bg-gray-900"}`}
            >
              {cortando ? "Cortando…" : confirmar ? "Sí, cerrar la caja" : "Hacer corte"}
            </button>
          </section>

          {vista.cortes.length > 0 && (
            <section>
              <h2 className="mb-2 text-sm font-bold uppercase tracking-widest text-gray-500">Cortes anteriores</h2>
              <ul className="flex flex-col divide-y divide-gray-200 rounded-2xl border border-gray-200">
                {vista.cortes.map((c) => {
                  const dif = textoDiferencia(c.diferencia_centavos);
                  return (
                    <li key={c.id} className="flex items-center justify-between gap-2 p-3">
                      <span className="flex flex-col">
                        <span className="text-sm font-bold">{hora(c.hasta)}</span>
                        <span className="text-xs text-gray-500">
                          {c.cuentas} {c.cuentas === 1 ? "venta" : "ventas"} · efectivo {formatearCentavos(c.efectivo_centavos)} · CoDi{" "}
                          {formatearCentavos(c.codi_centavos)}
                        </span>
                      </span>
                      <span className={`shrink-0 text-sm font-black ${dif.clase}`}>{dif.texto}</span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </>
      )}
    </main>
  );
}
