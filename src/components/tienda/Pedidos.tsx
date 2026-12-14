"use client";

// Pedidos que llegan del link público. El vendedor los prepara y los entrega.
// Los que se pagan al recoger se pasan a la caja con un toque: se cobran como
// cualquier cuenta (con pilón, efectivo o CoDi) y el inventario baja ahí.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { abrirCuentaConRenglones } from "@/lib/almacenCuentas";
import { formatearCentavos } from "@/lib/dinero";
import { formatearCantidad } from "@/lib/producto";
import { COLORES, encabezadosTienda, leerTienda, leerTiendaServidor, suscribirTienda } from "@/lib/tiendaActiva";

interface Pedido {
  id: string;
  numero: number;
  cliente: string;
  renglones: Array<{ producto_id: string; nombre: string; unidad: "kg" | "pieza"; precio_centavos: number; cantidad: number; importe_centavos: number }>;
  total_centavos: number;
  forma: "codi" | "al_recoger";
  estado: "nuevo" | "entregado" | "cancelado";
  pago: "al_recoger" | "esperando_pago" | "pagado" | "no_pagado";
  creado_en: string;
}

// Cada 5 s: un pedido nuevo debe aparecer sin que el vendedor toque nada.
const INTERVALO_MS = 5000;

const ETIQUETA_PAGO: Record<Pedido["pago"], { texto: string; clase: string }> = {
  pagado: { texto: "Pagado con CoDi", clase: "bg-green-600 text-white" },
  esperando_pago: { texto: "Esperando pago", clase: "bg-amber-200 text-amber-950" },
  al_recoger: { texto: "Paga al recoger", clase: "bg-gray-200 text-gray-900" },
  no_pagado: { texto: "Sin pago", clase: "bg-red-100 text-red-800" },
};

/** Propósito: hora corta de CDMX. */
function hora(iso: string): string {
  return new Date(iso).toLocaleTimeString("es-MX", { timeZone: "America/Mexico_City", hour: "numeric", minute: "2-digit" });
}

/** Propósito: pantalla de pedidos en línea del vendedor. */
export default function Pedidos() {
  const router = useRouter();
  const tienda = useSyncExternalStore(suscribirTienda, leerTienda, leerTiendaServidor);
  const tema = COLORES[tienda.color];
  const [pedidos, setPedidos] = useState<Pedido[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [vuelta, setVuelta] = useState(0);
  const [linkCopiado, setLinkCopiado] = useState(false);

  // Sondea los pedidos mientras la pantalla está abierta.
  useEffect(() => {
    let vigente = true;
    let reloj: ReturnType<typeof setTimeout> | undefined;
    async function cargar() {
      try {
        const r = await fetch(`/api/pedidos?tienda=${tienda.id}`, { cache: "no-store", headers: encabezadosTienda(tienda) });
        const datos = await r.json();
        if (!vigente) return;
        if (!r.ok) throw new Error(datos.error);
        setPedidos(datos.pedidos as Pedido[]);
        setError(null);
      } catch (e) {
        if (vigente) setError(e instanceof Error && e.message ? e.message : "Sin conexión.");
      }
      if (vigente) reloj = setTimeout(cargar, INTERVALO_MS);
    }
    void cargar();
    return () => {
      vigente = false;
      clearTimeout(reloj);
    };
  }, [tienda, vuelta]);

  // Propósito: marcar entregado o cancelado.
  async function marcar(p: Pedido, estado: "entregado" | "cancelado") {
    const r = await fetch(`/api/pedidos/${p.id}/estado`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...encabezadosTienda(tienda) },
      body: JSON.stringify({ tienda_id: tienda.id, estado }),
    });
    if (!r.ok) setError((await r.json().catch(() => ({}))).error ?? "No se pudo actualizar.");
    setVuelta((n) => n + 1);
  }

  // Propósito: pasar a la caja un pedido que se paga al recoger y cerrarlo aquí.
  async function cobrarEnCaja(p: Pedido) {
    abrirCuentaConRenglones(
      `#${p.numero} ${p.cliente}`,
      p.renglones.map((r) => ({
        productoId: r.producto_id,
        nombre: r.nombre,
        precioKgCentavos: r.precio_centavos,
        gramosCobrados: r.cantidad,
        gramosEntregados: r.cantidad,
        unidad: r.unidad,
      })),
    );
    await marcar(p, "entregado");
    router.push("/");
  }

  const linkPublico = typeof window === "undefined" ? "" : `${window.location.origin}/t/${tienda.id}`;
  const abiertos = pedidos?.filter((p) => p.estado === "nuevo") ?? [];
  const cerrados = pedidos?.filter((p) => p.estado !== "nuevo") ?? [];

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col gap-4 bg-white px-4 pb-8 pt-4 text-gray-900">
      <div className="flex items-center justify-between">
        <Link href="/" className="font-bold text-gray-700">← Vender</Link>
        <span className="text-sm font-bold tracking-widest text-gray-500">PEDIDOS</span>
      </div>
      <section className={`rounded-2xl ${tema.fuerte} px-5 py-4 text-white`}>
        <p className="text-sm font-semibold opacity-90">{tienda.nombre}</p>
        <h1 className="text-3xl font-black">Pedidos en línea</h1>
        <p className="mt-1 opacity-90">Comparte tu link: tus clientes piden hablando o tocando, y aquí te aparecen.</p>
        <button
          onClick={() => {
            void navigator.clipboard?.writeText(linkPublico).then(() => setLinkCopiado(true));
          }}
          className="mt-3 w-full rounded-xl bg-white py-3 font-black text-gray-900"
        >
          {linkCopiado ? "✓ Link copiado" : "Copiar link para clientes"}
        </button>
        <Link href={`/t/${tienda.id}`} className="mt-2 block text-center text-sm font-bold underline">
          Ver como cliente
        </Link>
      </section>

      {error && <p className="font-semibold text-red-700">{error}</p>}
      {!pedidos && !error && <p className="text-gray-500">Cargando…</p>}
      {pedidos && abiertos.length === 0 && <p className="text-lg text-gray-500">No hay pedidos pendientes.</p>}

      {abiertos.map((p) => (
        <article key={p.id} className="rounded-2xl border-2 border-gray-900 p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-3xl font-black tabular-nums">#{p.numero}</p>
              <p className="font-bold">
                {p.cliente} · {hora(p.creado_en)}
              </p>
            </div>
            <span className={`rounded-full px-3 py-1 text-sm font-black ${ETIQUETA_PAGO[p.pago].clase}`}>{ETIQUETA_PAGO[p.pago].texto}</span>
          </div>
          <ul className="my-3">
            {p.renglones.map((r) => (
              <li key={r.producto_id} className="flex justify-between border-b border-gray-100 py-1 text-lg">
                <span>
                  <strong>{formatearCantidad(r.cantidad, r.unidad)}</strong> {r.nombre}
                </span>
                <span className="tabular-nums text-gray-600">{formatearCentavos(r.importe_centavos)}</span>
              </li>
            ))}
          </ul>
          <p className="mb-3 text-right text-xl font-black tabular-nums">{formatearCentavos(p.total_centavos)}</p>
          <div className="flex gap-2">
            {p.pago === "al_recoger" ? (
              <button onClick={() => void cobrarEnCaja(p)} className={`flex-1 rounded-xl ${tema.fuerte} py-3 font-black text-white`}>
                Cobrar en caja
              </button>
            ) : (
              <button
                onClick={() => void marcar(p, "entregado")}
                disabled={p.pago !== "pagado"}
                className={`flex-1 rounded-xl ${tema.fuerte} py-3 font-black text-white disabled:opacity-40`}
              >
                Entregado
              </button>
            )}
            <button onClick={() => void marcar(p, "cancelado")} className="rounded-xl px-4 font-bold text-red-700">
              Cancelar
            </button>
          </div>
        </article>
      ))}

      {cerrados.length > 0 && (
        <section>
          <h2 className="mb-2 font-black text-gray-600">Cerrados</h2>
          {cerrados.map((p) => (
            <p key={p.id} className="flex justify-between border-b border-gray-100 py-2 text-gray-600">
              <span>
                #{p.numero} {p.cliente} · {p.estado === "entregado" ? "Entregado" : "Cancelado"}
              </span>
              <span className="tabular-nums">{formatearCentavos(p.total_centavos)}</span>
            </p>
          ))}
        </section>
      )}
    </main>
  );
}
