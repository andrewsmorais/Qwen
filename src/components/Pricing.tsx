"use client";

import { useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { PLANOS, selecionarPlano, type Plano, type Ciclo } from "@/lib/planos";
import { CARDS, EXTRAS_A_PARTE } from "@/lib/oferta";
import { TesteONossoAgente } from "./TesteONossoAgente";

/**
 * Cards de planos — a MESMA promessa que o CRM libera
 * (`lib/billing/catalogo.ts` no DeskcommCRM). Os quatro números em destaque
 * de cada card são o limite que o CRM conta e barra: mudar aqui sem mudar lá
 * vende uma coisa e entrega outra.
 */
/**
 * O checkout só é baixado quando a pessoa clica num plano: ele é o pedaço mais
 * pesado da página, e carregá-lo para todo visitante atrasava o celular.
 */
const CheckoutModal = dynamic(
  () => import("./checkout/CheckoutModal").then((m) => m.CheckoutModal),
  { ssr: false },
);

type Period = "mensal" | "trimestral" | "anual";
const periodos: Record<Period, { ciclo: Ciclo; meses: number; nome: string }> =
  {
    mensal: { ciclo: "monthly", meses: 1, nome: "mês" },
    trimestral: { ciclo: "quarterly", meses: 3, nome: "trimestre" },
    anual: { ciclo: "yearly", meses: 12, nome: "ano" },
  };
const reais = (valor: number) =>
  valor.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const moeda = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const UUID_RX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Cada card mostra só o que ACRESCENTA ao anterior ("Tudo do Essencial,
 * mais:"), para não repetir item e os cards não ficarem gigantes (decisão do
 * dono, 25/12/2026).
 */
function ItemDoPlano({
  texto,
  negrito = false,
}: {
  texto: string;
  negrito?: boolean;
}) {
  return (
    <li
      className={`flex gap-2.5 py-1.5 text-[14.5px] leading-snug ${
        negrito ? "font-semibold text-white" : "text-[#dcd9f0]"
      }`}
    >
      <span
        aria-hidden
        className="w-3.5 flex-none text-center font-bold text-[#a07bff]"
      >
        ✓
      </span>
      <span>{texto}</span>
    </li>
  );
}

export function Pricing() {
  const [period, setPeriod] = useState<Period>("mensal");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<Plano>("impulso");
  const [organizationId, setOrganizationId] = useState<string | null>(null);

  const botaoDoPeriodo = (p: Period, rotulo: React.ReactNode) => (
    <button
      type="button"
      onClick={() => setPeriod(p)}
      className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition-all duration-300 sm:px-6 sm:py-2.5 sm:text-sm ${
        period === p
          ? "bg-[#7c4dff] text-white shadow-md"
          : "text-[#a7a3c7] hover:text-white"
      }`}
    >
      {rotulo}
    </button>
  );

  return (
    <section
      className="relative bg-[#0d0b1f] bg-[radial-gradient(1200px_600px_at_50%_-10%,#2a1f63_0%,#0d0b1f_60%)] py-24 text-[#ecebf7]"
      id="precos"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <TesteONossoAgente />
        <div className="mb-14 text-center">
          <h2 className="mb-8 text-3xl font-bold tracking-tight text-white md:text-5xl">
            Planos para transformar{" "}
            <br />
            conversas em crescimento
          </h2>

          <div className="inline-flex items-center justify-center gap-1 rounded-full border border-[#2c2752] bg-[#17142e] p-1.5">
            {botaoDoPeriodo("mensal", "Mensal")}
            {botaoDoPeriodo(
              "trimestral",
              <>
                Trimestral
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-400 sm:text-[10px]">
                  -10%
                </span>
              </>,
            )}
            {botaoDoPeriodo(
              "anual",
              <>
                Anual
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-400 sm:text-[10px]">
                  -20%
                </span>
              </>,
            )}
          </div>
        </div>

        <div className="mx-auto grid max-w-6xl gap-5 lg:grid-cols-3">
          {CARDS.map((card) => {
            const periodo = periodos[period];
            const selecao = selecionarPlano(card.slug, periodo.ciclo);
            const sobConsulta = selecao.plano.sob_consulta;
            // O Escala mostra sempre o "a partir de" mensal: o valor final é
            // da proposta, não do ciclo escolhido aqui.
            const precoDoMes = sobConsulta
              ? PLANOS[card.slug].price_monthly / 100
              : selecao.cycleCents / 100 / periodo.meses;
            const cheioNoCiclo =
              (PLANOS[card.slug].price_monthly / 100) * periodo.meses;
            const economia = cheioNoCiclo - selecao.value;

            return (
              <div
                key={card.slug}
                data-plano={card.slug}
                className={`flex flex-col rounded-[18px] bg-gradient-to-b from-[#1d1940] to-[#17142e] p-7 text-left ${
                  card.destaque
                    ? "border-[1.5px] border-[#a07bff] shadow-[0_0_0_4px_rgba(124,77,255,0.12)]"
                    : "border border-[#2c2752]"
                }`}
              >
                <h3 className="text-3xl font-medium text-white">
                  {selecao.plano.name}
                </h3>
                <p className="mt-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#a07bff]">
                  {card.tag}
                </p>
                <p className="mb-5 mt-3.5 min-h-[46px] text-[15px] leading-relaxed text-[#a7a3c7] lg:min-h-[72px]">
                  {card.descricao}
                </p>

                {sobConsulta ? (
                  <p className="text-sm text-[#a7a3c7]">a partir de</p>
                ) : null}
                <div className="flex items-baseline gap-1.5">
                  <span className="text-lg font-semibold">R$</span>
                  <span className="text-[46px] font-bold leading-none tracking-tight text-white">
                    {reais(precoDoMes)}
                  </span>
                  <span className="text-sm text-[#a7a3c7]">/mês</span>
                </div>

                <div className="mb-5 mt-2 min-h-[44px] border-b border-[#2c2752] pb-3.5 text-[13px] text-[#a7a3c7]">
                  {sobConsulta ? (
                    "Proposta sob medida para a sua operação"
                  ) : period === "mensal" ? (
                    "7 dias grátis no cartão"
                  ) : (
                    <span className="flex flex-col gap-1.5">
                      <span>
                        7 dias grátis no cartão · cobrado{" "}
                        {moeda.format(selecao.value)}{" "}
                        por {periodo.nome}
                      </span>
                      <span className="w-fit rounded-full border border-emerald-500/30 bg-emerald-900/40 px-2.5 py-0.5 text-xs font-semibold text-emerald-400">
                        Economize {moeda.format(economia)} por {periodo.nome}
                      </span>
                    </span>
                  )}
                </div>

                {sobConsulta ? (
                  <Link
                    href="/contato"
                    className="block rounded-full bg-gradient-to-r from-[#6a3dff] to-[#8b5cff] py-3.5 text-center text-[17px] font-bold text-white transition-opacity hover:opacity-90"
                  >
                    Falar com especialista
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      const orgParam = new URLSearchParams(
                        window.location.search,
                      ).get("org_id");
                      // A URL indica o destino; o servidor ainda exige sessão e vínculo.
                      setOrganizationId(
                        orgParam && UUID_RX.test(orgParam) ? orgParam : null,
                      );
                      setSelectedPlan(card.slug);
                      setIsModalOpen(true);
                    }}
                    className={`block w-full rounded-full py-3.5 text-center text-[17px] font-bold transition-opacity hover:opacity-90 ${
                      card.destaque
                        ? "bg-[#eeeaf9] text-[#1b1638]"
                        : "bg-gradient-to-r from-[#6a3dff] to-[#8b5cff] text-white"
                    }`}
                  >
                    Começar teste grátis
                  </button>
                )}

                <p className="mb-3 mt-6 text-[11.5px] font-semibold uppercase tracking-[0.12em] text-[#a7a3c7]">
                  {card.rotuloDaLista}
                </p>
                <ul className="space-y-0">
                  {card.principais.map((item) => (
                    <ItemDoPlano key={item} texto={item} negrito />
                  ))}
                  {card.recursos.map((item) => (
                    <ItemDoPlano key={item} texto={item} />
                  ))}
                </ul>

                {/* Ocupa o que sobra do card: os três terminam alinhados, sem buraco. */}
                <div className="mt-6 flex flex-1 flex-col justify-center rounded-2xl border border-[#3a3370] bg-[#7c4dff]/10 p-5">
                  {card.vezes ? (
                    <div className="mb-5 border-b border-[#3a3370] pb-5 text-center">
                      <p className="text-5xl font-bold tracking-tight text-white">
                        {card.vezes}
                      </p>
                      <p className="mt-2 text-sm leading-snug text-[#dcd9f0]">
                        a capacidade do Essencial em números, agentes, chatbots,
                        funis e usuários
                      </p>
                    </div>
                  ) : null}
                  <p className="mb-2 text-[11.5px] font-semibold uppercase tracking-[0.12em] text-[#a07bff]">
                    Ideal para
                  </p>
                  {card.idealPara.map((texto) => (
                    <p
                      key={texto}
                      className="py-1 text-[14.5px] leading-snug text-[#dcd9f0]"
                    >
                      {texto}
                    </p>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        <p className="mx-auto mt-10 max-w-2xl text-center text-sm text-[#a7a3c7]">
          Todos os planos incluem{" "}
          <strong className="text-white">7 dias de teste grátis</strong> no
          cartão de crédito, sem cobrança durante o teste.
          Uso de IA sem limite. Cancele quando quiser. Sem taxa de setup.
        </p>
        <p
          className="mx-auto mt-3 max-w-2xl text-center text-xs text-[#a7a3c7]"
          data-extras
        >
          Cobrados à parte, se você precisar: {EXTRAS_A_PARTE.join(", ")}.
        </p>
      </div>

      {isModalOpen && (
        <CheckoutModal
          key={`${selectedPlan}:${period}`}
          isOpen
          onClose={() => setIsModalOpen(false)}
          organizationId={organizationId}
          planType={selectedPlan}
          billingCycle={periodos[period].ciclo}
        />
      )}
    </section>
  );
}
