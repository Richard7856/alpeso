import type { MetadataRoute } from "next";

const SITIO = "https://alpeso.vercel.app";

/** Propósito: decirle a los buscadores cuáles son las páginas públicas que sí vale la pena mostrar. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITIO}/idea`, changeFrequency: "weekly", priority: 1 },
    { url: `${SITIO}/demo`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${SITIO}/crear`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${SITIO}/`, changeFrequency: "monthly", priority: 0.5 },
  ];
}
