import type { MetadataRoute } from "next";

/** Propósito: que "Agregar a pantalla de inicio" en Android abra AlPeso como app, con su nombre e ícono. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "AlPeso — cobro por peso con CoDi",
    short_name: "AlPeso",
    description: "Cuenta rápida por peso y cobro con CoDi para tianguis y recauderías.",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#10b981",
    lang: "es-MX",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
