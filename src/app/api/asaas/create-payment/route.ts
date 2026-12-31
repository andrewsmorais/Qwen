import { NextRequest, NextResponse } from "next/server";
import { LIMPA_TROCA } from "@/lib/troca-de-plano";
import { createSupabaseAdmin } from "@/lib/supabase";
import {
  ErroDoAsaas,
  assinaturasDaOrganizacao,
  clienteDaOrganizacao,
  createSubscription,
  deleteCustomer,
  deleteSubscription,
  getSubscriptionPayments,
  getPixQrCode,
  tokenizeCreditCard,
} from "@/lib/asaas/client";
import { lerCartao } from "@/lib/asaas/cartao";
import { documentoValido } from "@/lib/documento";
import crypto from "crypto";
import { selecionarPlano } from "@/lib/planos";
import { origemDoCartao } from "@/lib/asaas/origem-cartao";
import { podeRecontratar } from "@/lib/recontratar";
import { exigirHumano, limitarPorOrigem } from "@/lib/protecao-do-checkout";
import {
  gastouOTeste,
  outrasQueGastaramOTeste,
  primeiraCobranca,
  temDireitoAoTeste,
} from "@/lib/teste-gratis";
import { impressaoDoCartao, segredoDaImpressao } from "@/lib/impressao-do-cartao";
import {
  MAXIMO_DE_TEXTO,
  corpoGrandeDemais,
  lerCorpoJson,
} from "@/lib/corpo-limitado";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** O que a assinatura das outras empresas do documento precisa contar. */
const OUTRAS_DO_DOCUMENTO =
  "id, subscriptions!inner(asaas_subscription_id, asaas_payment_id, billing_type, status)";

/** Tudo o que a reserva sobrescreve, para poder devolver. */
const COLUNAS_DA_ASSINATURA =
  "id, status, plan_id, plan_type, seats, billing_cycle, billing_type, current_period_start, current_period_end, expires_at, asaas_subscription_id, asaas_payment_id, updated_at, canceled_at, troca_plano, troca_tipo, troca_efetiva_em, troca_pagamento_id, troca_valor_cents, troca_link, troca_pedida_em, troca_aplicada_pagamento_id, limites_personalizados, recursos_desligados, extras, contracted_amount_cents, price_source, contracted_at";

/** Só um link https do próprio Asaas vai para a tela. */
function linkDoAsaas(v: unknown): string | null {
  if (typeof v !== "string") return null;
  try {
    const u = new URL(v);
    return u.protocol === "https:" &&
      (u.hostname === "asaas.com" || u.hostname.endsWith(".asaas.com"))
      ? u.toString()
      : null;
  } catch {
    return null;
  }
}

/** Esta empresa já ganhou os 7 dias no cartão? Leitura que falha lança. */
async function jaGanhouTesteNoCartao(
  supabase: ReturnType<typeof createSupabaseAdmin>,
  orgId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("cartoes_que_usaram_teste")
    .select("impressao")
    .eq("organization_id", orgId)
    .limit(1);
  // Tabela ausente (CRM sem a migration 0577): vale só a regra da assinatura.
  if (error && error.code !== "42P01" && error.code !== "PGRST205")
    throw new Error("cartoes_que_usaram_teste ilegível");
  return Array.isArray(data) && data.length > 0;
}

export async function POST(req: NextRequest) {
  try {
    const limitado = limitarPorOrigem(req, "create-payment");
    if (limitado) return limitado;
    const lido = await lerCorpoJson(req);
    if (!lido.ok) return corpoGrandeDemais();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- o corpo é conferido campo a campo abaixo
    const body = lido.valor as any;
    if (!body || typeof body !== "object" || Array.isArray(body))
      return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
    const semProva = await exigirHumano(
      req,
      (body as Record<string, unknown>).turnstile_token,
    );
    if (semProva) return semProva;
    for (const value of [
      body.plan_slug,
      body.plan_type,
      body.billing_cycle,
      body.customer_name,
      body.customer_email,
      body.customer_cpf_cnpj,
      body.phone,
      body.company_name,
      body.customer?.name,
      body.customer?.email,
      body.customer?.cpfCnpj,
      body.customer?.phone,
      body.customer?.postalCode,
      body.customer?.addressNumber,
    ]) {
      if (value !== undefined && value !== null && typeof value !== "string")
        return NextResponse.json(
          { error: "Confira os campos de cadastro e do plano." },
          { status: 400 },
        );
    }
    // Teto de cada texto livre: o nome vira `organizations.legal_name` e
    // `display_name` no CRM (sem limite no banco) e o cadastro no Asaas.
    const M = MAXIMO_DE_TEXTO;
    for (const [value, max] of [
      [body.customer_name, M.nome],
      [body.customer?.name, M.nome],
      [body.company_name, M.nome],
      [body.customer_email, M.email],
      [body.customer?.email, M.email],
      [body.customer_cpf_cnpj, M.documento],
      [body.customer?.cpfCnpj, M.documento],
      [body.phone, M.telefone],
      [body.customer?.phone, M.telefone],
      [body.customer?.postalCode, M.cep],
      [body.customer?.addressNumber, M.numero],
      [body.plan_slug, M.numero],
      [body.plan_type, M.numero],
      [body.billing_cycle, M.numero],
    ] as const) {
      if (typeof value === "string" && value.length > max)
        return NextResponse.json(
          { error: "Confira os campos de cadastro: algum ficou longo demais." },
          { status: 400 },
        );
    }
    if (
      body.password !== undefined &&
      body.password !== null &&
      (typeof body.password !== "string" || body.password.length > M.senha)
    )
      return NextResponse.json(
        { error: `A senha pode ter no máximo ${M.senha} caracteres.` },
        { status: 400 },
      );

    // 1. Extração e normalização de parâmetros
    const planSlug = (body.plan_slug || body.plan_type || "")
      .toLowerCase()
      .trim();
    const billingCycle = (body.billing_cycle || "monthly").toLowerCase().trim();
    const billingType = body.billing_type || "CREDIT_CARD";
    if (!["CREDIT_CARD", "PIX"].includes(billingType))
      return NextResponse.json(
        { error: "Forma de pagamento inválida." },
        { status: 400 },
      );
    let selecao;
    const remoteIp = billingType === "CREDIT_CARD" ? origemDoCartao(req) : null;
    if (billingType === "CREDIT_CARD" && !remoteIp)
      return NextResponse.json(
        {
          error:
            "Pagamento com cartão indisponível até configurar a origem segura da compra. Selecione o Pix.",
        },
        { status: 503 },
      );
    try {
      selecao = selecionarPlano(planSlug, billingCycle, body.attendants);
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "Seleção inválida." },
        { status: 400 },
      );
    }

    if (!planSlug || !["essencial", "impulso", "escala"].includes(planSlug)) {
      return NextResponse.json(
        {
          error: "Plano inválido ou não informado (essencial, impulso, escala)",
        },
        { status: 400 },
      );
    }

    if (selecao.plano.sob_consulta) {
      return NextResponse.json(
        {
          error:
            "Este plano é sob consulta. Fale com a gente para combinar a proposta.",
        },
        { status: 400 },
      );
    }

    if (!["monthly", "quarterly", "yearly"].includes(billingCycle)) {
      return NextResponse.json(
        { error: "Ciclo de faturamento inválido (monthly, quarterly, yearly)" },
        { status: 400 },
      );
    }

    const customerObj = body.customer || {};
    const customerName = (customerObj.name || body.customer_name || "").trim();
    const customerEmail = (customerObj.email || body.customer_email || "")
      .trim()
      .toLowerCase();
    const rawCpfCnpj = (
      customerObj.cpfCnpj ||
      body.customer_cpf_cnpj ||
      ""
    ).trim();
    const cleanCpfCnpj = rawCpfCnpj.replace(/\D/g, "");
    const rawPhone = (customerObj.phone || body.phone || "").trim();
    const cleanPhone = rawPhone.replace(/\D/g, "");

    if (!customerName || !customerEmail || !cleanCpfCnpj) {
      return NextResponse.json(
        {
          error:
            "Dados cadastrais incompletos (nome, e-mail e CPF/CNPJ são obrigatórios)",
        },
        { status: 400 },
      );
    }

    if (!documentoValido(cleanCpfCnpj)) {
      return NextResponse.json(
        { error: "CPF ou CNPJ inválido. Confira os números digitados." },
        { status: 400 },
      );
    }

    // O cartão é conferido INTEIRO aqui, antes de criar conta, organização ou
    // cliente no Asaas. Ele só é salvo no Asaas mais abaixo, já no cliente
    // desta organização (`lib/asaas/cartao.ts` explica por quê).
    let cartao = null;
    if (billingType === "CREDIT_CARD") {
      const lido = lerCartao(body.card, customerEmail);
      if (!lido.ok)
        return NextResponse.json({ error: lido.erro }, { status: 400 });
      cartao = lido.cartao;
    }

    const supabase = createSupabaseAdmin();

    // Confirmar o preço ANTES de criar conta, cliente ou cobrança. Falha de
    // catálogo não pode cair num preço alternativo nem deixar conta pela metade.
    const { data: dbPlan, error: planError } = await supabase
      .from("plans")
      .select(
        "id, name, min_attendants, price_monthly, price_quarterly, price_yearly",
      )
      .eq("slug", planSlug)
      .maybeSingle();
    if (
      planError ||
      !dbPlan ||
      dbPlan.min_attendants !== selecao.plano.min_attendants ||
      dbPlan.price_monthly !== selecao.plano.price_monthly ||
      dbPlan.price_quarterly !== selecao.plano.price_quarterly ||
      dbPlan.price_yearly !== selecao.plano.price_yearly
    ) {
      return NextResponse.json(
        {
          error:
            "Não foi possível confirmar os valores deste plano. Tente novamente em instantes.",
        },
        { status: 503 },
      );
    }

    // COBRANÇA HOJE SÓ COM O "SIM" DE QUEM PAGA. A tela oferece 7 dias grátis no
    // cartão; quem não tem direito a eles (documento, cartão ou empresa que já
    // usou) era cobrado na hora, depois de ler "seu cartão NÃO será cobrado
    // hoje". Agora o servidor avisa ANTES de criar qualquer coisa, e só segue
    // quando a pessoa confirma (`aceita_cobranca_hoje`).
    const aceitaCobrancaHoje = body.aceita_cobranca_hoje === true;
    const respostaSemTeste = () =>
      NextResponse.json(
        {
          error:
            "O teste grátis já foi usado com este cartão, CPF/CNPJ ou empresa. Para continuar, confirme a primeira cobrança hoje.",
          code: "sem_teste",
        },
        { status: 409 },
      );
    const avisarSemTeste = async (
      orgId: string | null,
      recontratacao: boolean,
    ): Promise<NextResponse | null> => {
      if (!cartao || aceitaCobrancaHoje) return null;
      if (recontratacao) return respostaSemTeste();
      let doDocumento = supabase
        .from("organizations")
        .select(OUTRAS_DO_DOCUMENTO)
        .eq("cnpj", cleanCpfCnpj)
        .not("subscriptions.asaas_subscription_id", "is", null);
      if (orgId) doDocumento = doDocumento.neq("id", orgId);
      const { data: outras } = await doDocumento.limit(100);
      if (outrasQueGastaramOTeste(outras) > 0) return respostaSemTeste();
      const segredo = segredoDaImpressao();
      if (!segredo) return null; // a conferência de verdade, abaixo, recusa
      const { data: usado } = await supabase
        .from("cartoes_que_usaram_teste")
        .select("impressao")
        .eq("impressao", impressaoDoCartao(cartao.number, segredo))
        .maybeSingle();
      return usado ? respostaSemTeste() : null;
    };

    // Conta e organização que ESTE pedido criou (caso 2). Se o cartão for
    // recusado, saem junto, com o cliente do Asaas que nasceu para elas
    // (auditoria run-7, 20/12/2026): antes a tentativa recusada deixava conta,
    // empresa e cliente do Asaas com o e-mail de outra pessoa — o checkout
    // servia para testar cartão alheio e ainda deixava o rastro em nome dela.
    let desfazerContaNova: (() => Promise<void>) | null = null;
    let contaNovaId: string | null = null;
    let targetOrgId = body.organization_id
      ? String(body.organization_id).trim()
      : null;

    // Sem organization_id e sem senha, mas COM sessão: é a conta que já existe e
    // ainda não tem plano (cadastro que parou no meio) — o checkout entrou nela e
    // não manda senha. Cadastro novo continua mandando senha e cai no Caso 2. A organização sai do vínculo do
    // próprio usuário, nunca do corpo; havendo mais de uma, ele precisa vir do
    // CRM, que manda a organização certa. O Caso 1 abaixo revalida tudo.
    if (!targetOrgId && !body.password) {
      const authHeaderSemOrg = req.headers.get("authorization");
      if (authHeaderSemOrg?.startsWith("Bearer ")) {
        const {
          data: { user: donoDaSessao },
        } = await supabase.auth.getUser(
          authHeaderSemOrg.replace(/^Bearer\s+/i, ""),
        );
        if (donoDaSessao) {
          const { data: vinculos, error: erroDosVinculos } = await supabase
            .from("user_organizations")
            .select("organization_id, role")
            .eq("user_id", donoDaSessao.id)
            .is("revoked_at", null);
          if (erroDosVinculos)
            return NextResponse.json(
              {
                error: "Não foi possível conferir sua conta. Tente novamente.",
              },
              { status: 503 },
            );
          const linhas = (
            Array.isArray(vinculos) ? vinculos : vinculos ? [vinculos] : []
          ) as {
            organization_id?: unknown;
            role?: unknown;
          }[];
          const empresas = linhas.filter(
            (v) =>
              typeof v.organization_id === "string" &&
              UUID_REGEX.test(v.organization_id) &&
              (v.role === "admin" || v.role === "manager"),
          );
          if (empresas.length > 1)
            return NextResponse.json(
              {
                error:
                  'Sua conta administra mais de uma empresa. Entre no CRM, abra a empresa certa e use "Escolher plano" na tela de cobrança.',
              },
              { status: 409 },
            );
          // Nenhuma empresa: segue como cadastro novo (Caso 2), que pede senha.
          if (empresas.length === 1)
            targetOrgId = empresas[0].organization_id as string;
        }
      }
    }

    let recontratar: {
      id: string;
      status: string | null;
      updated_at: string | null;
      /** A linha como estava: volta inteira se o cartão for recusado. */
      antes: Record<string, unknown>;
    } | null = null;
    // Já teve assinatura DE VERDADE nesta empresa? Uma tentativa que falhou no
    // meio não conta: contava, e quem tentava de novo perdia os 7 dias.
    let jaTeveAssinatura = false;
    // Assinaturas vivas no Asaas que a linha local não conhece (a resposta se
    // perdeu). Encerradas depois da reserva, antes de criar a nova: sem isto,
    // as duas cobravam o mesmo cliente todo mês.
    let orfas: string[] = [];

    // 2. Verificação de Identidade e Isolamento de Organização (Correção P0 + Ajuste 1)
    if (targetOrgId) {
      // Caso 1: Usuário informou organization_id existente.
      // O solicitante DEVE estar autenticado e pertencer à organização com papel admin ou manager.
      if (!UUID_REGEX.test(targetOrgId)) {
        return NextResponse.json(
          { error: "Formato de organization_id inválido" },
          { status: 400 },
        );
      }

      const authHeader = req.headers.get("authorization");
      if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return NextResponse.json(
          {
            error:
              "Autenticação obrigatória: para associar assinaturas a uma organização existente, envie o token de sessão do Supabase.",
          },
          { status: 401 },
        );
      }

      const token = authHeader.replace(/^Bearer\s+/i, "");
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser(token);

      if (authError || !user) {
        return NextResponse.json(
          { error: "Sessão inválida ou expirada" },
          { status: 401 },
        );
      }

      const { data: membership, error: memError } = await supabase
        .from("user_organizations")
        .select("role")
        .eq("user_id", user.id)
        .eq("organization_id", targetOrgId)
        .is("revoked_at", null)
        .maybeSingle();

      if (
        memError ||
        !membership ||
        !["admin", "manager"].includes(membership.role)
      ) {
        return NextResponse.json(
          {
            error:
              "Acesso negado: seu usuário não possui autorização administrativa sobre esta organização.",
          },
          { status: 403 },
        );
      }

      const { data: anterior, error: anteriorError } = await supabase
        .from("subscriptions")
        .select(COLUNAS_DA_ASSINATURA)
        .eq("organization_id", targetOrgId)
        .limit(1)
        .maybeSingle();
      if (anteriorError)
        return NextResponse.json(
          { error: "Não foi possível conferir sua assinatura." },
          { status: 503 },
        );
      if (anterior) {
        const veredito = podeRecontratar(anterior, new Date());
        if (!veredito.pode)
          return NextResponse.json(
            {
              error:
                veredito.motivo === "em_atraso"
                  ? 'Sua assinatura está com uma cobrança em aberto. Pague pelo botão "Pagar a fatura em aberto" no CRM (Plano e cobrança); uma segunda cobrança não foi criada.'
                  : veredito.motivo === "tentativa_em_andamento"
                    ? "Já existe uma tentativa de contratação em andamento. Aguarde 10 minutos e tente de novo; nenhuma segunda cobrança foi criada."
                    : "Sua organização já possui uma assinatura. Gerencie-a em Plano e cobrança; uma segunda cobrança não foi criada.",
              code: veredito.motivo,
            },
            { status: 409 },
          );
        // A linha anterior é REUSADA (mesmo id): a assinatura nova continua
        // sendo uma por organização, e a troca abaixo é condicionada ao estado
        // lido aqui — duas abas não recontratam duas vezes.
        recontratar = {
          id: anterior.id,
          status: anterior.status,
          updated_at: anterior.updated_at,
          antes: anterior,
        };
        let noAsaas: Awaited<ReturnType<typeof assinaturasDaOrganizacao>>;
        try {
          noAsaas = await assinaturasDaOrganizacao(targetOrgId);
          const vivas = noAsaas.filter(
            (s) => !s.deleted && s.status === "ACTIVE",
          );
          orfas = vivas.map((s) => s.id);
          // Pix que nunca foi pago não conta: a pessoa ainda não usou nada.
          jaTeveAssinatura =
            gastouOTeste(anterior) ||
            noAsaas.some(
              (s) =>
                !orfas.includes(s.id) &&
                s.id !== anterior.asaas_subscription_id,
            ) ||
            (await jaGanhouTesteNoCartao(supabase, targetOrgId));
          // Tentativa que se perdeu mas FOI PAGA: criar outra cobraria de novo.
          if (!anterior.asaas_subscription_id && !jaTeveAssinatura)
            for (const id of orfas) {
              const { data: cobrancas } = await getSubscriptionPayments(id);
              if (
                cobrancas?.some((c) =>
                  ["CONFIRMED", "RECEIVED", "RECEIVED_IN_CASH"].includes(
                    c.status,
                  ),
                )
              )
                return NextResponse.json(
                  {
                    error:
                      "Encontramos um pagamento seu já confirmado que ainda não foi ligado à conta. Não pague de novo: fale com o suporte para liberarmos o acesso.",
                    code: "pagamento_sem_vinculo",
                  },
                  { status: 409 },
                );
            }
        } catch {
          return NextResponse.json(
            {
              error:
                "Não foi possível conferir suas contratações anteriores. Nenhuma cobrança foi criada. Tente de novo em instantes.",
            },
            { status: 503 },
          );
        }
      }
      const semTeste = await avisarSemTeste(targetOrgId, jaTeveAssinatura);
      if (semTeste) return semTeste;
    } else {
      // Caso 2: Onboarding self-service de novo cliente.
      // Requer cadastro de identidade (Supabase Auth) e criação controlada de organização.
      const password = body.password ? String(body.password) : "";
      if (!password || password.length < 8) {
        return NextResponse.json(
          {
            error:
              "Para criar sua conta de acesso e proteger sua organização, defina uma senha com no mínimo 8 caracteres.",
          },
          { status: 400 },
        );
      }

      const semTeste = await avisarSemTeste(null, false);
      if (semTeste) return semTeste;

      // Tenta criar usuário no Supabase Auth
      const { data: authData, error: createAuthError } =
        await supabase.auth.admin.createUser({
          email: customerEmail,
          password: password,
          // Confirmada no provedor de login (para a página de vendas conseguir
          // entrar e terminar uma compra interrompida), mas com a marca
          // `email_a_confirmar`: o CRM fica fechado até a pessoa abrir o link
          // que ele manda (decisão do dono em 03/12/2026; regra no CRM em
          // `lib/auth/email-a-confirmar.ts`). Só o service_role grava
          // `app_metadata`: a pessoa não tira a marca sozinha.
          email_confirm: true,
          app_metadata: { email_a_confirmar: true },
          user_metadata: {
            name: customerName,
            full_name: customerName,
            phone: cleanPhone,
          },
        });

      if (createAuthError) {
        const errorMsg = (createAuthError.message || "").toLowerCase();
        if (
          errorMsg.includes("already registered") ||
          errorMsg.includes("unique") ||
          createAuthError.status === 422
        ) {
          return NextResponse.json(
            {
              error:
                "Este e-mail já possui cadastro. Faça login para gerenciar sua assinatura.",
              code: "conta_existente",
            },
            { status: 409 },
          );
        }
        return NextResponse.json(
          { error: "Não foi possível criar sua conta. Tente novamente." },
          { status: 500 },
        );
      }

      const newUserId = authData.user.id;
      const newOrgId = crypto.randomUUID();
      const slugBase =
        customerName
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "-")
          .replace(/-+/g, "-")
          .replace(/^-|-$/g, "")
          .slice(0, 30) || "org";
      const orgSlug = `${slugBase}-${Date.now().toString(36)}`;

      // Se algo abaixo falhar, a conta recém-criada SAI junto. Antes ela ficava
      // confirmada e sem organização: o cliente recebia 500, depois 409
      // "conta_existente" em toda nova tentativa, e só o operador destravava.
      const desfazerConta = async () => {
        await supabase.auth.admin.deleteUser(newUserId).catch(() => undefined);
      };

      // Cria a organização. O CPF/CNPJ deixou de ser único no CRM (migration
      // 0507: uma empresa pode ter mais de uma conta, como na Umbler); ele
      // decide só o teste grátis, mais abaixo. O retry sem documento fica para
      // banco que ainda não aplicou a 0507.
      const novaOrganizacao = {
        id: newOrgId,
        slug: orgSlug,
        legal_name: body.company_name || customerName,
        display_name: body.company_name || customerName,
        cnpj: cleanCpfCnpj as string | null,
        status: "active",
      };
      let { error: orgError } = await supabase
        .from("organizations")
        .insert(novaOrganizacao);
      // 23505 aqui é o CNPJ: `id` é UUID novo e o `slug` leva o instante.
      if (orgError && (orgError as { code?: string }).code === "23505") {
        ({ error: orgError } = await supabase
          .from("organizations")
          .insert({ ...novaOrganizacao, cnpj: null }));
      }

      if (orgError) {
        await desfazerConta();
        return NextResponse.json(
          { error: "Erro ao criar organização no banco de dados" },
          { status: 500 },
        );
      }

      // Vincula o usuário como admin da nova organização
      const { error: memError } = await supabase
        .from("user_organizations")
        .insert({
          user_id: newUserId,
          organization_id: newOrgId,
          role: "admin",
          // Sem esta data o CRM trata o vínculo como convite por aceitar: não
          // manda nenhum e-mail ao cliente nem o deixa trocar para a empresa.
          accepted_at: new Date().toISOString(),
        });

      if (memError) {
        await supabase.from("organizations").delete().eq("id", newOrgId);
        await desfazerConta();
        return NextResponse.json(
          { error: "Erro ao vincular administrador à organização" },
          { status: 500 },
        );
      }

      targetOrgId = newOrgId;
      contaNovaId = newUserId;
      desfazerContaNova = async () => {
        await supabase.from("organizations").delete().eq("id", newOrgId);
        await desfazerConta();
      };
    }

    // 3. Cliente do Asaas DESTA organização, e o cartão salvo nele.
    // Vem antes da reserva: um cartão recusado não pode deixar a organização
    // com uma "tentativa em andamento" que trava a próxima por 10 minutos.
    // `asaas_customers` é único por organização E por cliente do Asaas, então
    // duas abas da mesma organização não gravam dois vínculos (a segunda leva
    // 409). O cliente é achado pelo id da organização, NUNCA pelo CPF/CNPJ.
    let asaasCustomerId = "";
    let clienteDoAsaasNovo = false;
    const { data: existingAsaasCust, error: customerLookupError } =
      await supabase
        .from("asaas_customers")
        .select("asaas_customer_id")
        .eq("organization_id", targetOrgId)
        .maybeSingle();

    if (customerLookupError)
      return NextResponse.json(
        {
          error:
            "Não foi possível conferir o cadastro de cobrança. Nenhuma assinatura foi criada no Asaas.",
        },
        { status: 503 },
      );

    if (existingAsaasCust?.asaas_customer_id) {
      asaasCustomerId = existingAsaasCust.asaas_customer_id;
    } else {
      let customer: Awaited<ReturnType<typeof clienteDaOrganizacao>>;
      try {
        customer = await clienteDaOrganizacao({
        name: customerName,
        email: customerEmail,
        cpfCnpj: cleanCpfCnpj,
        phone: cleanPhone || undefined,
        postalCode:
          (customerObj.postalCode || "").replace(/\D/g, "") || undefined,
        addressNumber: customerObj.addressNumber || undefined,
        externalReference: targetOrgId!,
        });
      } catch {
        // O Asaas recusou o cadastro (ou caiu): a conta que nasceu neste pedido
        // sai junto, senão a próxima tentativa esbarra em "e-mail já cadastrado".
        if (desfazerContaNova) await desfazerContaNova().catch(() => undefined);
        return NextResponse.json(
          {
            error:
              "Não foi possível criar seu cadastro de cobrança. Confira nome, e-mail, CPF/CNPJ e celular e tente de novo. Nenhuma cobrança foi criada.",
          },
          { status: 502 },
        );
      }
      asaasCustomerId = customer.id;
      clienteDoAsaasNovo = true;

      const { error: customerSaveError } = await supabase
        .from("asaas_customers")
        .insert({
          organization_id: targetOrgId,
          asaas_customer_id: customer.id,
          email: customer.email,
          name: customer.name,
        });
      if (customerSaveError)
        return NextResponse.json(
          {
            error:
              customerSaveError.code === "23505"
                ? "Este cadastro de cobrança já está vinculado. A assinatura não foi criada; entre em contato para conferir o vínculo antes de tentar novamente."
                : "Não foi possível vincular o cadastro de cobrança. A assinatura não foi criada; entre em contato antes de tentar novamente.",
          },
          { status: customerSaveError.code === "23505" ? 409 : 503 },
        );
    }

    let creditCardToken: string | null = null;
    if (cartao) {
      try {
        const salvo = await tokenizeCreditCard({
          customer: asaasCustomerId,
          remoteIp: remoteIp!,
          creditCard: {
            holderName: cartao.holderName,
            number: cartao.number,
            expiryMonth: cartao.expiryMonth,
            expiryYear: cartao.expiryYear,
            ccv: cartao.ccv,
          },
          creditCardHolderInfo: cartao.titular,
        });
        creditCardToken = salvo.creditCardToken;
      } catch {
        // Não registrar: o erro do Asaas pode trazer dados do cartão.
        if (desfazerContaNova) {
          await supabase
            .from("asaas_customers")
            .delete()
            .eq("organization_id", targetOrgId);
          if (clienteDoAsaasNovo)
            await deleteCustomer(asaasCustomerId).catch(() => undefined);
          await desfazerContaNova().catch(() => undefined);
        }
        return NextResponse.json(
          {
            error:
              "Não foi possível validar o cartão. Confira os dados ou use outro cartão. Nenhuma cobrança foi criada.",
          },
          { status: 402 },
        );
      }
    }

    // 4. Autoridade de Preço e Plano (Server-side canonical pricing)
    const planId = dbPlan.id;
    const planName = selecao.plano.name;
    const { seats, asaasCycle, value } = selecao;

    // O banco existente não tem UNIQUE(organization_id). O mesmo id derivado
    // da organização usa a PK existente para reservar uma única contratação,
    // inclusive quando duas abas passam juntas pela consulta anterior.
    const reservationBytes = crypto
      .createHash("sha256")
      .update(`chatai:subscription:${targetOrgId}`)
      .digest()
      .subarray(0, 16);
    reservationBytes[6] = (reservationBytes[6]! & 0x0f) | 0x40;
    reservationBytes[8] = (reservationBytes[8]! & 0x3f) | 0x80;
    const reservationHex = reservationBytes.toString("hex");
    const reservationId =
      recontratar?.id ??
      `${reservationHex.slice(0, 8)}-${reservationHex.slice(8, 12)}-${reservationHex.slice(12, 16)}-${reservationHex.slice(16, 20)}-${reservationHex.slice(20)}`;
    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + 7 * 24 * 60 * 60 * 1000,
    ).toISOString();
    const camposDaReserva = {
      organization_id: targetOrgId,
      plan_id: planId,
      plan_type: planSlug,
      seats,
      // suspended é válido no schema atual; a reserva não libera teste antes
      // de o Asaas confirmar a criação. Não exige alteração de schema.
      billing_cycle: billingCycle,
      status: "suspended",
      current_period_start: now.toISOString(),
      current_period_end: expiresAt,
      expires_at: expiresAt,
      updated_at: now.toISOString(),
    };
    let reservaError: { code?: string } | null = null;
    if (recontratar) {
      // Troca condicionada ao estado lido: se outra aba já recontratou, zero linhas.
      let troca = supabase
        .from("subscriptions")
        .update({
          ...camposDaReserva,
          asaas_subscription_id: null,
          asaas_payment_id: null,
          canceled_at: null,
          // Recontratação começa limpa: nem troca de plano pendente da
          // assinatura antiga, nem números combinados de um Escala por proposta
          // (que, sem isto, voltariam pelo preço da tabela).
          ...LIMPA_TROCA,
          limites_personalizados: null,
          recursos_desligados: [],
          // Extras cobrados à parte e o preço da proposta antiga também não
          // voltam sozinhos: contratar de novo é contratar do zero.
          extras: [],
          troca_aplicada_pagamento_id: null,
          contracted_amount_cents: null,
          price_source: null,
          contracted_at: null,
        })
        .eq("id", recontratar.id)
        .eq("organization_id", targetOrgId!);
      troca =
        recontratar.status === null
          ? troca.is("status", null)
          : troca.eq("status", recontratar.status);
      troca =
        recontratar.updated_at === null
          ? troca.is("updated_at", null)
          : troca.eq("updated_at", recontratar.updated_at);
      const { data: trocadas, error } = await troca.select("id");
      reservaError = error
        ? error
        : !trocadas || trocadas.length === 0
          ? { code: "23505" }
          : null;
    } else {
      const { error } = await supabase
        .from("subscriptions")
        .insert({ id: reservationId, ...camposDaReserva });
      reservaError = error;
    }
    if (reservaError)
      return NextResponse.json(
        {
          error:
            reservaError.code === "23505"
              ? "Já existe uma assinatura ou uma tentativa em andamento. Entre em Plano e cobrança antes de tentar novamente."
              : "Não foi possível reservar sua assinatura. Nenhuma cobrança foi criada.",
        },
        { status: reservaError.code === "23505" ? 409 : 503 },
      );

    // A reserva é nossa: ninguém mais contrata por esta empresa agora. Encerra
    // as assinaturas perdidas ANTES de criar a nova.
    try {
      for (const id of orfas) await deleteSubscription(id);
    } catch {
      return NextResponse.json(
        {
          error:
            "Não foi possível encerrar uma contratação anterior. Nenhuma cobrança nova foi criada. Aguarde 10 minutos e tente de novo.",
        },
        { status: 503 },
      );
    }

    // Desfaz a tentativa quando é CERTO que nenhuma assinatura nasceu no Asaas:
    // a conta criada por este pedido sai inteira; quem já tinha conta recebe a
    // linha de volta, e pode tentar de novo na hora com outro cartão.
    const desfazerTentativa = async () => {
      try {
        const nossa = () => {
          const q = supabase.from("subscriptions");
          return recontratar && !desfazerContaNova
            ? q.update(recontratar.antes)
            : q.delete();
        };
        await nossa()
          .eq("organization_id", targetOrgId!)
          .eq("id", reservationId)
          .eq("status", "suspended")
          .is("asaas_subscription_id", null);
        if (desfazerContaNova) {
          await supabase
            .from("asaas_customers")
            .delete()
            .eq("organization_id", targetOrgId!);
          if (clienteDoAsaasNovo)
            await deleteCustomer(asaasCustomerId).catch(() => undefined);
          await desfazerContaNova();
        }
      } catch {
        // Sem desfazer, a espera de 10 minutos continua protegendo.
      }
    };

    // 5. Criação de Assinatura no Asaas. Teste de 7 dias: UM por empresa e SÓ
    // no cartão (`lib/teste-gratis.ts`). Pix, recontratação ou documento
    // que já contratou em outra organização pagam a primeira cobrança no ato.
    const { data: mesmasEmpresas, error: historicoError } = await supabase
      .from("organizations")
      .select(OUTRAS_DO_DOCUMENTO)
      .eq("cnpj", cleanCpfCnpj)
      .neq("id", targetOrgId)
      .not("subscriptions.asaas_subscription_id", "is", null)
      .limit(100);
    if (historicoError)
      return NextResponse.json(
        {
          error:
            "Não foi possível conferir o histórico do documento. Nenhuma assinatura foi criada no Asaas.",
        },
        { status: 503 },
      );
    const historico = {
      recontratacao: jaTeveAssinatura,
      outrasComAssinatura: outrasQueGastaramOTeste(mesmasEmpresas),
      formaDePagamento: billingType,
    };
    // Um cartão, um teste: quando o documento ainda daria os 7 dias, o cartão
    // decide. A impressão é RESERVADA antes de criar a assinatura (a chave
    // primária decide a corrida entre duas compras com o mesmo cartão) e
    // devolvida se a assinatura não chegar a ser criada.
    let cartaoJaUsouTeste = false;
    let impressaoReservada: string | null = null;
    if (cartao && temDireitoAoTeste(historico)) {
      const segredo = segredoDaImpressao();
      if (!segredo)
        return NextResponse.json(
          {
            error:
              "Não foi possível conferir o teste grátis. Nenhuma assinatura foi criada no Asaas.",
          },
          { status: 503 },
        );
      const impressao = impressaoDoCartao(cartao.number, segredo);
      const { error: impressaoError } = await supabase
        .from("cartoes_que_usaram_teste")
        .insert({ impressao, organization_id: targetOrgId });
      if (!impressaoError) impressaoReservada = impressao;
      else if (impressaoError.code === "23505") cartaoJaUsouTeste = true;
      else if (
        impressaoError.code === "42P01" ||
        impressaoError.code === "PGRST205"
      ) {
        // O CRM ainda não tem a tabela (migration 0577): a página foi
        // atualizada antes dele. A compra segue com a regra do documento.
      } else
        return NextResponse.json(
          {
            error:
              "Não foi possível conferir o teste grátis. Nenhuma assinatura foi criada no Asaas.",
          },
          { status: 503 },
        );
    }
    const comTeste = temDireitoAoTeste({ ...historico, cartaoJaUsouTeste });
    // Só na corrida (o cartão gastou o teste em outra compra neste instante).
    if (cartao && !comTeste && !aceitaCobrancaHoje) {
      await desfazerTentativa();
      return respostaSemTeste();
    }
    const nextDueDate = primeiraCobranca(comTeste, now);

    const subParams: Parameters<typeof createSubscription>[0] = {
      customer: asaasCustomerId,
      billingType: billingType,
      value: value,
      nextDueDate: nextDueDate,
      cycle: asaasCycle,
      description: `ChatAI Online - Plano ${planName}`,
      externalReference: targetOrgId,
    };

    if (creditCardToken) {
      subParams.creditCardToken = creditCardToken;
      subParams.remoteIp = remoteIp!;
    }

    let subscription: Awaited<ReturnType<typeof createSubscription>>;
    try {
      subscription = await createSubscription(subParams);
    } catch (erro) {
      // A assinatura não nasceu: o cartão não gastou o teste.
      if (impressaoReservada)
        await supabase
          .from("cartoes_que_usaram_teste")
          .delete()
          .eq("impressao", impressaoReservada)
          .eq("organization_id", targetOrgId);
      // O Asaas RESPONDEU que não: nenhuma assinatura nasceu.
      if (erro instanceof ErroDoAsaas && erro.recusaCerta) {
        await desfazerTentativa();
        return cartao && erro.status === 400
          ? NextResponse.json(
              {
                error:
                  "O cartão foi recusado. Confira os dados ou use outro cartão. Nenhuma cobrança foi criada.",
                code: "cartao_recusado",
              },
              { status: 402 },
            )
          : NextResponse.json(
              {
                error:
                  "Não foi possível criar a cobrança agora. Nada foi cobrado. Tente de novo em instantes.",
              },
              { status: 502 },
            );
      }
      // Resposta perdida (rede, erro do lado de lá): a assinatura PODE existir.
      // A reserva fica; a próxima tentativa encontra a perdida pela empresa e a
      // encerra, ou avisa que ela já foi paga, antes de criar outra.
      return NextResponse.json(
        {
          error:
            "Não recebemos a confirmação do pagamento. Aguarde 10 minutos e tente de novo com o mesmo e-mail e senha: antes de cobrar, conferimos se a primeira tentativa valeu.",
          code: "sem_resposta",
        },
        { status: 503 },
      );
    }

    // 6. Registro no Supabase (Status conforme Ajuste 2: trialing ou pending, NUNCA active)
    // O teste de sete dias é só do cartão. A primeira cobrança só vence depois
    // dele; criar assinatura não confirma pagamento.
    // Sem teste, a organização espera a primeira cobrança ser paga (o webhook a
    // marca ativa); o CRM mostra o botão de pagar a fatura em aberto.
    const initialStatus = comTeste ? "trialing" : "pending";

    const subscriptionPayload: Record<string, unknown> = {
      organization_id: targetOrgId,
      plan_type: planSlug,
      seats: seats,
      billing_cycle: billingCycle,
      asaas_customer_id: asaasCustomerId,
      asaas_subscription_id: subscription.id,
      asaas_payment_id: null,
      billing_type: billingType,
      status: initialStatus,
      current_period_start: now.toISOString(),
      current_period_end: expiresAt,
      expires_at: expiresAt,
      // O preço contratado (o e-mail de "plano contratado" e o MRR leem daqui).
      contracted_amount_cents: selecao.cycleCents,
      contracted_currency: "BRL",
      contracted_at: now.toISOString(),
      price_source: "catalogo",
      updated_at: now.toISOString(),
    };

    if (planId) {
      subscriptionPayload.plan_id = planId;
    }

    const { data: savedSubscriptions, error: subError } = await supabase
      .from("subscriptions")
      .update(subscriptionPayload)
      .eq("organization_id", targetOrgId)
      .eq("id", reservationId)
      .eq("status", "suspended")
      .is("asaas_subscription_id", null)
      .select("id");

    if (subError || savedSubscriptions?.length !== 1) {
      return NextResponse.json(
        {
          error:
            "A assinatura foi enviada ao Asaas, mas o vínculo local não foi confirmado. Não repita o pagamento; entre em contato para conferir essa tentativa.",
        },
        { status: 503 },
      );
    }

    // Conta nova: o CRM manda o "confirme seu e-mail" na hora, mesmo que a pessoa
    // feche a página. Só aqui, com a conta firme (antes ela ainda pode ser
    // desfeita). É cortesia: se falhar, a tela de entrada do CRM manda o link.
    if (contaNovaId) {
      try {
        await supabase.rpc("emit_event", {
          p_event_type: "conta.a_confirmar",
          p_entity_kind: "organization",
          p_entity_id: targetOrgId,
          p_payload: { user_id: contaNovaId },
          p_metadata: { source: "checkout" },
          p_organization_id: targetOrgId,
        });
      } catch {
        // sem aviso; o link sai no primeiro acesso
      }
    }

    // 7. Dados de pagamento para Pix
    let pixQrCode: string | null = null;
    let pixPayload: string | null = null;
    let pixLink: string | null = null;
    let firstPaymentId = subscription.id;

    if (billingType === "PIX") {
      try {
        const paymentsRes = await getSubscriptionPayments(subscription.id);
        const firstPay = paymentsRes?.data?.[0];
        if (firstPay?.id) {
          firstPaymentId = firstPay.id;
          pixLink = linkDoAsaas(firstPay.invoiceUrl);
          const qr = await getPixQrCode(firstPay.id);
          pixQrCode = qr.encodedImage;
          pixPayload = qr.payload;
        }
      } catch {
        // O contrato já foi criado. Não repetir cobrança por falha dos detalhes.
      }
    }

    return NextResponse.json({
      ok: true,
      success: true,
      organization_id: targetOrgId,
      asaas_subscription_id: subscription.id,
      payment_id: firstPaymentId,
      pixQrCode,
      pixPayload,
      pixLink,
      status: initialStatus,
      seats,
      value,
      billing_cycle: billingCycle,
    });
  } catch {
    return NextResponse.json(
      {
        error:
          "Não foi possível concluir o checkout. Se a tentativa anterior já foi confirmada, entre na sua conta antes de tentar novamente.",
      },
      { status: 500 },
    );
  }
}
