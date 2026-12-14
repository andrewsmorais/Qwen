import { createHmac } from "node:crypto";

/**
 * A IMPRESSÃO DIGITAL do cartão: um HMAC-SHA256 do número, com segredo do
 * servidor. Serve só para responder "este cartão já recebeu o teste grátis?"
 * (`cartoes_que_usaram_teste` no banco do CRM, migration 0577) sem guardar o
 * número. Sem o segredo, a impressão não permite recuperar o número nem
 * testar números um a um.
 *
 * O segredo é `CARTAO_IMPRESSAO_SEGREDO` quando o `.env` o traz. Sem ele, é
 * DERIVADO da chave de serviço do Supabase (que esta página já exige), para a
 * atualização não pedir edição do `.env`. Trocar o segredo (ou a chave, sem a
 * variável própria) faz os cartões antigos parecerem novos: dá teste de novo a
 * quem já usou, nunca o contrário.
 */
export function segredoDaImpressao(
  ambiente: Record<string, string | undefined> = process.env,
): string | null {
  const proprio = (ambiente.CARTAO_IMPRESSAO_SEGREDO ?? "").trim();
  if (proprio) return proprio;
  const base = (ambiente.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  if (!base) return null;
  return createHmac("sha256", base).update("chataionline:impressao-do-cartao:v1").digest("hex");
}

/**
 * A impressão usa a forma CANÔNICA do número: só dígitos e sem zeros à
 * esquerda. Sem isso, "0" + número do mesmo cartão gerava outra impressão e
 * outro teste grátis (auditoria de 14/12/2026). Número real de cartão não
 * começa com 0, então as impressões já gravadas não mudam.
 */
export function impressaoDoCartao(numero: string, segredo: string): string {
  const canonico = numero.replace(/\D/g, "").replace(/^0+/, "");
  return createHmac("sha256", segredo).update(canonico).digest("hex");
}
