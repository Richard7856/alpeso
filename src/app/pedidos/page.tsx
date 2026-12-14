import type { Metadata } from "next";
import Pedidos from "@/components/tienda/Pedidos";

export const metadata: Metadata = { title: "Pedidos — AlPeso" };

/** Propósito: ruta /pedidos, pedidos en línea de la tienda para el vendedor. */
export default function PaginaPedidos() {
  return <Pedidos />;
}
