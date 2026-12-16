import type { Metadata } from "next";
import Demo from "@/components/landing/Demo";

export const metadata: Metadata = {
  title: "Demo de AlPeso — video y recorrido",
  description: "Video con un cobro CoDi real vía Pey y recorrido guiado de AlPeso: cobro por peso con pilón, aviso de pago sin sonido y tienda en línea por voz.",
};

/** Propósito: ruta /demo; primero el video con el cobro real (lo que pide el jurado) y debajo la demo guiada. */
export default function PaginaDemo() {
  return (
    <>
      <section className="bg-gray-950 px-4 py-8 text-white">
        <div className="mx-auto flex max-w-3xl flex-col gap-3">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-400">Video · cobro CoDi real</p>
          <h1 className="text-3xl font-black leading-tight">AlPeso en uso: de crear la tienda a cobrar con CoDi</h1>
          <p className="text-gray-300">Grabado en producción con un pago real vía la API de Pey. Debajo está la demo guiada.</p>
          {/* preload="metadata": el video pesa 15 MB; que se descargue solo si lo reproducen. */}
          <video src="/video-demo.mp4" controls playsInline preload="metadata" className="mx-auto max-h-[80vh] w-full rounded-2xl bg-black" />
        </div>
      </section>
      <Demo />
    </>
  );
}
