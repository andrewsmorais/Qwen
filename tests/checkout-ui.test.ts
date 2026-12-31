import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PLANOS, type Plano, type Ciclo } from "../src/lib/planos";
import { CheckoutModal } from "../src/components/checkout/CheckoutModal";
import { PixParaPagar, pixDaResposta } from "../src/components/checkout/PixParaPagar";
import { Pricing } from "../src/components/Pricing";

vi.mock("@/lib/supabase", () => ({
  createSupabaseClient: () => {
    throw new Error("Consulta de sessão proibida durante renderização");
  },
}));

afterEach(() => vi.unstubAllGlobals());

const modal = (planType: Plano, billingCycle: Ciclo) => {
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("Rede proibida neste teste"); }));
  return renderToStaticMarkup(createElement(CheckoutModal, {
    isOpen: true, onClose: () => {}, planType, billingCycle,
  }));
};

describe("o valor informado é o do plano e do ciclo (preço por plano)", () => {
  it.each([
    ["essencial", "monthly", "R$\u00a089,90"],
    ["essencial", "quarterly", "R$\u00a0242,73"],
    ["essencial", "yearly", "R$\u00a0863,04"],
    ["impulso", "monthly", "R$\u00a0149,90"],
    ["impulso", "quarterly", "R$\u00a0404,73"],
    ["impulso", "yearly", "R$\u00a01.439,04"],
  ] as const)("%s %s mostra o valor do plano, sem quantidade de atendentes", (plano, ciclo, total) => {
    const html = modal(plano, ciclo);
    expect(html).toContain(total);
    expect(html).toContain(`Plano ${PLANOS[plano].name}: ${total}`);
    expect(html).not.toContain('id="checkout-attendants"');
    expect(html).not.toContain("atendentes");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("débito permanece visível e indisponível para assinatura", () => {
    const html = modal("impulso", "monthly");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>[\s\S]*?Débito[\s\S]*?Indisponível para assinaturas[\s\S]*?<\/button>/);
  });

  it("cards mensais: preço por plano, os números de cada plano e os três pelo checkout", () => {
    const html = renderToStaticMarkup(createElement(Pricing));
    for (const total of ["89,90", "149,90", "349,90"]) expect(html).toContain(total);
    for (const numero of [
      "2 números de WhatsApp", "1 agente de IA", "1 chatbot", "CRM com 2 funis",
      "4 números de WhatsApp", "2 agentes de IA", "2 chatbots", "CRM com 4 funis",
      "6 números de WhatsApp", "3 agentes de IA", "3 chatbots", "CRM com 6 funis",
      "Cobrados à parte",
      "2 usuários na equipe", "4 usuários na equipe", "6 usuários na equipe",
    ]) expect(html).toContain(numero);
    // Cada card mostra só o que acrescenta: nenhum item repetido entre eles.
    const [essencial, impulso, escala] = html.split('data-plano="').slice(1);
    expect(essencial).not.toContain("Tudo do");
    expect(impulso).toContain("Tudo do Essencial, mais:");
    expect(escala).toContain("Tudo do Impulso, mais:");
    expect(impulso).not.toContain("Caixa de entrada");
    expect(escala).not.toContain("Follow-up automático");
    for (const fora of ["Marca própria", "banco de dados", "Atendimento prioritário"])
      expect(html).not.toContain(fora);
    // O Escala agora vai ao checkout como os outros: nada de "a partir de" nem contato.
    expect(html).not.toContain("a partir de");
    expect(html).not.toContain("Falar com especialista");
    expect(html).not.toContain('href="/contato"');
    expect(html).not.toContain("atendente/mês");
  });
});

describe("Pix: a janela mostra o que pagar (auditoria run-11, PG-4)", () => {
  const tela = (dados: Record<string, unknown>) =>
    renderToStaticMarkup(createElement(PixParaPagar, {
      pix: pixDaResposta(dados), valor: "R$ 89,90", entrarNoCrm: "https://crm.example/login",
    }));
  it("QR code, copia e cola, aviso do e-mail e a saída para o CRM", () => {
    const html = tela({ payment_id: "pay_1", pixPayload: "000201pix", pixLink: null });
    expect(html).toContain("<svg");
    expect(html).toMatch(/<textarea[^>]*>000201pix<\/textarea>/);
    expect(html).toContain("Copiar código do Pix");
    expect(html).toContain("também vai para o seu e-mail");
    expect(html).toContain('href="https://crm.example/login"');
  });
  it("sem o código, leva à fatura; sem nada, manda ao CRM e não repete a compra", () => {
    expect(tela({ pixLink: "https://www.asaas.com/i/1" })).toContain('href="https://www.asaas.com/i/1"');
    const nada = tela({});
    expect(nada).toContain("Não faça a compra de novo");
    expect(nada).not.toContain("Esperando o pagamento");
  });
  it("só consulta cobrança de verdade", () => {
    expect(pixDaResposta({ payment_id: "sub_1" }).paymentId).toBeNull();
    expect(pixDaResposta({ payment_id: "pay_1" }).paymentId).toBe("pay_1");
  });
});
