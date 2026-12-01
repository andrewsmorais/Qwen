import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

/**
 * Teto do corpo das rotas anônimas do checkout (auditoria de segurança de
 * 21/11/2026, unidade fechada em 01/12/2026).
 *
 * `req.json()` lê o corpo inteiro para a memória, sem limite, e o `proxy.ts`
 * desta página só casa "/" — o teto de 10 MB que o Next põe quando há proxy não
 * vale para `/api/asaas/*`. Um cadastro com cartão cabe folgado em 16 KB; 64 KB
 * deixa margem para campos novos sem abrir a porta.
 */
export const LIMITE_DO_CORPO = 64 * 1024;

export type CorpoLido = { ok: true; valor: unknown } | { ok: false };

/**
 * Lê o corpo como JSON parando no teto. Conta o que CHEGA, não o que o
 * `Content-Length` promete; o cabeçalho só serve para recusar antes de ler.
 * JSON inválido ou corpo vazio viram `valor: null`, como o
 * `req.json().catch(() => null)` que esta função substitui.
 */
export async function lerCorpoJson(
  req: NextRequest,
  limite = LIMITE_DO_CORPO,
): Promise<CorpoLido> {
  const declarado = Number(req.headers.get("content-length"));
  if (Number.isFinite(declarado) && declarado > limite) {
    await req.body?.cancel().catch(() => undefined);
    return { ok: false };
  }
  if (!req.body) return { ok: true, valor: null };
  const leitor = req.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      total += value.byteLength;
      if (total > limite) {
        await leitor.cancel().catch(() => undefined);
        return { ok: false };
      }
      partes.push(value);
    }
  } catch {
    return { ok: true, valor: null };
  }
  const bytes = new Uint8Array(total);
  let pos = 0;
  for (const p of partes) {
    bytes.set(p, pos);
    pos += p.byteLength;
  }
  try {
    return { ok: true, valor: JSON.parse(new TextDecoder().decode(bytes)) };
  } catch {
    return { ok: true, valor: null };
  }
}

export const corpoGrandeDemais = () =>
  NextResponse.json(
    { error: "Dados enviados grandes demais. Confira o formulário." },
    { status: 413 },
  );

/** Teto de caracteres dos textos livres que vão para o CRM e para o Asaas. */
export const MAXIMO_DE_TEXTO = {
  nome: 150,
  email: 254,
  senha: 128,
  documento: 32,
  telefone: 32,
  cep: 16,
  numero: 20,
} as const;
