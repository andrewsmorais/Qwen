import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const m = vi.hoisted(() => ({
  plan: {} as Record<string, unknown>,
  subscription: null as Record<string, unknown> | null,
  customerRecord: null as Record<string, unknown> | null,
  planError: false,
  member: true,
  reservaError: false,
  customerLookupError: false,
  customerSaveError: false,
  zeroUpdatedRows: false,
  updateError: false,
  updates: [] as Record<string, unknown>[],
  inserts: [] as { table: string; value: Record<string, unknown> }[],
  reservedIds: new Set<string>(),
  chamadas: [] as unknown[][],
  rpcs: [] as { fn: string; args: Record<string, unknown> }[],
  criar: vi.fn(),
  createUser: vi.fn(),
  deleteUser: vi.fn(async () => ({ data: null, error: null })),
  deleteCustomer: vi.fn(async () => ({ deleted: true })),
  deletes: [] as { table: string; filters: [string, unknown][] }[],
  noAsaas: vi.fn(),
  deleteSubscription: vi.fn(),
  customer: vi.fn(),
  tokenize: vi.fn(),
  payments: vi.fn(),
  pix: vi.fn(),
  vencimentoEntre: vi.fn(),
  /** Outras organizações com o mesmo documento que já contrataram. */
  outrasEmpresas: [] as { id: string; subscriptions?: unknown }[],
  /** Impressões de cartão que já receberam o teste (`cartoes_que_usaram_teste`). */
  cartoes: new Set<string>(),
  cartoesErro: null as string | null,
}));
vi.mock("@/lib/asaas/client", async (original) => ({
  ErroDoAsaas: (await original<typeof import("../src/lib/asaas/client")>())
    .ErroDoAsaas,
  vencimentoEntre: m.vencimentoEntre,
  createSubscription: m.criar,
  clienteDaOrganizacao: m.customer,
  tokenizeCreditCard: m.tokenize,
  deleteCustomer: m.deleteCustomer,
  assinaturasDaOrganizacao: m.noAsaas,
  deleteSubscription: m.deleteSubscription,
  getSubscriptionPayments: m.payments,
  getPixQrCode: m.pix,
}));
vi.mock("@/lib/supabase", () => ({
  createSupabaseAdmin: () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: "usuario" } }, error: null }),
      admin: { createUser: m.createUser, deleteUser: m.deleteUser },
    },
    rpc: async (fn: string, args: Record<string, unknown>) => {
      m.rpcs.push({ fn, args });
      return { data: null, error: null };
    },
    from: (table: string) => {
      let operation: "read" | "insert" | "update" | "upsert" | "delete" =
        "read";
      let value: Record<string, unknown> = {};
      const filters: [string, unknown][] = [];
      let result: { data: unknown; error: { code: string } | null } | undefined;
      const execute = () => {
        if (result) return result;
        const finish = (data: unknown, code?: string) => {
          result = { data, error: code ? { code } : null };
          return result;
        };
        if (operation === "insert") {
          m.inserts.push({ table, value: structuredClone(value) });
          if (table === "cartoes_que_usaram_teste") {
            if (m.cartoesErro) return finish(null, m.cartoesErro);
            const impressao = String(value.impressao);
            if (m.cartoes.has(impressao)) return finish(null, "23505");
            m.cartoes.add(impressao);
          }
          if (table === "asaas_customers") {
            if (m.customerSaveError) return finish(null, "indisponivel");
            m.customerRecord = structuredClone(value);
          }
          if (table === "subscriptions") {
            const id = String(value.id);
            if (m.reservaError || m.reservedIds.has(id))
              return finish(null, "23505");
            m.reservedIds.add(id);
            m.subscription = {
              asaas_subscription_id: null,
              ...structuredClone(value),
            };
          }
          return finish([{ id: value.id ?? "linha" }]);
        }
        if (operation === "delete") {
          m.deletes.push({ table, filters: [...filters] });
          if (table === "cartoes_que_usaram_teste")
            for (const [key, expected] of filters)
              if (key === "impressao") m.cartoes.delete(String(expected));
          if (
            table === "subscriptions" &&
            filters.every(([key, expected]) => m.subscription?.[key] === expected)
          ) {
            m.reservedIds.delete(String(m.subscription?.id));
            m.subscription = null;
          }
          return finish(null);
        }
        if (operation === "upsert") {
          if (table === "asaas_customers") return finish(null, "42P10");
          return finish([{ id: "linha" }]);
        }
        if (operation === "update") {
          if (m.updateError) return finish(null, "indisponivel");
          const current = m.subscription;
          if (
            m.zeroUpdatedRows ||
            !current ||
            !filters.every(([key, expected]) => current[key] === expected)
          )
            return finish([]);
          m.subscription = { ...current, ...structuredClone(value) };
          return finish([{ id: current.id }]);
        }
        if (table === "organizations")
          return finish(structuredClone(m.outrasEmpresas));
        if (table === "plans")
          return finish(
            structuredClone(m.plan),
            m.planError ? "indisponivel" : undefined,
          );
        if (table === "user_organizations")
          return finish(m.member ? { role: "admin" } : null);
        if (table === "asaas_customers")
          return finish(
            structuredClone(m.customerRecord),
            m.customerLookupError ? "indisponivel" : undefined,
          );
        if (table === "subscriptions")
          return finish(structuredClone(m.subscription));
        if (table === "cartoes_que_usaram_teste") {
          const imp = filters.find(([k]) => k === "impressao")?.[1];
          return finish(m.cartoes.has(String(imp)) ? { impressao: imp } : null);
        }
        return finish(null);
      };
      const q = {
        select: (...args: unknown[]) => {
          m.chamadas.push([table, "select", ...args]);
          return q;
        },
        eq: (key: string, expected: unknown) => {
          m.chamadas.push([table, "eq", key, expected]);
          filters.push([key, expected]);
          return q;
        },
        is: (key: string, expected: unknown) => {
          m.chamadas.push([table, "is", key, expected]);
          filters.push([key, expected]);
          return q;
        },
        limit: () => q,
        // histórico do documento (teste grátis): nenhuma outra empresa contratou
        neq: () => q,
        not: () => q,
        maybeSingle: async () => execute(),
        insert: (input: Record<string, unknown>) => {
          operation = "insert";
          value = input;
          return q;
        },
        update: (input: Record<string, unknown>) => {
          operation = "update";
          value = input;
          m.updates.push(structuredClone(input));
          return q;
        },
        delete: () => {
          operation = "delete";
          return q;
        },
        upsert: (input: Record<string, unknown>) => {
          operation = "upsert";
          value = input;
          return q;
        },
        then: (resolve: (input: unknown) => unknown) =>
          Promise.resolve(execute()).then(resolve),
      };
      return q;
    },
  }),
}));

import { CARTAO_FICTICIO } from "./cartao-ficticio";
import { ErroDoAsaas } from "../src/lib/asaas/client";
import { POST as checkout } from "../src/app/api/asaas/create-payment/route";
import { POST as webhook } from "../src/app/api/asaas/webhook/route";

const ORG = "11111111-1111-4111-8111-111111111111";
const body = {
  organization_id: ORG,
  plan_slug: "impulso",
  billing_cycle: "monthly",
  billing_type: "PIX",
  customer: {
    name: "Cliente Teste",
    email: "cliente@example.com",
    cpfCnpj: "12345678909",
  },
};
/** O teste grátis é só no cartão (19/11/2026, achado 12). */
const cartao = {
  ...body,
  billing_type: "CREDIT_CARD",
  card: CARTAO_FICTICIO,
};
const secret = "segredo-exclusivo-de-teste-sem-valor-real";
/** Hoje no Brasil, o dia da cobrança sem teste. */
const hojeNoBrasil = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format();

beforeEach(() => {
  vi.clearAllMocks();
  m.chamadas = [];
  m.rpcs = [];
  m.updates = [];
  m.inserts = [];
  m.deletes = [];
  m.reservedIds.clear();
  m.subscription = null;
  m.customerRecord = null;
  m.member = true;
  m.planError = false;
  m.reservaError = false;
  m.customerLookupError = false;
  m.customerSaveError = false;
  m.zeroUpdatedRows = false;
  m.updateError = false;
  m.outrasEmpresas = [];
  m.cartoes.clear();
  m.cartoesErro = null;
  m.plan = {
    id: "plano",
    name: "Impulso",
    min_attendants: 1,
    price_monthly: 14990,
    price_quarterly: 40473,
    price_yearly: 143904,
  };
  m.criar.mockResolvedValue({ id: "sub_teste" });
  m.noAsaas.mockResolvedValue([]);
  m.deleteSubscription.mockResolvedValue({ deleted: true });
  m.tokenize.mockResolvedValue({ creditCardToken: "token-ficticio" });
  m.customer.mockResolvedValue({ id: "cus_teste" });
  m.payments.mockResolvedValue({ data: [] });
  vi.stubEnv("ASAAS_WEBHOOK_SECRET", secret);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "chave-de-teste-sem-valor");
  // O cartão exige origem atestada; em desenvolvimento, contra o sandbox, o
  // localhost conta (lib/asaas/origem-cartao.ts).
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("ASAAS_BASE_URL", "https://api-sandbox.asaas.com");
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw new Error("Rede proibida neste teste");
    }),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
const request = (
  data: unknown,
  headers: Record<string, string> = { authorization: "Bearer sessao-de-teste" },
) =>
  new NextRequest("http://localhost/api", {
    method: "POST",
    body: JSON.stringify(data),
    headers: { "content-type": "application/json", ...headers },
  });

describe("um teste grátis por empresa (11/11/2026)", () => {
  it("documento que já contratou em outra organização: sem 7 dias, cobrança hoje e status pending", async () => {
    m.outrasEmpresas = [{ id: "outra-org" }];
    const res = await checkout(request(body));
    expect(res.status).toBe(200);
    const hoje = hojeNoBrasil();
    expect(m.criar).toHaveBeenCalledWith(expect.objectContaining({ nextDueDate: hoje }));
    expect(m.updates[0]).toMatchObject({ status: "pending" });
    expect(await res.json()).toMatchObject({ status: "pending" });
  });

  it("controle: documento novo no cartão ganha os 7 dias (trialing, cobrança daqui a 7 dias)", async () => {
    const res = await checkout(request(cartao));
    expect(res.status).toBe(200);
    const em7 = new Date(Date.now() + 7 * 86_400_000).toISOString().split("T")[0];
    expect(m.criar).toHaveBeenCalledWith(expect.objectContaining({ nextDueDate: em7 }));
    expect(m.updates[0]).toMatchObject({ status: "trialing" });
  });

  it("documento novo no Pix: sem teste, cobrança hoje e status pending", async () => {
    const res = await checkout(request(body));
    expect(res.status).toBe(200);
    const hoje = hojeNoBrasil();
    expect(m.criar).toHaveBeenCalledWith(expect.objectContaining({ nextDueDate: hoje }));
    expect(m.updates[0]).toMatchObject({ status: "pending" });
  });
});

describe("checkout sem nenhuma chamada financeira real", () => {
  it.each([
    ["monthly", 149.9],
    ["quarterly", 404.73],
    ["yearly", 1439.04],
  ])("Impulso %s cobra o ciclo completo do plano", async (cycle, value) => {
    const res = await checkout(
      request({ ...cartao, billing_cycle: cycle, value: 0.01 }),
    );
    expect(res.status).toBe(200);
    expect(m.criar).toHaveBeenCalledWith(
      expect.objectContaining({ value, cycle: String(cycle).toUpperCase() }),
    );
    expect(m.updates[0]).toMatchObject({
      organization_id: ORG,
      plan_id: "plano",
      plan_type: "impulso",
      seats: 1,
      status: "trialing",
      asaas_payment_id: null,
    });
    expect(m.chamadas).toContainEqual([
      "user_organizations",
      "is",
      "revoked_at",
      null,
    ]);
  });
  it("catálogo divergente falha antes de criar conta ou assinatura", async () => {
    m.plan.price_monthly = 24700;
    expect((await checkout(request(body))).status).toBe(503);
    expect(m.criar).not.toHaveBeenCalled();
    expect(m.createUser).not.toHaveBeenCalled();
  });
  it.each([2, 3, 1.5, "3", 1001])(
    "preço é por plano: rejeita quantidade de atendentes %s antes de efeito",
    async (attendants) => {
      expect((await checkout(request({ ...body, attendants }))).status).toBe(
        400,
      );
      expect(m.criar).not.toHaveBeenCalled();
    },
  );
  it("não associa organização sem sessão", async () => {
    expect((await checkout(request(body, {}))).status).toBe(401);
    expect(m.criar).not.toHaveBeenCalled();
  });
  it("não aceita vínculo revogado ou ausente", async () => {
    m.member = false;
    expect((await checkout(request(body))).status).toBe(403);
    expect(m.criar).not.toHaveBeenCalled();
  });
  it("reserva duplicada não cria segunda assinatura", async () => {
    m.reservaError = true;
    expect((await checkout(request(body))).status).toBe(409);
    expect(m.criar).not.toHaveBeenCalled();
  });
  it("assinatura anterior não é substituída por uma segunda cobrança", async () => {
    m.subscription = { id: "antiga" };
    expect((await checkout(request(body))).status).toBe(409);
    expect(m.criar).not.toHaveBeenCalled();
  });
  it("reserva usa PK determinística e situação válida no schema atual", async () => {
    expect((await checkout(request(body))).status).toBe(200);
    const reserva = m.inserts.find(
      (item) => item.table === "subscriptions",
    )!.value;
    expect(reserva).toMatchObject({
      organization_id: ORG,
      status: "suspended",
    });
    expect(reserva.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(m.chamadas).toContainEqual([
      "subscriptions",
      "eq",
      "id",
      reserva.id,
    ]);
    expect(m.chamadas).toContainEqual([
      "subscriptions",
      "eq",
      "status",
      "suspended",
    ]);
    expect(m.chamadas).toContainEqual([
      "subscriptions",
      "is",
      "asaas_subscription_id",
      null,
    ]);
  });
  it("duas abas da mesma organização disputam a mesma PK antes do Asaas", async () => {
    const responses = await Promise.all([
      checkout(request(body)),
      checkout(request(body)),
    ]);
    expect(responses.map((res) => res.status).sort()).toEqual([200, 409]);
    expect(m.criar).toHaveBeenCalledTimes(1);
    const reservas = m.inserts.filter((item) => item.table === "subscriptions");
    expect(reservas).toHaveLength(2);
    expect(reservas[0]!.value.id).toBe(reservas[1]!.value.id);
  });
  it("update sem linhas não anuncia assinatura vinculada", async () => {
    m.zeroUpdatedRows = true;
    const res = await checkout(request(body));
    expect(res.status).toBe(503);
    expect(m.criar).toHaveBeenCalledTimes(1);
    expect(m.subscription?.status).toBe("suspended");
    expect(await res.json()).not.toHaveProperty("success", true);
  });
  it("falha ao consultar cliente impede criar cliente e assinatura externos", async () => {
    m.customerLookupError = true;
    expect((await checkout(request(body))).status).toBe(503);
    expect(m.customer).not.toHaveBeenCalled();
    expect(m.criar).not.toHaveBeenCalled();
  });
  it("falha ao persistir cliente impede criar assinatura externa", async () => {
    m.customerSaveError = true;
    expect((await checkout(request(body))).status).toBe(503);
    expect(m.customer).toHaveBeenCalledTimes(1);
    expect(m.criar).not.toHaveBeenCalled();
  });
  it("reutiliza cliente existente sem criar outro no Asaas", async () => {
    m.customerRecord = { asaas_customer_id: "cus_existente" };
    expect((await checkout(request(body))).status).toBe(200);
    expect(m.customer).not.toHaveBeenCalled();
    expect(m.criar).toHaveBeenCalledWith(
      expect.objectContaining({ customer: "cus_existente" }),
    );
  });
});

describe("um cartão, um teste grátis (03/12/2026)", () => {
  const em7 = () =>
    new Date(Date.now() + 7 * 86_400_000).toISOString().split("T")[0];
  const hoje = hojeNoBrasil;

  it("o primeiro uso do cartão ganha os 7 dias e guarda só a impressão", async () => {
    expect((await checkout(request(cartao))).status).toBe(200);
    expect(m.criar).toHaveBeenCalledWith(
      expect.objectContaining({ nextDueDate: em7() }),
    );
    const gravado = m.inserts.find((i) => i.table === "cartoes_que_usaram_teste");
    expect(gravado?.value).toMatchObject({ organization_id: ORG });
    expect(String(gravado?.value.impressao)).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(gravado)).not.toContain("4111111111111111");
  });

  it("o mesmo cartão com OUTRO documento paga hoje, sem teste (status pending)", async () => {
    expect((await checkout(request(cartao))).status).toBe(200);
    m.criar.mockClear();
    m.subscription = null;
    m.reservedIds.clear();
    m.customerRecord = null;
    const outroDocumento = {
      ...cartao,
      aceita_cobranca_hoje: true,
      customer: { ...cartao.customer, cpfCnpj: "98765432100" },
    };
    const res = await checkout(request(outroDocumento));
    expect(res.status).toBe(200);
    expect(m.criar).toHaveBeenCalledWith(
      expect.objectContaining({ nextDueDate: hoje() }),
    );
    expect(await res.json()).toMatchObject({ status: "pending" });
  });

  it("cartão diferente segue com teste (controle)", async () => {
    m.cartoes.add("f".repeat(64));
    expect((await checkout(request(cartao))).status).toBe(200);
    expect(m.criar).toHaveBeenCalledWith(
      expect.objectContaining({ nextDueDate: em7() }),
    );
  });

  it("se a assinatura não nasce no Asaas, o cartão não gasta o teste", async () => {
    m.criar.mockRejectedValueOnce(new Error("asaas fora"));
    expect((await checkout(request(cartao))).status).toBe(503);
    expect(m.cartoes.size).toBe(0);
  });

  it("documento que já usou: o cartão nem é gravado", async () => {
    m.outrasEmpresas = [{ id: "outra-org" }];
    const aceito = { ...cartao, aceita_cobranca_hoje: true };
    expect((await checkout(request(aceito))).status).toBe(200);
    expect(m.inserts.some((i) => i.table === "cartoes_que_usaram_teste")).toBe(false);
  });

  it("CRM sem a tabela ainda (página atualizada antes): segue pela regra do documento", async () => {
    m.cartoesErro = "PGRST205";
    expect((await checkout(request(cartao))).status).toBe(200);
    expect(m.criar).toHaveBeenCalledWith(
      expect.objectContaining({ nextDueDate: em7() }),
    );
  });

  it("banco fora ao conferir o cartão: nenhuma assinatura no Asaas", async () => {
    m.cartoesErro = "indisponivel";
    expect((await checkout(request(cartao))).status).toBe(503);
    expect(m.criar).not.toHaveBeenCalled();
  });
});

describe("conta nova pelo checkout nasce com o e-mail a confirmar (03/12/2026)", () => {
  it("createUser leva a marca email_a_confirmar em app_metadata", async () => {
    m.createUser.mockResolvedValue({ data: { user: null }, error: { message: "parar aqui" } });
    const { organization_id: _org, ...semOrg } = body;
    void _org;
    await checkout(
      request({ ...semOrg, password: "senha-forte-123" }, {}),
    );
    expect(m.createUser).toHaveBeenCalledWith(
      expect.objectContaining({ app_metadata: { email_a_confirmar: true } }),
    );
  });
});

describe("cliente do Asaas é da organização, e o cartão é salvo nele (03/12/2026)", () => {
  it("cliente novo é achado ou criado pelo id da organização, nunca pelo CPF/CNPJ", async () => {
    expect((await checkout(request(body))).status).toBe(200);
    expect(m.customer).toHaveBeenCalledTimes(1);
    expect(m.customer).toHaveBeenCalledWith(
      expect.objectContaining({ externalReference: ORG, cpfCnpj: "12345678909" }),
    );
  });
  it("o cartão é salvo no MESMO cliente que recebe a assinatura, e o token vai para ela", async () => {
    m.customer.mockResolvedValue({ id: "cus_da_org" });
    m.tokenize.mockResolvedValue({ creditCardToken: "token-da-org" });
    expect((await checkout(request(cartao))).status).toBe(200);
    expect(m.tokenize).toHaveBeenCalledWith(
      expect.objectContaining({
        customer: "cus_da_org",
        remoteIp: "127.0.0.1",
        creditCard: expect.objectContaining({ expiryYear: "2035" }),
      }),
    );
    expect(m.criar).toHaveBeenCalledWith(
      expect.objectContaining({
        customer: "cus_da_org",
        creditCardToken: "token-da-org",
      }),
    );
  });
  it("token mandado pelo navegador é ignorado: só vale o que o servidor salvou", async () => {
    expect(
      (await checkout(request({ ...cartao, credit_card_token: "token-alheio" })))
        .status,
    ).toBe(200);
    expect(m.criar).toHaveBeenCalledWith(
      expect.objectContaining({ creditCardToken: "token-ficticio" }),
    );
  });
  it("cartão sem dados é recusado antes de conta, cliente ou cobrança", async () => {
    const { card: _semCartao, ...semCartao } = cartao;
    void _semCartao;
    expect((await checkout(request(semCartao))).status).toBe(400);
    expect(m.customer).not.toHaveBeenCalled();
    expect(m.tokenize).not.toHaveBeenCalled();
    expect(m.createUser).not.toHaveBeenCalled();
  });
  it.each([
    { card_number: "12" },
    { ccv: "1" },
    { expiry_month: "13" },
    { expiry_year: "20" },
    { holder_info: {} },
  ])("campo de cartão inválido %j não chega ao Asaas", async (troca) => {
    const res = await checkout(
      request({ ...cartao, card: { ...cartao.card, ...troca } }),
    );
    expect(res.status).toBe(400);
    expect(m.customer).not.toHaveBeenCalled();
    expect(m.tokenize).not.toHaveBeenCalled();
    expect(m.criar).not.toHaveBeenCalled();
  });
  it("cartão recusado: nada é reservado nem cobrado, e o erro do Asaas não vaza", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    m.tokenize.mockRejectedValueOnce(new Error("detalhe-financeiro-ficticio"));
    const res = await checkout(request(cartao));
    expect(res.status).toBe(402);
    expect(await res.text()).not.toContain("detalhe-financeiro-ficticio");
    expect(log).not.toHaveBeenCalled();
    expect(m.criar).not.toHaveBeenCalled();
    expect(m.reservedIds.size).toBe(0);
    expect(m.subscription).toBeFalsy();
    log.mockRestore();
  });
});

describe("cartão recusado numa conta NOVA desfaz tudo (auditoria run-7, 20/12/2026)", () => {
  const novo = () => {
    const { organization_id: _org, ...semOrg } = cartao;
    void _org;
    return { ...semOrg, password: "senha-forte-123" };
  };
  it("conta, empresa e cliente do Asaas criados por este pedido saem junto", async () => {
    m.createUser.mockResolvedValue({ data: { user: { id: "usuario-novo" } }, error: null });
    m.customer.mockResolvedValue({ id: "cus_novo" });
    m.tokenize.mockRejectedValueOnce(new Error("recusado"));
    const res = await checkout(request(novo(), {}));
    expect(res.status).toBe(402);
    expect(m.deleteCustomer).toHaveBeenCalledWith("cus_novo");
    expect(m.deleteUser).toHaveBeenCalledWith("usuario-novo");
    const tabelas = m.deletes.map((d) => d.table);
    expect(tabelas).toContain("asaas_customers");
    expect(tabelas).toContain("organizations");
    expect(m.criar).not.toHaveBeenCalled();
  });
  it("conta nova: avisa o CRM para mandar a confirmação de e-mail na hora", async () => {
    m.createUser.mockResolvedValue({ data: { user: { id: "usuario-novo" } }, error: null });
    m.customer.mockResolvedValue({ id: "cus_novo" });
    const res = await checkout(request(novo(), {}));
    expect(res.status).toBe(200);
    const avisos = m.rpcs.filter((r) => r.args.p_event_type === "conta.a_confirmar");
    expect(avisos).toHaveLength(1);
    expect(avisos[0]!.args.p_payload).toEqual({ user_id: "usuario-novo" });
  });
  it("controle: quem já tinha conta não recebe outro pedido de confirmação", async () => {
    expect((await checkout(request(cartao))).status).toBe(200);
    expect(m.rpcs.filter((r) => r.args.p_event_type === "conta.a_confirmar")).toHaveLength(0);
  });
  it("controle: conta que JÁ existia (logada) não é apagada quando o cartão é recusado", async () => {
    m.tokenize.mockRejectedValueOnce(new Error("recusado"));
    const res = await checkout(request(cartao));
    expect(res.status).toBe(402);
    expect(m.deleteUser).not.toHaveBeenCalled();
    expect(m.deleteCustomer).not.toHaveBeenCalled();
    expect(m.deletes.map((d) => d.table)).not.toContain("organizations");
  });
});

describe("webhook autenticado preserva o plano e acompanha a cobrança", () => {
  beforeEach(() => {
    m.subscription = {
      id: "contrato",
      organization_id: ORG,
      asaas_subscription_id: "sub_teste",
      billing_cycle: "quarterly",
      status: "trialing",
      current_period_start: "2026-10-16T00:00:00.000Z",
      current_period_end: "2026-10-23T00:00:00.000Z",
      updated_at: "2026-10-16T00:00:00Z",
    };
  });
  const event = (name: string) => ({
    event: name,
    payment: {
      subscription: "sub_teste",
      id: "pay_teste",
      dueDate: "2026-10-23",
    },
    subscription: { id: "sub_teste", status: "ACTIVE" },
  });
  const send = (name: string) =>
    webhook(request(event(name), { "asaas-access-token": secret }));
  it("recusa token inválido antes de escrever", async () => {
    expect((await webhook(request(event("PAYMENT_RECEIVED"), {}))).status).toBe(
      401,
    );
    expect(m.updates).toEqual([]);
  });
  it.each([
    "SUBSCRIPTION_CREATED",
    "SUBSCRIPTION_UPDATED",
    "PAYMENT_CREATED",
    "PAYMENT_AUTHORIZED",
    "SUBSCRIPTION_SPLIT_DISABLED",
  ])("%s não significa pagamento", async (name) => {
    expect((await send(name)).status).toBe(200);
    expect(m.updates).toEqual([]);
  });
  it.each(["PAYMENT_CONFIRMED", "PAYMENT_RECEIVED"])(
    "%s renova três meses sem mudar plano ou vagas",
    async (name) => {
      expect((await send(name)).status).toBe(200);
      expect(m.updates[0]).toMatchObject({
        status: "active",
        current_period_end: "2027-01-23T00:00:00.000Z",
      });
      expect(m.updates[0]).not.toHaveProperty("plan_id");
      expect(m.updates[0]).not.toHaveProperty("seats");
      expect(m.chamadas).toContainEqual([
        "subscriptions",
        "eq",
        "organization_id",
        ORG,
      ]);
    },
  );
  it.each(["PAYMENT_REFUNDED", "PAYMENT_CHARGEBACK_REQUESTED"])(
    "%s suspende sem apagar a organização",
    async (name) => {
      expect((await send(name)).status).toBe(200);
      expect(m.subscription).toMatchObject({
        status: "suspended",
        organization_id: ORG,
        current_period_end: "2027-01-23T00:00:00.000Z",
      });
    },
  );
  it("só o estorno avisa o CRM; a contestação não", async () => {
    expect((await send("PAYMENT_REFUNDED")).status).toBe(200);
    expect(m.rpcs).toHaveLength(1);
    expect(m.rpcs[0]).toMatchObject({
      fn: "emit_event",
      args: {
        p_event_type: "reembolso.confirmado",
        p_entity_kind: "subscription",
        p_organization_id: ORG,
      },
    });
    m.rpcs = [];
    expect((await send("PAYMENT_CHARGEBACK_REQUESTED")).status).toBe(200);
    expect(m.rpcs).toHaveLength(0);
  });
  it.each([
    ["PAYMENT_REFUNDED", "PAYMENT_CONFIRMED"],
    ["PAYMENT_CHARGEBACK_REQUESTED", "PAYMENT_RECEIVED"],
  ])(
    "%s seguido de %s atrasado mantém suspensão",
    async (suspensao, confirmacao) => {
      expect((await send("PAYMENT_CONFIRMED")).status).toBe(200);
      expect((await send(suspensao)).status).toBe(200);
      const writes = m.updates.length;
      expect((await send(confirmacao)).status).toBe(200);
      expect(m.updates).toHaveLength(writes);
      expect(m.subscription).toMatchObject({
        status: "suspended",
        current_period_end: "2027-01-23T00:00:00.000Z",
      });
    },
  );
  it("estorno antes da primeira confirmação reserva o período e impede replay", async () => {
    expect((await send("PAYMENT_REFUNDED")).status).toBe(200);
    expect((await send("PAYMENT_CONFIRMED")).status).toBe(200);
    expect(m.updates).toHaveLength(1);
    expect(m.subscription).toMatchObject({
      status: "suspended",
      current_period_end: "2027-01-23T00:00:00.000Z",
    });
  });
  it.each(["SUBSCRIPTION_INACTIVATED", "SUBSCRIPTION_DELETED"])(
    "%s cancela recorrência preservando período já contratado",
    async (name) => {
      expect((await send(name)).status).toBe(200);
      expect(m.updates[0]).toMatchObject({ status: "canceled" });
      expect(m.updates[0]).not.toHaveProperty("current_period_end");
    },
  );
  it.each(["suspended", "past_due"])(
    "cancelamento não converte %s em canceled com acesso futuro",
    async (status) => {
      m.subscription!.status = status;
      m.subscription!.current_period_end = "2027-01-23T00:00:00.000Z";
      expect((await send("SUBSCRIPTION_DELETED")).status).toBe(200);
      expect(m.subscription!.status).toBe(status);
      expect(m.subscription!.canceled_at).toEqual(expect.any(String));
    },
  );
  it("confirmação posterior preserva cancelamento e somente credita período pago", async () => {
    expect((await send("SUBSCRIPTION_DELETED")).status).toBe(200);
    expect((await send("PAYMENT_CONFIRMED")).status).toBe(200);
    expect(m.subscription).toMatchObject({
      status: "canceled",
      current_period_end: "2027-01-23T00:00:00.000Z",
    });
  });
  it("assinatura desconhecida nunca é vinculada por externalReference", async () => {
    m.subscription = null;
    expect((await send("PAYMENT_RECEIVED")).status).toBe(200);
    expect(m.updates).toEqual([]);
  });
  it("evento de período antigo não encurta período pago posterior", async () => {
    m.subscription!.current_period_end = "2028-01-01T00:00:00Z";
    await send("PAYMENT_RECEIVED");
    expect(m.updates).toEqual([]);
  });
  it("webhook com update sem linhas pede reentrega", async () => {
    m.zeroUpdatedRows = true;
    expect((await send("PAYMENT_RECEIVED")).status).toBe(503);
    expect(m.subscription!.status).toBe("trialing");
  });
});

describe("segunda auditoria do checkout (24/12/2026)", () => {
  const em7 = () =>
    new Date(Date.now() + 7 * 86_400_000).toISOString().split("T")[0];
  const semOrg = () => {
    const { organization_id: _org, ...resto } = cartao;
    void _org;
    return { ...resto, password: "senha-forte-123" };
  };
  /** Reserva de uma tentativa que caiu no meio, há 20 minutos. */
  const presa = () => ({
    id: "linha",
    organization_id: ORG,
    status: "suspended",
    asaas_subscription_id: null,
    current_period_end: null,
    canceled_at: null,
    updated_at: new Date(Date.now() - 20 * 60_000).toISOString(),
  });

  it("cartão que já usou o teste: avisa ANTES, sem criar nem cobrar nada", async () => {
    expect((await checkout(request(cartao))).status).toBe(200);
    m.criar.mockClear();
    m.customer.mockClear();
    m.tokenize.mockClear();
    m.inserts = [];
    const res = await checkout(
      request({
        ...semOrg(),
        customer: { ...cartao.customer, cpfCnpj: "98765432100" },
      }, {}),
    );
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "sem_teste" });
    expect(m.createUser).not.toHaveBeenCalled();
    expect(m.customer).not.toHaveBeenCalled();
    expect(m.tokenize).not.toHaveBeenCalled();
    expect(m.criar).not.toHaveBeenCalled();
    expect(m.inserts).toEqual([]);
  });

  it("documento que já contratou: também avisa antes no cartão", async () => {
    m.outrasEmpresas = [{ id: "outra-org" }];
    const res = await checkout(request(cartao));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "sem_teste" });
    expect(m.criar).not.toHaveBeenCalled();
  });

  it("tentativa que falhou no meio não gasta o teste: a segunda ganha os 7 dias", async () => {
    m.subscription = presa();
    expect((await checkout(request(cartao))).status).toBe(200);
    expect(m.criar).toHaveBeenCalledWith(
      expect.objectContaining({ nextDueDate: em7() }),
    );
  });

  it("assinatura perdida no Asaas é encerrada ANTES de criar outra (sem cobrança dupla)", async () => {
    m.subscription = presa();
    m.noAsaas.mockResolvedValue([{ id: "sub_perdida", status: "ACTIVE" }]);
    expect((await checkout(request(cartao))).status).toBe(200);
    expect(m.deleteSubscription).toHaveBeenCalledWith("sub_perdida");
    expect(m.deleteSubscription.mock.invocationCallOrder[0]).toBeLessThan(
      m.criar.mock.invocationCallOrder[0]!,
    );
  });

  it("assinatura perdida que JÁ FOI PAGA: não apaga nem cobra de novo", async () => {
    m.subscription = presa();
    m.noAsaas.mockResolvedValue([{ id: "sub_paga", status: "ACTIVE" }]);
    m.payments.mockResolvedValue({ data: [{ id: "pay_1", status: "CONFIRMED" }] });
    const res = await checkout(request(cartao));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "pagamento_sem_vinculo" });
    expect(m.deleteSubscription).not.toHaveBeenCalled();
    expect(m.criar).not.toHaveBeenCalled();
  });

  it("outra aba ganhou a reserva: não encerra assinatura nenhuma", async () => {
    m.subscription = presa();
    m.noAsaas.mockResolvedValue([{ id: "sub_da_outra_aba", status: "ACTIVE" }]);
    m.zeroUpdatedRows = true;
    expect((await checkout(request(cartao))).status).toBe(409);
    expect(m.deleteSubscription).not.toHaveBeenCalled();
    expect(m.criar).not.toHaveBeenCalled();
  });

  it("não deu para encerrar ou conferir a anterior: não cria outra", async () => {
    m.subscription = presa();
    m.noAsaas.mockResolvedValue([{ id: "sub_perdida", status: "ACTIVE" }]);
    m.deleteSubscription.mockRejectedValueOnce(new Error("fora"));
    expect((await checkout(request(cartao))).status).toBe(503);
    m.subscription = presa();
    m.noAsaas.mockRejectedValueOnce(new Error("fora"));
    expect((await checkout(request(cartao))).status).toBe(503);
    expect(m.criar).not.toHaveBeenCalled();
  });

  it("CPF com dígito errado é recusado antes de criar a conta", async () => {
    const res = await checkout(
      request({ ...semOrg(), customer: { ...cartao.customer, cpfCnpj: "12345678900" } }, {}),
    );
    expect(res.status).toBe(400);
    expect(m.createUser).not.toHaveBeenCalled();
  });

  it("o Asaas recusou o cadastro: a conta nova sai junto", async () => {
    m.createUser.mockResolvedValue({ data: { user: { id: "usuario-novo" } }, error: null });
    m.customer.mockRejectedValueOnce(new Error("telefone inválido"));
    expect((await checkout(request(semOrg(), {}))).status).toBe(502);
    expect(m.deleteUser).toHaveBeenCalledWith("usuario-novo");
    expect(m.deletes.map((d) => d.table)).toContain("organizations");
  });

  const aviso = (nome: string, assinatura: string) =>
    webhook(
      request(
        {
          event: nome,
          payment: {
            subscription: assinatura,
            id: "pay_teste",
            dueDate: "2026-12-24",
            externalReference: ORG,
          },
        },
        { "asaas-access-token": secret },
      ),
    );

  it("reembolso encerra a recorrência no Asaas; já cancelada, não tenta de novo", async () => {
    m.subscription = {
      id: "contrato",
      organization_id: ORG,
      asaas_subscription_id: "sub_teste",
      billing_cycle: "monthly",
      status: "active",
      current_period_start: "2026-12-24T00:00:00.000Z",
      current_period_end: "2027-01-24T00:00:00.000Z",
      canceled_at: null,
      updated_at: "2026-12-24T00:00:00Z",
    };
    expect((await aviso("PAYMENT_REFUNDED", "sub_teste")).status).toBe(200);
    expect(m.deleteSubscription).toHaveBeenCalledExactlyOnceWith("sub_teste");
    m.subscription.canceled_at = "2026-12-24T01:00:00Z";
    expect((await aviso("PAYMENT_REFUNDED", "sub_teste")).status).toBe(200);
    expect(m.deleteSubscription).toHaveBeenCalledTimes(1);
  });
});

describe("auditoria run-11 (30/12/2026)", () => {
  const contaNova = (dados: Record<string, unknown>) => {
    const { organization_id: _org, ...resto } = dados;
    void _org;
    m.createUser.mockResolvedValue({
      data: { user: { id: "usuario-novo" } },
      error: null,
    });
    return request({ ...resto, password: "senha-forte-123" }, {});
  };
  const cancelada = {
    id: "linha",
    organization_id: ORG,
    status: "canceled",
    plan_type: "essencial",
    asaas_subscription_id: "sub_antiga",
    asaas_payment_id: "pay_antigo",
    current_period_end: "2026-01-01T00:00:00.000Z",
    canceled_at: "2025-12-20T00:00:00.000Z",
    updated_at: "2025-12-20T00:00:00.000Z",
    extras: ["ligacoes"],
  };

  it("PG-1: o dono da conta nasce com o vínculo aceito (senão nenhum e-mail sai)", async () => {
    expect((await checkout(contaNova(cartao))).status).toBe(200);
    const vinculo = m.inserts.find((i) => i.table === "user_organizations");
    expect(Date.parse(String(vinculo?.value.accepted_at))).not.toBeNaN();
  });

  it("PG-3: cartão recusado ao criar a assinatura desfaz a conta nova e diz o motivo", async () => {
    m.criar.mockRejectedValueOnce(new ErroDoAsaas("não autorizada", 400));
    const res = await checkout(contaNova(cartao));
    expect(res.status).toBe(402);
    expect((await res.json()).error).toContain("O cartão foi recusado");
    expect(m.subscription).toBeNull();
    expect(m.deleteUser).toHaveBeenCalledWith("usuario-novo");
    expect(m.deleteCustomer).toHaveBeenCalledWith("cus_teste");
    expect(m.cartoes.size).toBe(0);
  });

  it("PG-3: quem já tinha conta recebe a linha de volta e tenta outro cartão na hora", async () => {
    m.subscription = structuredClone(cancelada);
    const pedido = () => request({ ...cartao, aceita_cobranca_hoje: true });
    m.criar.mockRejectedValueOnce(new ErroDoAsaas("não autorizada", 400));
    expect((await checkout(pedido())).status).toBe(402);
    expect(m.subscription).toMatchObject(cancelada);
    // Tudo o que a reserva sobrescreve foi lido antes, para poder voltar.
    const lidas = String(
      m.chamadas.find((c) => c[0] === "subscriptions" && c[1] === "select")?.[2],
    ).split(", ");
    for (const campo of Object.keys(m.updates[0]!))
      if (campo !== "organization_id") expect(lidas).toContain(campo);
    expect(m.deleteUser).not.toHaveBeenCalled();
    expect((await checkout(pedido())).status).toBe(200);
  });

  it.each([
    ["rede caiu", new Error("fetch failed")],
    ["erro do lado do Asaas", new ErroDoAsaas("erro", 502)],
  ])("PG-3: resposta perdida (%s) não desfaz nada nem deixa cobrar de novo", async (_n, erro) => {
    m.criar.mockRejectedValueOnce(erro);
    const res = await checkout(contaNova(cartao));
    expect(res.status).toBe(503);
    expect(m.deleteUser).not.toHaveBeenCalled();
    expect(m.subscription).toMatchObject({
      status: "suspended",
      asaas_subscription_id: null,
    });
    m.criar.mockClear();
    const org = String(m.subscription!.organization_id);
    const outra = await checkout(request({ ...cartao, organization_id: org }));
    expect(outra.status).toBe(409);
    expect(await outra.json()).toMatchObject({ code: "tentativa_em_andamento" });
    expect(m.criar).not.toHaveBeenCalled();
  });

  it("PG-4: a resposta do Pix leva o código e só um link do próprio Asaas", async () => {
    m.pix.mockResolvedValue({ encodedImage: "x", payload: "000201pix" });
    m.payments.mockResolvedValue({
      data: [{ id: "pay_1", status: "PENDING", invoiceUrl: "https://www.asaas.com/i/1" }],
    });
    expect(await (await checkout(request(body))).json()).toMatchObject({
      payment_id: "pay_1",
      pixPayload: "000201pix",
      pixLink: "https://www.asaas.com/i/1",
    });
    m.subscription = null;
    m.reservedIds.clear();
    m.payments.mockResolvedValue({
      data: [{ id: "pay_1", status: "PENDING", invoiceUrl: "https://asaas.com.evil.example/i" }],
    });
    expect((await (await checkout(request(body))).json()).pixLink).toBeNull();
  });

  describe("PG-5: vencimento no último dia do mês", () => {
    const pagar = (dueDate: string, id = "pay_fev") =>
      webhook(
        request(
          {
            event: "PAYMENT_CONFIRMED",
            payment: { id, subscription: "sub_teste", dueDate },
          },
          { "asaas-access-token": secret },
        ),
      );
    beforeEach(() => {
      m.subscription = {
        id: "assinatura",
        organization_id: ORG,
        asaas_subscription_id: "sub_teste",
        billing_cycle: "monthly",
        status: "active",
        canceled_at: null,
        current_period_start: "2027-01-31T00:00:00.000Z",
        current_period_end: "2027-02-28T00:00:00.000Z",
        updated_at: "u",
      };
    });
    it.each(["2027-03-28", "2027-03-31"])("vale o vencimento que o Asaas marcou (%s)", async (d) => {
      m.vencimentoEntre.mockResolvedValue(d);
      expect((await pagar("2027-02-28")).status).toBe(200);
      expect(m.vencimentoEntre).toHaveBeenCalledWith("sub_teste", "2027-03-28", "2027-03-31");
      expect(m.subscription!.current_period_end).toBe(`${d}T00:00:00.000Z`);
    });
    it("sem resposta do Asaas, quem está em dia não perde o acesso", async () => {
      m.vencimentoEntre.mockRejectedValue(new Error("fora"));
      expect((await pagar("2027-02-28")).status).toBe(200);
      expect(m.subscription!.current_period_end).toBe("2027-03-31T00:00:00.000Z");
    });
    it("o segundo aviso do mesmo pagamento não muda a data", async () => {
      m.vencimentoEntre.mockResolvedValue("2027-03-28");
      await pagar("2027-02-28");
      m.vencimentoEntre.mockRejectedValue(new Error("fora"));
      expect((await pagar("2027-02-28")).status).toBe(200);
      expect(m.subscription!.current_period_end).toBe("2027-03-28T00:00:00.000Z");
    });
    it("estorno antes da confirmação continua valendo com o Asaas fora", async () => {
      const estorno = {
        event: "PAYMENT_REFUNDED",
        payment: { id: "pay_fev", subscription: "sub_teste", dueDate: "2027-02-28" },
      };
      await webhook(request(estorno, { "asaas-access-token": secret }));
      m.vencimentoEntre.mockRejectedValue(new Error("fora"));
      await pagar("2027-02-28");
      expect(m.subscription!.status).toBe("suspended");
    });
    it("controle: dia comum não consulta o Asaas", async () => {
      m.subscription!.current_period_end = "2027-02-10T00:00:00.000Z";
      await pagar("2027-02-10");
      expect(m.vencimentoEntre).not.toHaveBeenCalled();
      expect(m.subscription!.current_period_end).toBe("2027-03-10T00:00:00.000Z");
    });
  });

  describe("PG-7: Pix nunca pago não gasta o teste", () => {
    const pix = {
      ...cancelada,
      status: "pending",
      billing_type: "PIX",
      asaas_subscription_id: "sub_pix",
      asaas_payment_id: null as string | null,
    };
    it("desistiu do Pix e voltou no cartão: ganha os 7 dias", async () => {
      m.subscription = structuredClone(pix);
      m.noAsaas.mockResolvedValue([{ id: "sub_pix", status: "INACTIVE", deleted: true }]);
      const res = await checkout(request(cartao));
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ status: "trialing" });
    });
    it.each([
      ["Pix que foi pago", { asaas_payment_id: "pay_1" }, []],
      ["teste no cartão que atrasou", { billing_type: "CREDIT_CARD", status: "past_due" }, []],
      ["outra assinatura antes desta", {}, [{ id: "sub_velha", deleted: true }]],
    ])("controle: %s segue sem teste", async (_n, muda, noAsaas) => {
      m.subscription = { ...structuredClone(pix), ...muda };
      m.noAsaas.mockResolvedValue(noAsaas);
      const res = await checkout(request(cartao));
      expect(res.status).toBe(409);
      expect(await res.json()).toMatchObject({ code: "sem_teste" });
    });
    it("outra empresa do mesmo documento com Pix nunca pago também não gasta", async () => {
      m.outrasEmpresas = [
        { id: "outra", subscriptions: { asaas_subscription_id: "sub_o", asaas_payment_id: null, billing_type: "PIX", status: "pending" } },
      ];
      expect((await checkout(request(cartao))).status).toBe(200);
    });
  });
});
