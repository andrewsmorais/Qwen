/**
 * Teste grátis: UM por empresa (decisão de 11/11/2026).
 *
 * Os termos da Umbler Talk dão 7 dias a quem se cadastra e reservam o direito de
 * recusar recadastro; no CRM o CPF/CNPJ deixou de ser único (uma empresa pode
 * ter mais de uma conta, migration 0507 do CRM), então o documento passa a
 * decidir só o teste: quem já contratou com este documento (ou já teve uma
 * assinatura nesta organização) paga a primeira cobrança no ato, sem novos 7
 * dias. Antes, cada cadastro novo — inclusive em volume, por robô — ganhava 7
 * dias de IA paga pela plataforma.
 *
 * E SÓ NO CARTÃO (decisão de 19/11/2026, auditoria de planos, achado 12). Com
 * Pix ou boleto o teste liberava 7 dias sem nenhum compromisso de pagamento:
 * bastava um e-mail e um CPF novos para ganhar mais uma semana de IA paga pela
 * plataforma — no Escala, 3 agentes e 6 números. O cartão é o que custa caro
 * repetir. Pix e boleto continuam aceitos, mas pagam a primeira cobrança no ato
 * e o CRM abre quando ela é paga.
 *
 * E UM CARTÃO, UM TESTE (decisão de 03/12/2026). O documento sozinho deixava o
 * mesmo cartão ganhar um teste novo a cada CPF/CNPJ diferente. Agora, cartão
 * que já recebeu os 7 dias em qualquer organização também paga a primeira
 * cobrança no ato — a compra segue, só sem o teste. Quem confere é
 * `create-payment`, pela impressão do cartão (`lib/impressao-do-cartao.ts`).
 */
export type HistoricoDoDocumento = {
  /** A organização que está contratando já teve assinatura (recontratação). */
  recontratacao: boolean;
  /** Outras organizações com este CPF/CNPJ que já tiveram assinatura no Asaas. */
  outrasComAssinatura: number;
  /** A forma de pagamento escolhida no checkout. Só o cartão de crédito dá teste. */
  formaDePagamento: string;
  /** Este cartão já recebeu os 7 dias grátis (em qualquer organização). */
  cartaoJaUsouTeste?: boolean;
};

export const FORMA_COM_TESTE = "CREDIT_CARD";

type AssinaturaLida = {
  status?: string | null;
  billing_type?: string | null;
  asaas_payment_id?: string | null;
  asaas_subscription_id?: string | null;
  canceled_at?: string | null;
};

/**
 * Esta assinatura gastou o teste (teve os 7 dias, ou algum pagamento)? Só o Pix
 * gerado e NUNCA pago não gasta: quem desistia dele e voltava no cartão lia "o
 * teste grátis já foi usado" sem ter usado nada. Na dúvida, gastou.
 */
export function gastouOTeste(a: AssinaturaLida): boolean {
  if (a.asaas_payment_id) return true;
  // Tentativa que caiu no meio: nunca chegou a existir no Asaas.
  if (!a.asaas_subscription_id && !a.canceled_at && a.status !== "canceled")
    return false;
  return !(
    a.billing_type === "PIX" &&
    (a.status === "pending" || a.status === "past_due")
  );
}

/** Quantas das outras empresas do mesmo documento gastaram o teste. */
export function outrasQueGastaramOTeste(empresas: unknown): number {
  if (!Array.isArray(empresas)) return 0;
  return empresas.filter((e: { subscriptions?: unknown }) => {
    const s = Array.isArray(e?.subscriptions)
      ? e.subscriptions
      : [e?.subscriptions];
    return s.some((a) => !a || gastouOTeste(a as AssinaturaLida));
  }).length;
}

export function temDireitoAoTeste(h: HistoricoDoDocumento): boolean {
  return (
    h.formaDePagamento === FORMA_COM_TESTE &&
    !h.recontratacao &&
    h.outrasComAssinatura === 0 &&
    !h.cartaoJaUsouTeste
  );
}

export const DIAS_DE_TESTE = 7;

const diaEmBrasilia = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
});

/**
 * A data (aaaa-mm-dd) da primeira cobrança no Asaas. Sem teste é HOJE no Brasil:
 * em UTC, das 21h à meia-noite "hoje" virava amanhã, e quem aceitou pagar na hora
 * esperava até o dia seguinte. Com teste, segue o dia UTC, o mesmo do fim do
 * período gravado na assinatura.
 */
export function primeiraCobranca(
  comTeste: boolean,
  agora = new Date(),
): string {
  if (!comTeste) return diaEmBrasilia.format(agora);
  return new Date(agora.getTime() + DIAS_DE_TESTE * 24 * 60 * 60 * 1000)
    .toISOString()
    .split("T")[0]!;
}
