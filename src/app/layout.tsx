import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AlPeso",
  description: "Cuenta rápida por peso y cobro con CoDi para tianguis y recauderías.",
};

// Sin zoom: en un puesto se toca rápido y con la mano ocupada; un doble toque
// que agranda la pantalla estorba más de lo que ayuda.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es-MX" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
