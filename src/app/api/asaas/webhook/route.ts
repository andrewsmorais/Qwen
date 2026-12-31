import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdmin } from "@/lib/supabase";
import { fimDoCiclo, fimMaximoDoCiclo } from "@/lib/ciclo-assinatura";
import {
  deletePayment,
  deleteSubscription,
  updateSubscriptionValue,
  vencimentoEntre,
} from "@/lib/asaas/client";
import {
  LIMPA_TROCA,
  downgradeVenceu,
  ehCobrancaDeTroca,
  ehPlanoTrocavel,
  planoDoCatalogo,
  valorDoCiclo,
} from "@/lib/troca-de-plano";
import { ESPERA_DE_TENTATIVA_MS } from "@/lib/recontratar";
import crypto from "crypto";

export async function POST(req: NextRequest) {
  const secret = process.env.ASAAS_WEBHOOK_SECRET;
  const token = req.headers.get("asaas-access-token");
  if (
    !secret ||
    !token ||
    Buffer.byteLength(secret) !== Buffer.byteLength(token) ||
    !crypto.timingSafeEqual(Buffer.from(secret), Buffer.from(token))
  ) {
    return NextResponse.json({ error: "Invalid token" }, { status: 401 });
  }
  try {
    const event = await req.json();
    const evento = event?.event;
    // Cobrança avulsa da diferença de uma troca de plano pedida no CRM.
    if (ehCobrancaDeTroca(event?.payment))
      return await tratarCobrancaDeTroca(evento, event.payment.id);
    const subId = event?.payment?.subscription ?? event?.subscription?.id;
    if (typeof subId !== "string" || !subId.startsWith("sub_")) {
      return NextResponse.json({ received: true, matched: false });
    }
    const supabase = createSupabaseAdmin();
    // A identidade é a assinatura armazenada, nunca só a organização de um
    // evento antigo. Não reatribuir uma cobrança desconhecida via externalReference.
    const { data: sub, error: lookupError } = await supabase
      .from("subscriptions")
      .select(
        "id, organization_id, billing_cycle, current_period_start, current_period_end, status, canceled_at, updated_at, asaas_payment_id, troca_tipo, troca_plano, troca_efetiva_em",
      )
      .eq("asaas_subscription_id", subId)
      .maybeSingle();
    if (lookupError)
      return NextResponse.json(
        { error: "Subscription lookup failed" },
        { status: 503 },
      );
    if (!sub) {
      // Cartão cobrado na hora: o aviso de pago pode chegar ANTES de o checkout
      // gravar o id da assinatura. Responder "recebido" perdia o aviso, e quem
      // pagou ficava sem acesso. Havendo contratação em curso nesta empresa,
      // pede reentrega; não vincula nada pela referência.
      if (
        (evento === "PAYMENT_CONFIRMED" || evento === "PAYMENT_RECEIVED") &&
        (await contratacaoEmCurso(supabase, event?.payment?.externalReference))
      )
        return NextResponse.json(
          { error: "Checkout in progress; retry event" },
          { status: 503 },
        );
      return NextResponse.json({ received: true, matched: false });
    }
    const update: Record<string, unknown> = {};
    const dueDate = event?.payment?.dueDate;
    if (evento === "PAYMENT_CONFIRMED" || evento === "PAYMENT_RECEIVED") {
      // O mesmo pagamento avisa duas vezes (confirmado e recebido): já creditado.
      if (sub.asaas_payment_id && sub.asaas_payment_id === event.payment?.id)
        return NextResponse.json({ received: true });
      const fim =
        typeof dueDate === "string"
          ? await fimPagoDoCiclo(dueDate, sub.billing_cycle, subId)
          : null;
      if (!fim)
        return NextResponse.json(
          { error: "Invalid payment period" },
          { status: 422 },
        );
      // Reentrega do mesmo evento é idempotente; liquidação antiga não encurta
      // nem reativa um período posterior já persistido.
      if (
        sub.current_period_end &&
        Date.parse(fim) <= Date.parse(sub.current_period_end)
      ) {
        return NextResponse.json({ received: true });
      }
      // A marca canônica sobrevive a atraso/estorno. Creditar uma nova fatura
      // paga não recria a recorrência. Uma reativação futura terá de ser
      // explícita e limpar canceled_at depois da confirmação do provedor.
      update.status =
        sub.status === "canceled" || sub.canceled_at ? "canceled" : "active";
      update.current_period_start = dueDate + "T00:00:00.000Z";
      update.current_period_end = fim;
      update.expires_at = fim;
      // Downgrade pedido no CRM e agendado para este período: a assinatura
      // passa a dizer o plano menor (o valor da recorrência já foi trocado
      // quando o cliente pediu).
      if (downgradeVenceu(sub, dueDate)) {
        const plano = await planoDoCatalogo(supabase, sub.troca_plano);
        const valor = plano ? valorDoCiclo(plano, sub.billing_cycle) : null;
        if (!plano || !valor)
          return NextResponse.json(
            { error: "Plan lookup failed" },
            { status: 503 },
          );
        Object.assign(update, LIMPA_TROCA, {
          plan_id: plano.id,
          plan_type: sub.troca_plano,
          contracted_amount_cents: valor,
          contracted_at: new Date().toISOString(),
          price_source: "catalogo",
          limites_personalizados: null,
          recursos_desligados: [],
        });
      }
      if (typeof event.payment.id === "string")
        update.asaas_payment_id = event.payment.id;
      // A forma do pagamento que entrou vale daqui em diante (o CRM só avisa o
      // vencimento de quem paga por Pix).
      const forma = event.payment.billingType;
      if (forma === "PIX" || forma === "CREDIT_CARD") update.billing_type = forma;
    } else if (evento === "PAYMENT_OVERDUE") {
      if (typeof dueDate !== "string")
        return NextResponse.json(
          { error: "Invalid payment period" },
          { status: 422 },
        );
      // Uma fatura aberta pode vencer depois do cancelamento. Conservar a
      // situação permite creditar a liquidação sem reativar essa recorrência.
      if (sub.status === "canceled")
        return NextResponse.json({ received: true });
      // Ignorar atraso de uma fatura de antes do período pago atual.
      if (
        sub.status === "active" &&
        sub.current_period_start &&
        dueDate <= String(sub.current_period_start).slice(0, 10)
      )
        return NextResponse.json({ received: true });
      update.status = "past_due";
    } else if (
      evento === "SUBSCRIPTION_DELETED" ||
      evento === "SUBSCRIPTION_INACTIVATED" ||
      (evento === "SUBSCRIPTION_UPDATED" &&
        event.subscription?.status === "INACTIVE")
    ) {
      // Cancelar recorrência não desfaz estorno, contestação ou inadimplência.
      // Esses estados não podem ganhar acesso por terem uma data futura.
      if (!["suspended", "past_due", "pending"].includes(sub.status))
        update.status = "canceled";
      update.canceled_at = new Date().toISOString();
    } else if (
      evento === "PAYMENT_REFUNDED" ||
      evento === "PAYMENT_CHARGEBACK_REQUESTED"
    ) {
      // O maior fim possível: a data aqui só impede que uma confirmação atrasada
      // desta fatura libere o acesso de novo.
      const fim =
        typeof dueDate === "string"
          ? fimMaximoDoCiclo(dueDate, sub.billing_cycle)
          : null;
      if (!fim)
        return NextResponse.json(
          { error: "Invalid payment period" },
          { status: 422 },
        );
      if (
        fim &&
        sub.current_period_end &&
        Date.parse(fim) < Date.parse(sub.current_period_end)
      )
        return NextResponse.json({ received: true });
      update.status = "suspended";
      // A situação suspende o acesso. A data continua marcando a última fatura
      // tratada para impedir que uma confirmação atrasada a libere novamente.
      update.current_period_end =
        sub.current_period_end &&
        Date.parse(sub.current_period_end) > Date.parse(fim)
          ? sub.current_period_end
          : fim;
      update.expires_at = update.current_period_end;
    } else {
      // SUBSCRIPTION_CREATED/UPDATED e eventos de split descrevem a recorrência,
      // não comprovam liquidação. Não ampliar plano/vagas nem ativar pagamento.
      return NextResponse.json({ received: true });
    }
    update.updated_at = new Date().toISOString();
    const mutation = supabase
      .from("subscriptions")
      .update(update)
      .eq("organization_id", sub.organization_id)
      .eq("id", sub.id)
      .eq("asaas_subscription_id", subId)
      // Concorrência: um evento não sobrescreve um período que mudou na leitura.
      .eq("status", sub.status)
      .eq("updated_at", sub.updated_at);
    const { data: updated, error } = await mutation.select("id");
    if (error)
      return NextResponse.json(
        { error: "Subscription update failed" },
        { status: 503 },
      );
    if (!updated?.length)
      return NextResponse.json(
        { error: "Subscription changed; retry event" },
        { status: 503 },
      );
    if (evento === "PAYMENT_REFUNDED") {
      // Dinheiro devolvido encerra a recorrência. Antes só o acesso era
      // suspenso, e o cartão voltava a ser cobrado no mês seguinte.
      try {
        if (!sub.canceled_at) await deleteSubscription(subId);
      } catch {
        console.warn(
          `[asaas-webhook] reembolso feito, mas a recorrência ${subId} não foi encerrada (org ${sub.organization_id}): cancelar no Asaas`,
        );
      }
      // Avisa o CRM, que escreve ao cliente "reembolso confirmado". Só o estorno
      // (não a contestação) e só depois de a assinatura ter sido suspensa. É
      // cortesia: falhar aqui nunca desfaz nem repete o que o webhook já gravou.
      // O CRM deduplica por pagamento, então a reentrega do evento não duplica.
      try {
        await supabase.rpc("emit_event", {
          p_event_type: "reembolso.confirmado",
          p_entity_kind: "subscription",
          p_entity_id: sub.id,
          p_payload: {
            payment_id:
              typeof event?.payment?.id === "string" ? event.payment.id : null,
            value:
              typeof event?.payment?.value === "number"
                ? event.payment.value
                : null,
            billing_type:
              typeof event?.payment?.billingType === "string"
                ? event.payment.billingType
                : null,
          },
          p_metadata: { source: "asaas-webhook" },
          p_organization_id: sub.organization_id,
        });
      } catch {
        // sem aviso ao cliente; o reembolso em si já está registrado
      }
    }
    return NextResponse.json({ received: true });
  } catch {
    return NextResponse.json(
      { error: "Webhook processing failed" },
      { status: 500 },
    );
  }
}

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Até quando vale o período que esta fatura pagou: até o vencimento seguinte.
 * Só fatura que vence no último dia do mês deixa dúvida (quem contratou no dia 31
 * vence em 28/02 e depois em 28 ou 31/03), e só nela o Asaas é consultado. Sem
 * resposta, vale o fim maior: até 3 dias a mais, nunca acesso cortado de quem
 * está em dia.
 */
async function fimPagoDoCiclo(
  dueDate: string,
  ciclo: string,
  subId: string,
): Promise<string | null> {
  const menor = fimDoCiclo(dueDate, ciclo);
  const maior = fimMaximoDoCiclo(dueDate, ciclo);
  if (!menor || !maior || menor === maior) return menor;
  const proximo = await Promise.resolve()
    .then(() =>
      vencimentoEntre(subId, menor.slice(0, 10), maior.slice(0, 10)),
    )
    .catch(() => null);
  return proximo ? `${proximo}T00:00:00.000Z` : maior;
}

/** Há uma reserva do checkout, sem id do Asaas, feita há menos de 10 minutos? */
async function contratacaoEmCurso(
  supabase: ReturnType<typeof createSupabaseAdmin>,
  referencia: unknown,
): Promise<boolean> {
  if (typeof referencia !== "string" || !UUID.test(referencia)) return false;
  const { data } = await supabase
    .from("subscriptions")
    .select("updated_at")
    .eq("organization_id", referencia)
    .eq("status", "suspended")
    .is("asaas_subscription_id", null)
    .maybeSingle();
  const desde = data?.updated_at ? Date.parse(data.updated_at) : NaN;
  return Date.now() - desde < ESPERA_DE_TENTATIVA_MS;
}

/**
 * A cobrança avulsa da diferença (upgrade pedido no CRM). A assinatura é
 * achada pelo id da cobrança que o CRM gravou — nunca pelo externalReference.
 */
async function tratarCobrancaDeTroca(evento: unknown, pagamentoId: string) {
  const supabase = createSupabaseAdmin();
  const { data: sub, error } = await supabase
    .from("subscriptions")
    .select(
      "id, organization_id, asaas_subscription_id, billing_cycle, status, current_period_start, troca_tipo, troca_plano, troca_pedida_em",
    )
    .eq("troca_pagamento_id", pagamentoId)
    .maybeSingle();
  if (error)
    return NextResponse.json(
      { error: "Subscription lookup failed" },
      { status: 503 },
    );
  const estornou =
    evento === "PAYMENT_REFUNDED" || evento === "PAYMENT_CHARGEBACK_REQUESTED";
  if (!sub) {
    // A diferença JÁ aplicada foi estornada ou contestada: o plano maior não
    // pode ficar de graça. A conta é suspensa, como no estorno de uma fatura
    // comum, até o dono resolver.
    if (estornou) return await suspenderPorEstornoDaDiferenca(pagamentoId);
    // Já aplicada (reentrega) ou desistida: nada a fazer.
    return NextResponse.json({ received: true, matched: false });
  }
  const limpar = async () =>
    supabase
      .from("subscriptions")
      .update({ ...LIMPA_TROCA, updated_at: new Date().toISOString() })
      .eq("organization_id", sub.organization_id)
      .eq("id", sub.id)
      .eq("troca_pagamento_id", pagamentoId);

  if (evento === "PAYMENT_OVERDUE" || evento === "PAYMENT_DELETED" || estornou) {
    // A diferença não entrou: o pedido some e o cliente segue no plano de antes.
    // Vencida, a cobrança é apagada no Asaas para não poder ser paga depois
    // (pagamento atrasado não teria mais troca para aplicar).
    if (evento === "PAYMENT_OVERDUE") await deletePayment(pagamentoId).catch(() => undefined);
    const { error: erroDeLimpar } = await limpar();
    if (erroDeLimpar)
      return NextResponse.json(
        { error: "Subscription update failed" },
        { status: 503 },
      );
    return NextResponse.json({ received: true });
  }
  if (evento !== "PAYMENT_CONFIRMED" && evento !== "PAYMENT_RECEIVED")
    return NextResponse.json({ received: true });
  if (sub.troca_tipo !== "upgrade" || !ehPlanoTrocavel(sub.troca_plano))
    return NextResponse.json({ received: true, matched: false });

  // Pago, mas não há mais o que subir: assinatura cancelada, sem recorrência,
  // ou o período RENOVOU depois do pedido (a diferença era sobre o período
  // velho e compraria o novo inteiro pelo preço do menor). Nunca 503 aqui:
  // repetir não resolve, e reenvio infinito pausa a fila de webhooks de todos.
  // O pedido é limpo e o caso fica no log para o dono devolver o valor.
  const periodoRenovou =
    typeof sub.troca_pedida_em === "string" &&
    typeof sub.current_period_start === "string" &&
    Date.parse(sub.current_period_start) > Date.parse(sub.troca_pedida_em);
  if (
    sub.status === "canceled" ||
    typeof sub.asaas_subscription_id !== "string" ||
    periodoRenovou
  ) {
    await limpar();
    console.warn(
      `[asaas-webhook] diferença de troca paga sem efeito (org ${sub.organization_id}, pagamento ${pagamentoId}): devolver o valor`,
    );
    return NextResponse.json({ received: true, applied: false });
  }

  const plano = await planoDoCatalogo(supabase, sub.troca_plano);
  const valor = plano ? valorDoCiclo(plano, sub.billing_cycle) : null;
  if (!plano || !valor)
    return NextResponse.json({ error: "Plan lookup failed" }, { status: 503 });
  // Primeiro a recorrência (idempotente: a reentrega repete o mesmo valor),
  // depois a assinatura. Se o banco falhar, o Asaas reentrega e tudo se repete.
  try {
    await updateSubscriptionValue(sub.asaas_subscription_id, valor / 100);
  } catch {
    return NextResponse.json(
      { error: "Subscription value update failed" },
      { status: 503 },
    );
  }
  const { error: gravar } = await supabase
    .from("subscriptions")
    .update({
      ...LIMPA_TROCA,
      plan_id: plano.id,
      plan_type: sub.troca_plano,
      contracted_amount_cents: valor,
      contracted_at: new Date().toISOString(),
      price_source: "catalogo",
      // Números combinados de um Escala por proposta não sobrevivem à troca.
      limites_personalizados: null,
      recursos_desligados: [],
      // Guardada para o estorno ou a contestação dela suspenderem a conta.
      troca_aplicada_pagamento_id: pagamentoId,
      updated_at: new Date().toISOString(),
    })
    .eq("organization_id", sub.organization_id)
    .eq("id", sub.id)
    .eq("troca_pagamento_id", pagamentoId);
  if (gravar)
    return NextResponse.json(
      { error: "Subscription update failed" },
      { status: 503 },
    );
  return NextResponse.json({ received: true });
}

/** Estorno ou contestação de uma diferença JÁ aplicada: suspende a assinatura. */
async function suspenderPorEstornoDaDiferenca(pagamentoId: string) {
  const supabase = createSupabaseAdmin();
  const { data: aplicada, error } = await supabase
    .from("subscriptions")
    .select("id, organization_id, status")
    .eq("troca_aplicada_pagamento_id", pagamentoId)
    .maybeSingle();
  if (error)
    return NextResponse.json({ error: "Subscription lookup failed" }, { status: 503 });
  if (!aplicada || aplicada.status === "suspended")
    return NextResponse.json({ received: true, matched: Boolean(aplicada) });
  const { error: gravar } = await supabase
    .from("subscriptions")
    .update({ status: "suspended", updated_at: new Date().toISOString() })
    .eq("organization_id", aplicada.organization_id)
    .eq("id", aplicada.id)
    .eq("troca_aplicada_pagamento_id", pagamentoId);
  if (gravar)
    return NextResponse.json({ error: "Subscription update failed" }, { status: 503 });
  return NextResponse.json({ received: true });
}
