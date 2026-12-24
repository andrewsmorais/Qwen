import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { origemDoCartao } from "@/lib/asaas/origem-cartao";

/**
 * Proteção do checkout público (auditoria de 04/11/2026, decisões de 11/11):
 *
 * 1. LIMITE POR ORIGEM. Sem conta, qualquer um chamava `create-payment` (contas
 *    e organizações com teste grátis em volume, e teste de cartão roubado contra
 *    o Asaas: o cartão é salvo ali dentro desde que a rota anônima
 *    `tokenize-card` saiu, em 03/12). Janela deslizante em
 *    memória — a página roda num contêiner só —, por IP do cabeçalho que o proxy
 *    GRAVA (`ORIGEM_CARTAO_CABECALHO`, o mesmo do cartão; nunca o que o cliente
 *    escreve). Sem esse cabeçalho configurado, todos dividem um balde global
 *    largo: não trava a venda, mas põe teto no volume.
 *
 * 2. CAPTCHA (Cloudflare Turnstile), como o mercado faz no cadastro: liga quando
 *    `TURNSTILE_SECRET_KEY` está no `.env` (e `NEXT_PUBLIC_TURNSTILE_SITE_KEY`
 *    no build da página). Sem a chave, nada muda — a atualização não exige
 *    editar o `.env`.
 */

type Janela = { limite: number; janelaMs: number };
export const LIMITES = {
  "create-payment": { limite: 5, janelaMs: 10 * 60 * 1000 },
} satisfies Record<string, Janela>;
/**
 * Consulta de pagamento ao Asaas (`check-payment`): a conta do Asaas tem 25 mil
 * chamadas a cada 12 horas, somando tudo. 100 por 10 minutos dá no máximo
 * 7.200 em 12 horas para esta rota, menos de um terço da cota.
 */
export const LIMITE_ASAAS_POR_PESSOA: Janela = {
  limite: 12,
  janelaMs: 10 * 60 * 1000,
};
export const LIMITE_ASAAS_DA_PAGINA: Janela = {
  limite: 100,
  janelaMs: 10 * 60 * 1000,
};
const BALDE_GLOBAL = { limite: 120, janelaMs: 10 * 60 * 1000 };

const batidas = new Map<string, number[]>();

/** `true` = pode seguir. Guarda a batida. Exportada para teste. */
export function cabeNaJanela(
  chave: string,
  j: Janela,
  agora = Date.now(),
): boolean {
  const recentes = (batidas.get(chave) ?? []).filter(
    (t) => agora - t < j.janelaMs,
  );
  if (recentes.length >= j.limite) {
    batidas.set(chave, recentes);
    return false;
  }
  recentes.push(agora);
  batidas.set(chave, recentes);
  if (batidas.size > 10_000) {
    // Teto de memória: descarta as chaves mais antigas.
    for (const k of [...batidas.keys()].slice(0, 2_000)) batidas.delete(k);
  }
  return true;
}

export function esquecerBatidas(): void {
  batidas.clear();
}

/**
 * A chave do limite. Em IPv6 cada casa recebe um bloco /64 inteiro (bilhões de
 * endereços): contar por endereço deixava trocar de IP a cada tentativa. Conta
 * o bloco. IPv4 (inclusive o embutido em IPv6) segue contando o endereço.
 */
export function chaveDaOrigem(ip: string): string {
  if (!ip.includes(":")) return ip;
  if (ip.includes(".")) return ip.slice(ip.lastIndexOf(":") + 1);
  const [antes, depois] = ip.toLowerCase().split("%")[0]!.split("::");
  const a = antes ? antes.split(":") : [];
  const d = depois ? depois.split(":") : [];
  const grupos =
    depois === undefined
      ? a
      : [...a, ...Array(Math.max(0, 8 - a.length - d.length)).fill("0"), ...d];
  return `${grupos.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

export function limitarPorOrigem(
  req: NextRequest,
  rota: keyof typeof LIMITES,
  ambiente: Record<string, string | undefined> = process.env,
): NextResponse | null {
  const ip = origemDoCartao(req, ambiente);
  const ok = ip
    ? cabeNaJanela(`${rota}:${chaveDaOrigem(ip)}`, LIMITES[rota])
    : cabeNaJanela(`${rota}:global`, BALDE_GLOBAL);
  if (ok) return null;
  return NextResponse.json(
    {
      error:
        "Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.",
    },
    { status: 429, headers: { "Retry-After": "600" } },
  );
}

/** Confere o token do Turnstile quando a chave está configurada. */
export async function exigirHumano(
  req: NextRequest,
  token: unknown,
  ambiente: Record<string, string | undefined> = process.env,
  opts: { fetch?: typeof fetch } = {},
): Promise<NextResponse | null> {
  const segredo = (ambiente.TURNSTILE_SECRET_KEY ?? "").trim();
  if (!segredo) return null;
  const recusa = NextResponse.json(
    {
      error:
        "Não conseguimos confirmar que é você. Recarregue a página e tente de novo.",
      code: "captcha",
    },
    { status: 400 },
  );
  if (typeof token !== "string" || !token || token.length > 4096) return recusa;
  try {
    const corpo = new URLSearchParams({ secret: segredo, response: token });
    const ip = origemDoCartao(req, ambiente);
    if (ip) corpo.set("remoteip", ip);
    const res = await (opts.fetch ?? fetch)(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      { method: "POST", body: corpo, signal: AbortSignal.timeout(5000) },
    );
    const json = (await res.json().catch(() => null)) as {
      success?: unknown;
    } | null;
    return json?.success === true ? null : recusa;
  } catch {
    // Cloudflare fora do ar: recusa (a chave está ligada, então o dono quer a prova).
    return recusa;
  }
}
