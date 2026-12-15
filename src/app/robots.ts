import type { MetadataRoute } from "next";

const SITIO = "https://alpeso.vercel.app";

/** Propósito: dejar que los buscadores lean la presentación y no las pantallas de trabajo del vendedor. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Pedidos, corte y ventas muestran datos de una tienda: no aportan a la búsqueda
      // y un pedido con su link no debe aparecer en Google.
      disallow: ["/api/", "/pedido/", "/pedidos", "/mi-tienda", "/corte", "/ventas", "/catalogo"],
    },
    sitemap: `${SITIO}/sitemap.xml`,
  };
}
