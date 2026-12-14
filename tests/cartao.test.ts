/**
 * Os campos do cartão são conferidos antes de qualquer efeito. Herdado dos
 * testes da antiga rota `tokenize-card` (apagada em 03/12/2026: o cartão passou
 * a ser salvo dentro de `create-payment`, no cliente da organização).
 */
import { describe, expect, it } from "vitest";
import { lerCartao } from "../src/lib/asaas/cartao";
import { impressaoDoCartao } from "../src/lib/impressao-do-cartao";
import { CARTAO_FICTICIO } from "./cartao-ficticio";

const AGORA = new Date("2026-12-03T12:00:00Z");
const ler = (troca: Record<string, unknown> = {}) =>
  lerCartao({ ...CARTAO_FICTICIO, ...troca }, "cliente@example.com", AGORA);

describe("cartão conferido antes de chegar ao Asaas", () => {
  it("cartão válido: normaliza o ano MM/AA e remove espaços do número", () => {
    const r = ler({ card_number: "4111 1111-1111 1111", expiry_month: "1" });
    expect(r).toMatchObject({
      ok: true,
      cartao: { number: "4111111111111111", expiryMonth: "01", expiryYear: "2035" },
    });
  });
  it.each(["", "12", "41111111111111111111"])("número inválido %s", (n) => {
    expect(ler({ card_number: n }).ok).toBe(false);
  });
  it.each([
    { expiry_month: "13" },
    { expiry_year: "20" },
    { expiry_month: "11", expiry_year: "2026" },
    { expiry_month: 12 },
    { ccv: "12" },
    { ccv: 123 },
    { card_number: 4111111111111111 },
    { holder_info: {} },
    { holder_name: "x".repeat(151) },
  ])("campo inválido %j é recusado", (troca) => {
    expect(ler(troca).ok).toBe(false);
  });
  it.each(["04111111111111111", "004111111111111111", "0004111111111111111"])(
    "número com zero à esquerda é recusado (%s) — auditoria de 14/12/2026",
    (n) => {
      expect(ler({ card_number: n }).ok).toBe(false);
    },
  );
  it("zero à esquerda não muda a impressão do cartão", () => {
    const segredo = "segredo-de-teste";
    const base = impressaoDoCartao("4111111111111111", segredo);
    for (const n of ["04111111111111111", "004111111111111111", "4111 1111-1111 1111"]) {
      expect(impressaoDoCartao(n, segredo), n).toBe(base);
    }
    expect(impressaoDoCartao("4111111111111112", segredo)).not.toBe(base);
  });
  it("mês atual ainda vale", () => {
    expect(ler({ expiry_month: "12", expiry_year: "2026" }).ok).toBe(true);
  });
  it("sem e-mail do titular, usa o do cliente", () => {
    const r = ler({ holder_info: { ...CARTAO_FICTICIO.holder_info, email: "" } });
    expect(r).toMatchObject({ ok: true, cartao: { titular: { email: "cliente@example.com" } } });
  });
  it("corpo que não é objeto não quebra", () => {
    expect(lerCartao(null, "a@b.co", AGORA).ok).toBe(false);
    expect(lerCartao("cartão", "a@b.co", AGORA).ok).toBe(false);
  });
});
