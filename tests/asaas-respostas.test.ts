import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ErroDoAsaas, createSubscription, vencimentoEntre } from "../src/lib/asaas/client";

const responder = (...respostas: Response[]) => {
  const f = vi.fn<(url: string) => Promise<Response>>(async () => respostas.shift()!);
  vi.stubGlobal("fetch", f);
  return f;
};
const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
beforeEach(() => vi.stubEnv("ASAAS_API_KEY", "chave-ficticia"));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("o que o Asaas respondeu (auditoria run-11)", () => {
  const criar = () =>
    createSubscription({ customer: "cus_1", billingType: "CREDIT_CARD", value: 1, nextDueDate: "2027-01-01", cycle: "MONTHLY" });
  it.each([
    [400, true],
    [429, true],
    [408, false],
    [500, false],
    [502, false],
  ])("status %i: recusa certa = %s", async (status, certa) => {
    responder(json({ errors: [{ description: "x" }] }, status));
    const erro = await criar().catch((e) => e);
    expect(erro).toBeInstanceOf(ErroDoAsaas);
    expect(erro.recusaCerta).toBe(certa);
  });
  it("página de erro sem JSON ainda diz o status; sucesso ilegível é resposta perdida", async () => {
    responder(new Response("<html>", { status: 502 }));
    expect((await criar().catch((e) => e)).status).toBe(502);
    responder(new Response("<html>", { status: 200 }));
    expect(await criar().catch((e) => e)).not.toBeInstanceOf(ErroDoAsaas);
  });
  it("próximo vencimento: a cobrança já gerada, senão a data da recorrência, só na janela", async () => {
    const f = responder(json({ data: [{ dueDate: "2027-03-31" }] }));
    expect(await vencimentoEntre("sub_1", "2027-03-28", "2027-03-31")).toBe("2027-03-31");
    expect(decodeURIComponent(f.mock.calls[0]![0])).toContain("dueDate[ge]=2027-03-28");
    responder(json({ data: [] }), json({ nextDueDate: "2027-03-28" }));
    expect(await vencimentoEntre("sub_1", "2027-03-28", "2027-03-31")).toBe("2027-03-28");
    responder(json({ data: [] }), json({ nextDueDate: "2027-04-30" }));
    expect(await vencimentoEntre("sub_1", "2027-03-28", "2027-03-31")).toBeNull();
  });
});
