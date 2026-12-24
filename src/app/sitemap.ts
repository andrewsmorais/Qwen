import type { MetadataRoute } from "next";
import { GUIAS, caminhoDoGuia } from "@/lib/seo/guias";
import { SITE, dataDaPagina } from "@/lib/seo/site";

/** `/sitemap.xml` — as páginas públicas, com a data da última mudança de conteúdo. */
export default function sitemap(): MetadataRoute.Sitemap {
  const paginas: MetadataRoute.Sitemap = SITE.paginas.map((p) => ({
    // A home sem barra no fim: é como o Next imprime o canonical dela.
    url: `${SITE.url}${p.caminho === "/" ? "" : p.caminho}`,
    lastModified: dataDaPagina(p.caminho),
    changeFrequency: p.caminho === "/" ? "weekly" : "monthly",
    priority: p.caminho === "/" ? 1 : p.caminho === "/sobre-nos" || p.caminho === "/contato" ? 0.6 : 0.3,
  }));
  const guias: MetadataRoute.Sitemap = GUIAS.map((g) => ({
    url: `${SITE.url}${caminhoDoGuia(g.slug)}`,
    lastModified: g.atualizadoEm,
    changeFrequency: "monthly",
    priority: 0.8,
  }));
  return [...paginas, ...guias];
}
