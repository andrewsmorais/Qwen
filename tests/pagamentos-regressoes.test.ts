import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const m = vi.hoisted(() => ({
  payment: vi.fn(),
  user: { id: "usuario-ficticio" } as { id: string } | null,
  memberships: [{ organization_id: "org-propria", role: "admin" }] as Record<
    string,
    unknown
  >[],
  subscription: {
    organization_id: "org-propria",
    asaas_subscription_id: "sub_propria",
    asaas_payment_id: null,
    status: "trialing",
    plan_type: "impulso",
    expires_at: "2030-01-08T00:00:00.000Z",
  } as Record<string, unknown> | null,
  queries: [] as unknown[][],
}));
vi.mock("@/lib/asaas/client", () => ({
  getPayment: m.payment,
}));
vi.mock("@/lib/supabase", () => ({
  createSupabaseAdmin: () => ({
    auth: { getUser: async () => ({ data: { user: m.user }, error: null }) },
    from: (table: string) => {
      const filters: [string, unknown][] = [];
      const execute = () => {
        const rows =
          table === "user_organizations"
            ? m.memberships
            : m.subscription
              ? [m.subscription]
              : [];
        const selected = rows.filter((row) =>
          filters.every(
            ([key, value]) =>
              key === "user_id" ||
              (key === "revoked_at"
                ? row[key] == null
                : Array.isArray(value)
                  ? value.includes(row[key])
                  : row[key] === value),
          ),
        );
        return { data: selected, error: null };
      };
      const q = {
        select: () => q,
        eq: (key: string, value: unknown) => {
          filters.push([key, value]);
          m.queries.push([table, "eq", key, value]);
          return q;
        },
        is: (key: string, value: unknown) => {
          filters.push([key, value]);
          return q;
        },
        in: (key: string, value: unknown[]) => {
          filters.push([key, value]);
          m.queries.push([table, "in", key, value]);
          return q;
        },
        single: async () => ({ ...execute(), data: execute().data[0] ?? null }),
        maybeSingle: async () => ({
          ...execute(),
          data: execute().data[0] ?? null,
        }),
        then: (resolve: (result: unknown) => unknown) =>
          Promise.resolve(execute()).then(resolve),
      };
      return q;
    },
  }),
}));
import { GET as checkPayment } from "../src/app/api/asaas/check-payment/[payment_id]/route";
import { esquecerBatidas } from "../src/lib/protecao-do-checkout";

const paymentRequest = (authorization = "Bearer sessao-ficticia") =>
  new NextRequest("http://127.0.0.1:3001/api/asaas/check-payment/pay_proprio", {
    headers: { authorization },
  });

beforeEach(() => {
  vi.clearAllMocks();
  esquecerBatidas();
  m.user = { id: "usuario-ficticio" };
  m.memberships = [{ organization_id: "org-propria", role: "admin" }];
  m.subscription = {
    organization_id: "org-propria",
    asaas_subscription_id: "sub_propria",
    asaas_payment_id: null,
    status: "trialing",
    plan_type: "impulso",
    expires_at: "2030-01-08T00:00:00.000Z",
  };
  m.queries = [];
  m.payment.mockResolvedValue({
    id: "pay_proprio",
    subscription: "sub_propria",
    status: "PENDING",
    billingType: "PIX",
    value: 477,
  });
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("ASAAS_BASE_URL", "https://api-sandbox.asaas.com");
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw new Error("Rede proibida nesta suíte");
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("consulta de cobrança pendente autoriza pela assinatura da organização", () => {
  const call = (req = paymentRequest(), id = "pay_proprio") =>
    checkPayment(req, { params: Promise.resolve({ payment_id: id }) });
  it("consulta PIX ainda PENDING mesmo com asaas_payment_id local nulo", async () => {
    const response = await call();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      payment_id: "pay_proprio",
      asaas_status: "PENDING",
      local_status: "trialing",
    });
    expect(m.queries).toContainEqual([
      "subscriptions",
      "eq",
      "asaas_subscription_id",
      "sub_propria",
    ]);
    expect(m.queries).toContainEqual([
      "subscriptions",
      "in",
      "organization_id",
      ["org-propria"],
    ]);
  });
  it("cobrança de outra assinatura não revela dados financeiros", async () => {
    m.payment.mockResolvedValue({
      id: "pay_proprio",
      subscription: "sub_alheia",
      value: 999999,
    });
    const response = await call();
    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain("999999");
  });
  it("sem sessão não chama o provedor", async () => {
    expect((await call(paymentRequest(""))).status).toBe(401);
    expect(m.payment).not.toHaveBeenCalled();
  });
  it.each(["viewer", "agent"])(
    "papel %s não consulta valores no provedor",
    async (role) => {
      m.memberships = [{ organization_id: "org-propria", role }];
      expect((await call()).status).toBe(403);
      expect(m.payment).not.toHaveBeenCalled();
    },
  );
  it("identificador malformado não é interpolado na URL do provedor", async () => {
    expect((await call(paymentRequest(), "pay_foo/outra-rota")).status).toBe(
      400,
    );
    expect(m.payment).not.toHaveBeenCalled();
  });
  it("vínculo revogado não consulta valores no provedor", async () => {
    m.memberships = [
      {
        organization_id: "org-propria",
        role: "admin",
        revoked_at: "2026-10-01",
      },
    ];
    expect((await call()).status).toBe(403);
    expect(m.payment).not.toHaveBeenCalled();
  });
  it("sessão inválida não consulta valores no provedor", async () => {
    m.user = null;
    expect((await call()).status).toBe(401);
    expect(m.payment).not.toHaveBeenCalled();
  });
  it("pagamento sem recorrência vinculada não revela valor", async () => {
    m.payment.mockResolvedValueOnce({
      id: "pay_proprio",
      subscription: null,
      value: 123456,
    });
    const response = await call();
    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain("123456");
  });
  it("falha do provedor responde sem dado privado e sem escrita local", async () => {
    m.payment.mockRejectedValueOnce(new Error("detalhe-financeiro-ficticio"));
    const response = await call();
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("detalhe-financeiro-ficticio");
  });
});

/**
 * Auditoria run-9 (21/12/2026): a cota do Asaas é da conta inteira (25 mil
 * chamadas a cada 12 horas). Uma conta grátis com um laço nesta rota parava a
 * cobrança de todos. O pagado responde pelo banco; o Asaas, só dentro do teto.
 */
describe("consulta de pagamento não esgota a cota do Asaas", () => {
  const call = (req = paymentRequest(), id = "pay_proprio") =>
    checkPayment(req, { params: Promise.resolve({ payment_id: id }) });

  it("pagamento que o webhook já gravou responde pelo banco, sem chamar o Asaas", async () => {
    m.subscription = {
      ...m.subscription!,
      asaas_payment_id: "pay_proprio",
      status: "active",
    };
    const response = await call();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      payment_id: "pay_proprio",
      asaas_status: "RECEIVED",
      local_status: "active",
    });
    expect(m.payment).not.toHaveBeenCalled();
  });

  it("o id gravado na assinatura de OUTRA empresa não responde pelo banco", async () => {
    m.subscription = {
      ...m.subscription!,
      organization_id: "org-alheia",
      asaas_payment_id: "pay_proprio",
      status: "active",
    };
    const response = await call();
    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain("RECEIVED");
  });

  it("a mesma pessoa consulta o Asaas no máximo 12 vezes em 10 minutos", async () => {
    const respostas: number[] = [];
    for (let i = 0; i < 20; i++) respostas.push((await call()).status);
    expect(m.payment).toHaveBeenCalledTimes(12);
    expect(respostas.slice(0, 12).every((s) => s === 200)).toBe(true);
    expect(respostas.slice(12).every((s) => s === 429)).toBe(true);
  });

  it("muitas contas juntas não passam do teto da página (100 em 10 minutos)", async () => {
    for (let i = 0; i < 130; i++) {
      m.user = { id: `usuario-${i}` };
      await call();
    }
    expect(m.payment).toHaveBeenCalledTimes(100);
  });

  it("mesmo com o teto estourado, o pagamento já gravado responde pelo banco", async () => {
    for (let i = 0; i < 12; i++) await call();
    m.subscription = {
      ...m.subscription!,
      asaas_payment_id: "pay_proprio",
      status: "active",
    };
    const response = await call();
    expect(response.status).toBe(200);
    expect(m.payment).toHaveBeenCalledTimes(12);
  });
});
