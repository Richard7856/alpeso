import type { Metadata, Viewport } from "next";
import "./globals.css";

const DESCRIPCION =
  "Cuenta rápida por peso y cobro con CoDi sin comisión para tianguis, mercados y recauderías: varios clientes a la vez, pilón anotado y aviso de pago sin sonido.";

// metadataBase convierte las rutas de imágenes en URLs completas: WhatsApp y Google
// ignoran una og:image relativa.
export const metadata: Metadata = {
  metadataBase: new URL("https://alpeso.vercel.app"),
  title: "AlPeso",
  description: DESCRIPCION,
  applicationName: "AlPeso",
  keywords: ["CoDi", "cobro por peso", "tianguis", "recaudería", "mercado", "punto de venta", "pilón", "báscula", "Pey", "cobro sin comisión"],
  openGraph: {
    type: "website",
    locale: "es_MX",
    siteName: "AlPeso",
    title: "AlPeso — Pesa. Cobra. Siente el pago.",
    description: DESCRIPCION,
  },
  twitter: { card: "summary_large_image", title: "AlPeso — Pesa. Cobra. Siente el pago.", description: DESCRIPCION },
};

// Sin zoom: en un puesto se toca rápido y con la mano ocupada; un doble toque
// que agranda la pantalla estorba más de lo que ayuda.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#10b981",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es-MX" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
