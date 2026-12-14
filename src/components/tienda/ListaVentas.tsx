"use client";

// Ventas de hoy una por una: mandar el ticket por WhatsApp o devolver la venta.
// Devolver pide dos toques: el dinero sale de la caja y no se puede deshacer.

import { useEffect, useState } from "react";
import { formatearCentavos } from "@/lib/dinero";
import { linkWhatsApp, textoTicket, type VentaTicket } from "@/lib/ticket";
import { encabezadosTienda, type TiendaLocal } from "@/lib/tiendaActiva";

interface Venta extends VentaTicket {
  cuenta_id: string;
  devuelta: boolean;
}

interface Props {
  tienda: TiendaLocal;
  vuelta: number;
  // Avisa a la pantalla para que recargue los totales después de una devolución.
  alDevolver: () => void;
}

/** Propósito: hora corta de CDMX. */
function hora(iso: string): string {
  return new Date(iso).toLocaleTimeString("es-MX", { timeZone: "America/Mexico_City", hour: "numeric", minute: "2-digit" });
}

export default function ListaVentas({ tienda, vuelta, alDevolver }: Props) {
  const [ventas, setVentas] = useState<Venta[] | null>(null);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [telefono, setTelefono] = useState("");
  const [confirmar, setConfirmar] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  // Carga las ventas al entrar, al tocar "Actualizar" y después de devolver.
  useEffect(() => {
    let vigente = true;
    fetch(`/api/ventas/detalle?tienda=${tienda.id}`, { cache: "no-store", headers: encabezadosTienda(tienda) })
      .then(async (r) => {
        const datos = await r.json();
        if (vigente && r.ok) setVentas(datos.ventas as Venta[]);
      })
      .catch(() => vigente && setAviso("No se pudieron cargar las ventas."));
    return () => {
      vigente = false;
    };
  }, [tienda, vuelta]);

  // Propósito: devolver la venta (segundo toque) y refrescar.
  async function devolver(venta: Venta) {
    if (confirmar !== venta.cuenta_id) {
      setConfirmar(venta.cuenta_id);
      return;
    }
    setConfirmar(null);
    const r = await fetch("/api/ventas/devolver", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...encabezadosTienda(tienda) },
      body: JSON.stringify({ tienda_id: tienda.id, cuenta_id: venta.cuenta_id }),
    });
    const datos = await r.json().catch(() => ({}));
    setAviso(r.ok ? `Devuelve ${formatearCentavos(datos.monto_centavos)} en efectivo al cliente.` : datos.error ?? "No se pudo devolver.");
    if (r.ok) alDevolver();
  }

  if (!ventas?.length) return aviso ? <p className="font-semibold text-red-700">{aviso}</p> : null;

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-xl font-black">Cada venta</h2>
      <p className="text-sm text-gray-600">Toca una venta para mandar el ticket por WhatsApp o devolverla.</p>
      {aviso && <p className="rounded-xl bg-amber-100 px-4 py-3 font-bold text-amber-950">{aviso}</p>}
      {ventas.map((v) => (
        <div key={v.cuenta_id} className={`rounded-2xl border-2 ${abierta === v.cuenta_id ? "border-gray-900" : "border-gray-200"}`}>
          <button
            onClick={() => {
              setAbierta(abierta === v.cuenta_id ? null : v.cuenta_id);
              setConfirmar(null);
            }}
            className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left"
          >
            <span>
              <span className="font-bold">{hora(v.pagada_en)}</span>
              <span className="ml-2 text-sm text-gray-600">
                {v.forma_pago === "codi" ? "CoDi" : "Efectivo"} · {v.renglones.map((r) => r.nombre).join(", ")}
              </span>
            </span>
            <span className={`shrink-0 font-black tabular-nums ${v.devuelta ? "text-gray-400 line-through" : ""}`}>
              {formatearCentavos(v.total_centavos)}
            </span>
          </button>
          {abierta === v.cuenta_id && (
            <div className="flex flex-col gap-2 border-t border-gray-200 p-3">
              <input
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                inputMode="tel"
                placeholder="Celular del cliente (opcional)"
                aria-label="Celular del cliente"
                className="rounded-xl border-2 border-gray-200 px-3 py-2 text-lg"
              />
              <a
                href={linkWhatsApp(textoTicket(tienda.nombre, v), telefono)}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-xl bg-green-600 py-3 text-center text-lg font-black text-white"
              >
                Mandar ticket por WhatsApp
              </a>
              {v.devuelta ? (
                <p className="text-center font-semibold text-gray-500">Venta devuelta</p>
              ) : (
                <button
                  onClick={() => void devolver(v)}
                  className={`rounded-xl py-3 font-bold ${confirmar === v.cuenta_id ? "bg-red-600 text-white" : "border-2 border-red-200 text-red-700"}`}
                >
                  {confirmar === v.cuenta_id
                    ? `Sí, devolver ${formatearCentavos(v.total_centavos)} en efectivo`
                    : "Devolver esta venta"}
                </button>
              )}
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
