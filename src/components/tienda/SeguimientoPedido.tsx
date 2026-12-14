"use client";

// Lo que ve el cliente después de pedir: su número de pedido y, si eligió
// CoDi, el QR para pagar. Si el pago llegó lo dice el servidor (webhook o
// consulta a Pey), nunca esta pantalla.

import QRCode from "qrcode";
import Link from "next/link";
import { useEffect, useState } from "react";
import { formatearCentavos } from "@/lib/dinero";
import { formatearCantidad } from "@/lib/producto";
import { COLORES, type ColorTienda } from "@/lib/tiendaActiva";

interface Pedido {
  id: string;
  numero: number;
  cliente: string;
  renglones: Array<{ producto_id: string; nombre: string; unidad: "kg" | "pieza"; cantidad: number; importe_centavos: number }>;
  total_centavos: number;
  forma: "codi" | "al_recoger";
  estado: "nuevo" | "entregado" | "cancelado";
  pago: "al_recoger" | "esperando_pago" | "pagado" | "no_pagado";
  tienda_id: string;
  tienda: string;
  color: ColorTienda;
  cobro_id: string | null;
}

const INTERVALO_MS = 3000;

/** Propósito: seguimiento y pago de un pedido en línea. */
export default function SeguimientoPedido({ pedidoId }: { pedidoId: string }) {
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  // Si el pago va por CoDi push: final del celular al que se mandó (no hay QR).
  const [pushA, setPushA] = useState<string | null>(null);

  // Pregunta por el pedido y, si espera pago CoDi, por su cobro (eso también
  // hace que el servidor consulte a Pey si el webhook no ha llegado).
  useEffect(() => {
    let vigente = true;
    let reloj: ReturnType<typeof setTimeout> | undefined;
    async function revisar() {
      try {
        const r = await fetch(`/api/pedidos/${pedidoId}`, { cache: "no-store" });
        const datos = await r.json();
        if (!vigente) return;
        if (!r.ok) throw new Error(datos.error);
        let actual = datos as Pedido;
        if (actual.pago === "esperando_pago" && actual.cobro_id) {
          const c = await fetch(`/api/cobros/${actual.cobro_id}`, { cache: "no-store" }).then((x) => x.json());
          if (!vigente) return;
          if (c.estado === "pagada") actual = { ...actual, pago: "pagado" };
          if (c.qr_string) setQr((previo) => previo ?? c.qr_string);
          if (c.tipo === "push") setPushA(c.celular_final ?? "");
        }
        setPedido(actual);
        setError(null);
        const sigue = actual.estado === "nuevo" && (actual.pago === "esperando_pago" || actual.pago === "pagado" || actual.pago === "al_recoger");
        if (sigue) reloj = setTimeout(revisar, INTERVALO_MS);
      } catch (e) {
        if (!vigente) return;
        setError(e instanceof Error && e.message ? e.message : "Sin conexión. Reintentando…");
        reloj = setTimeout(revisar, INTERVALO_MS * 2);
      }
    }
    void revisar();
    return () => {
      vigente = false;
      clearTimeout(reloj);
    };
  }, [pedidoId]);

  const [qrImagen, setQrImagen] = useState<string | null>(null);
  useEffect(() => {
    if (!qr) return;
    QRCode.toDataURL(qr, { errorCorrectionLevel: "M", margin: 4, width: 640 }).then(setQrImagen, () => setQrImagen(null));
  }, [qr]);

  if (!pedido) return <main className="p-6 text-lg text-gray-500">{error ?? "Cargando tu pedido…"}</main>;
  const tema = COLORES[pedido.color] ?? COLORES.emerald;
  const pagado = pedido.pago === "pagado";

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col gap-4 bg-white px-4 pb-8 pt-4 text-gray-900">
      <section className={`rounded-3xl px-5 py-6 text-center text-white ${pagado ? "bg-green-600" : pedido.pago === "no_pagado" || pedido.estado === "cancelado" ? "bg-red-600" : tema.fuerte}`}>
        <p className="text-lg font-semibold opacity-90">{pedido.tienda}</p>
        <p className="text-2xl font-bold">Pedido</p>
        <p className="text-8xl font-black tabular-nums">{pedido.numero}</p>
        <p className="mt-2 text-xl font-bold">
          {pedido.estado === "entregado"
            ? "Entregado. ¡Gracias!"
            : pedido.estado === "cancelado"
              ? "El puesto canceló este pedido"
              : pagado
                ? `Pagado ${formatearCentavos(pedido.total_centavos)} ✓ Muestra este número en el puesto`
                : pedido.pago === "no_pagado"
                  ? "El cobro venció sin pago"
                  : pedido.pago === "al_recoger"
                    ? `Pagas ${formatearCentavos(pedido.total_centavos)} al recoger`
                    : "Falta pagar"}
        </p>
      </section>

      {pedido.pago === "esperando_pago" && pushA !== null && (
        <section className="flex flex-col items-center gap-3 rounded-3xl border-2 border-gray-200 p-6 text-center">
          <span className="text-6xl">📲</span>
          <p className="text-xl font-black">Revisa la notificación de tu banco</p>
          <p className="text-gray-600">
            Te mandamos el cobro de {formatearCentavos(pedido.total_centavos)} por CoDi a tu celular ••••{pushA}. Ábrela y
            toca Pagar.
          </p>
          <p className="text-sm text-gray-500">
            ¿No te llegó? Tu banco debe tener tu celular registrado en CoDi. Esta pantalla cambia sola cuando llega tu pago.
          </p>
        </section>
      )}

      {pedido.pago === "esperando_pago" && pushA === null && (
        <section className="flex flex-col items-center gap-3 rounded-3xl border-2 border-gray-200 p-4 text-center">
          <p className="text-xl font-black">Paga {formatearCentavos(pedido.total_centavos)} con CoDi</p>
          {qrImagen ? (
            // eslint-disable-next-line @next/next/no-img-element -- QR generado en el navegador, no es imagen del servidor
            <img src={qrImagen} alt="QR CoDi para pagar el pedido" className="w-full max-w-xs" />
          ) : (
            <p className="text-gray-500">Generando QR…</p>
          )}
          <p className="text-gray-600">
            Escanéalo con la app de tu banco (desde otro celular, o guarda la imagen si tu app permite abrir QR de la galería).
          </p>
          {qrImagen && (
            <a href={qrImagen} download={`pedido-${pedido.numero}.png`} className="font-bold underline">
              Guardar QR
            </a>
          )}
          <p className="text-sm text-gray-500">Esta pantalla cambia sola cuando llega tu pago.</p>
        </section>
      )}

      <section className="flex flex-col gap-1">
        <h2 className="text-lg font-black">{pedido.cliente}, tu pedido:</h2>
        {pedido.renglones.map((r) => (
          <p key={r.producto_id} className="flex justify-between border-b border-gray-100 py-1">
            <span>
              {r.nombre} · {formatearCantidad(r.cantidad, r.unidad)}
            </span>
            <span className="tabular-nums">{formatearCentavos(r.importe_centavos)}</span>
          </p>
        ))}
        <p className="flex justify-between pt-1 text-xl font-black">
          <span>Total</span>
          <span className="tabular-nums">{formatearCentavos(pedido.total_centavos)}</span>
        </p>
      </section>

      {error && <p className="text-sm text-gray-500">{error}</p>}
      <Link href={`/t/${pedido.tienda_id}`} className="text-center font-bold underline">
        Hacer otro pedido
      </Link>
    </main>
  );
}
