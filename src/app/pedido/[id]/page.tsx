import type { Metadata } from "next";
import { Suspense } from "react";
import SeguimientoPedido from "@/components/tienda/SeguimientoPedido";

// noindex: el link de un pedido es privado del cliente aunque alguien lo publique.
export const metadata: Metadata = { title: "Tu pedido — AlPeso", robots: { index: false, follow: false } };

// Propósito: leer el id de la URL dentro de Suspense (la página no se puede prerenderizar).
async function Contenido({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SeguimientoPedido pedidoId={id} />;
}

/** Propósito: ruta /pedido/:id, seguimiento y pago del pedido del cliente. */
export default function PaginaPedido({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<main className="p-6 text-gray-500">Cargando tu pedido…</main>}>
      <Contenido params={params} />
    </Suspense>
  );
}
