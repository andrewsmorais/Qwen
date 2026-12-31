import { describe, expect, it } from "vitest";
import { CENA_FINAL, CONVERSA, DURACAO, INICIO, cenaEm } from "@/components/celular/roteiro";

describe("conversa do celular do topo", () => {
  it("anda só para a frente e termina com a venda paga", () => {
    let antes = 0;
    for (let t = 0; t < DURACAO; t += 40) {
      const c = cenaEm(t);
      expect(c.visiveis).toBeGreaterThanOrEqual(antes);
      antes = c.visiveis;
    }
    expect(CENA_FINAL).toMatchObject({ visiveis: CONVERSA.length, etapa: 2, copiou: true, saindo: false });
    expect(cenaEm(DURACAO - 1).saindo).toBe(true);
  });
  it("começa com a primeira pergunta feita e a IA respondendo", () => {
    expect(cenaEm(INICIO)).toMatchObject({ visiveis: 1, iaDigitando: true });
  });
  it("o cliente escreve a mensagem inteira antes de enviar", () => {
    const textos = new Set<string>();
    for (let t = 0; t < DURACAO; t += 20) textos.add(cenaEm(t).rascunho);
    for (const m of CONVERSA) if (m.de === "cliente" && m.texto) expect(textos).toContain(m.texto);
  });
});
