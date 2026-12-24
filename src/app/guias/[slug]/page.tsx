import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Header } from "@/components/Header";
import { GUIAS, caminhoDoGuia, guiaPorSlug, type Bloco } from "@/lib/seo/guias";
import { SITE, jsonLdDoGuia, jsonLdSeguro, metadadosDoGuia } from "@/lib/seo/site";
import { linkDoWhatsapp } from "@/lib/urls";

type Props = { params: Promise<{ slug: string }> };

/** Só existem os guias da lista: qualquer outro endereço responde 404. */
export const dynamicParams = false;
export function generateStaticParams() {
  return GUIAS.map((g) => ({ slug: g.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const guia = guiaPorSlug((await params).slug);
  return guia ? metadadosDoGuia(guia) : {};
}

const data = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });

function Conteudo({ bloco }: { bloco: Bloco }) {
  if (bloco.tipo === "texto") return <p>{bloco.texto}</p>;
  if (bloco.tipo === "lista") {
    const Lista = bloco.numerada ? "ol" : "ul";
    return (
      <Lista className={`${bloco.numerada ? "list-decimal" : "list-disc"} space-y-2 pl-6`}>
        {bloco.itens.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </Lista>
    );
  }
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200" tabIndex={0} role="region" aria-label="Tabela comparativa">
      <table className="w-full text-left text-sm leading-snug md:text-base md:leading-normal">
        <thead className="bg-slate-50 text-slate-900">
          <tr>
            {bloco.colunas.map((c, i) =>
              c ? (
                <th key={c} scope="col" className="px-3 py-3 md:px-4 font-semibold">{c}</th>
              ) : (
                <td key={i} className="px-3 py-3 md:px-4" />
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {bloco.linhas.map(([primeira, ...resto]) => (
            <tr key={primeira} className="border-t border-slate-200 align-top">
              <th scope="row" className="px-3 py-3 md:px-4 font-medium text-slate-900">{primeira}</th>
              {resto.map((celula, i) => (
                <td key={i} className="px-3 py-3 md:px-4">{celula}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function GuiaPage({ params }: Props) {
  const guia = guiaPorSlug((await params).slug);
  if (!guia) notFound();
  const outros = GUIAS.filter((g) => g.slug !== guia.slug);

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdSeguro(jsonLdDoGuia(guia)) }} />
      <Header />
      <main className="min-h-screen bg-white px-6 pb-20 pt-32 font-sans text-slate-700">
        <article className="mx-auto max-w-3xl text-lg leading-relaxed">
          <nav aria-label="Você está em" className="mb-6 text-sm text-slate-500">
            <Link href="/" className="text-indigo-600 underline underline-offset-4 hover:text-indigo-700">Início</Link>
            {" › "}
            <span>{guia.nomeCurto}</span>
          </nav>

          <h1 className="mb-4 text-3xl font-bold leading-tight tracking-tight text-slate-900 md:text-5xl">{guia.titulo}</h1>
          <p className="mb-8 text-sm text-slate-500">
            Por <Link href="/sobre-nos" className="underline underline-offset-4 hover:text-slate-700">equipe do {SITE.nome}</Link>
            {" · Atualizado em "}
            <time dateTime={guia.atualizadoEm}>{data(guia.atualizadoEm)}</time>
          </p>

          <p className="mb-12 rounded-2xl bg-indigo-50 p-6 text-slate-800">{guia.resposta}</p>

          {guia.secoes.map((s) => (
            <section key={s.titulo} className="mb-12 space-y-4">
              <h2 className="text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">{s.titulo}</h2>
              {s.blocos.map((b, i) => (
                <Conteudo key={i} bloco={b} />
              ))}
            </section>
          ))}

          <section className="mb-12 space-y-6">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">Perguntas frequentes</h2>
            {guia.perguntas.map((p) => (
              <div key={p.q}>
                <h3 className="mb-1 text-xl font-semibold text-slate-900">{p.q}</h3>
                <p>{p.a}</p>
              </div>
            ))}
          </section>

          <aside className="mb-12 rounded-2xl bg-[#1e1b4b] p-8 text-indigo-100">
            <p className="mb-2 text-2xl font-bold text-white">Teste no seu WhatsApp por 7 dias</p>
            <p className="mb-6 text-base">
              O teste grátis é no cartão de crédito, sem cobrança durante os 7 dias. Você também pode conversar antes com o nosso agente de IA.
            </p>
            <div className="flex flex-wrap gap-3 text-base font-semibold">
              <Link href="/#precos" className="rounded-full bg-white px-6 py-3 text-indigo-700 hover:bg-indigo-50">Ver planos e preços</Link>
              <a
                href={linkDoWhatsapp("Olá! Quero testar o agente de IA do ChatAI Online.")}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full border border-white/40 px-6 py-3 text-white hover:bg-white/10"
              >
                Testar o agente de IA
              </a>
            </div>
          </aside>

          {guia.fontes && (
            <section className="mb-12 text-base">
              <h2 className="mb-3 text-xl font-bold text-slate-900">Fontes</h2>
              <ul className="list-disc space-y-1 pl-6">
                {guia.fontes.map((f) => (
                  <li key={f.url}>
                    <a href={f.url} target="_blank" rel="noopener noreferrer" className="text-indigo-600 underline underline-offset-4 hover:text-indigo-700">{f.nome}</a>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <nav aria-label="Outros guias" className="border-t border-slate-200 pt-8 text-base">
            <p className="mb-3 font-semibold text-slate-900">Leia também</p>
            <ul className="space-y-2">
              {outros.map((g) => (
                <li key={g.slug}>
                  <Link href={caminhoDoGuia(g.slug)} className="text-indigo-600 underline underline-offset-4 hover:text-indigo-700">{g.titulo}</Link>
                </li>
              ))}
            </ul>
          </nav>
        </article>
      </main>
    </>
  );
}
