/**
 * Auditoria de segurança de 21/11/2026, unidade adiada (fechada em 01/12/2026):
 * as rotas anônimas do checkout liam o corpo INTEIRO para a memória
 * (`req.json()`) antes de qualquer conferência — o `proxy.ts` só casa "/", então
 * o limite de 10 MB do proxy do Next não vale aqui. Uma pessoa sem conta, com
 * uma única requisição, fazia o processo da página guardar e interpretar
 * quantos megabytes mandasse. E os nomes iam sem teto para
 * `organizations.legal_name`/`display_name` no banco do CRM.
 *
 * Os casos medem o que a rota CONSOME do corpo, não só o status.
 */
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase", () => ({
  createSupabaseAdmin: () => {
    throw new Error("não deveria chegar ao banco");
  },
}));
vi.mock("@/lib/asaas/client", () => ({
  findOrCreateCustomer: vi.fn(async () => {
    throw new Error("não deveria chegar ao Asaas");
  }),
  tokenizeCreditCard: vi.fn(),
  createSubscription: vi.fn(),
  getSubscriptionPayments: vi.fn(),
  getPixQrCode: vi.fn(),
}));

import { POST as criarPagamento } from "@/app/api/asaas/create-payment/route";
import { POST as tokenizarCartao } from "@/app/api/asaas/tokenize-card/route";
import { LIMITE_DO_CORPO, lerCorpoJson } from "@/lib/corpo-limitado";

const MB = 1024 * 1024;

/** Corpo em pedaços de 64 KB que conta quantos bytes foram puxados. */
function corpoContado(total: number) {
  const pedaco = new TextEncoder().encode("a".repeat(64 * 1024));
  let entregue = 0;
  const lidos = { bytes: 0 };
  const stream = new ReadableStream<Uint8Array>({
    pull(c) {
      if (entregue === 0) {
        const abre = new TextEncoder().encode('{"company_name":"');
        entregue += abre.length;
        lidos.bytes += abre.length;
        c.enqueue(abre);
        return;
      }
      if (entregue >= total) {
        const fecha = new TextEncoder().encode('"}');
        lidos.bytes += fecha.length;
        c.enqueue(fecha);
        c.close();
        return;
      }
      entregue += pedaco.length;
      lidos.bytes += pedaco.length;
      c.enqueue(pedaco);
    },
  });
  return { stream, lidos };
}

const pedido = (rota: string, body: BodyInit, headers: Record<string, string> = {}) =>
  new NextRequest(`https://chataionline.io/api/asaas/${rota}`, {
    method: "POST",
    body,
    headers: { "content-type": "application/json", ...headers },
    duplex: "half", // exigido pelo undici para corpo em stream
  });

describe("o checkout não guarda corpo sem teto", () => {
  for (const [rota, POST] of [
    ["create-payment", criarPagamento],
    ["tokenize-card", tokenizarCartao],
  ] as const) {
    it(`${rota}: 20 MB sem Content-Length param no teto e recebem 413`, async () => {
      const { stream, lidos } = corpoContado(20 * MB);
      const res = await POST(pedido(rota, stream));
      expect(res.status).toBe(413);
      // Puxa no máximo o teto mais um pedaço do stream, nunca os 20 MB.
      expect(lidos.bytes).toBeLessThan(LIMITE_DO_CORPO + 128 * 1024);
    });

    it(`${rota}: Content-Length acima do teto é recusado sem ler nada`, async () => {
      const { stream, lidos } = corpoContado(20 * MB);
      const res = await POST(
        pedido(rota, stream, { "content-length": String(20 * MB) }),
      );
      expect(res.status).toBe(413);
      expect(lidos.bytes).toBe(0);
    });
  }

  it("create-payment: nome de empresa gigante dentro do teto do corpo é recusado antes do banco", async () => {
    const res = await criarPagamento(
      pedido(
        "create-payment",
        JSON.stringify({
          plan_slug: "essencial",
          billing_type: "PIX",
          customer_name: "Ana",
          customer_email: "ana@exemplo.com",
          customer_cpf_cnpj: "12345678901",
          password: "senha-boa-123",
          company_name: "x".repeat(5_000),
        }),
      ),
    );
    expect(res.status).toBe(400);
  });
});

describe("lerCorpoJson", () => {
  it("corpo normal passa e vira objeto", async () => {
    const r = await lerCorpoJson(pedido("x", JSON.stringify({ a: 1 })));
    expect(r).toEqual({ ok: true, valor: { a: 1 } });
  });

  it("JSON quebrado vira null, como o req.json().catch(() => null) de antes", async () => {
    const r = await lerCorpoJson(pedido("x", "{quebrado"));
    expect(r).toEqual({ ok: true, valor: null });
  });

  it("sem corpo vira null", async () => {
    const r = await lerCorpoJson(
      new NextRequest("https://chataionline.io/x", { method: "POST" }),
    );
    expect(r).toEqual({ ok: true, valor: null });
  });

  it("Content-Length inválido não engana o teto: a contagem é pelo que chega", async () => {
    const { stream, lidos } = corpoContado(2 * MB);
    const r = await lerCorpoJson(pedido("x", stream, { "content-length": "10" }));
    expect(r.ok).toBe(false);
    expect(lidos.bytes).toBeLessThan(LIMITE_DO_CORPO + 128 * 1024);
  });
});
