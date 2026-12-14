import type { Metadata } from "next";
import { Suspense } from "react";
import TiendaPublica from "@/components/tienda/TiendaPublica";

export const metadata: Metadata = { title: "Pide en línea — AlPeso" };

// Propósito: leer el id de la URL dentro de Suspense para que el resto de la página se sirva al instante.
async function Contenido({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TiendaPublica tiendaId={id} />;
}

/** Propósito: ruta /t/:id, el link público de una tienda para que los clientes pidan. */
export default function PaginaTiendaPublica({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<main className="p-6 text-gray-500">Cargando la tienda…</main>}>
      <Contenido params={params} />
    </Suspense>
  );
}
