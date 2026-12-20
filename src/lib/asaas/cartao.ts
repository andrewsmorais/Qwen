import { MAXIMO_DE_TEXTO } from "@/lib/corpo-limitado";

/**
 * Dados do cartão que chegam do checkout, conferidos INTEIROS antes de
 * qualquer efeito (conta, organização, cliente no Asaas).
 *
 * O cartão é salvo (tokenizado) no MESMO cliente do Asaas que recebe a
 * assinatura: o Asaas recusa usar o token de um cliente na cobrança de outro.
 * Por isso a tokenização mora em `create-payment`, depois de o cliente da
 * organização existir — e não mais numa rota anônima separada, que salvava o
 * cartão num cliente achado pelo CPF/CNPJ.
 */
export type CartaoLido = {
  holderName: string;
  number: string;
  expiryMonth: string;
  expiryYear: string;
  ccv: string;
  titular: {
    name: string;
    email: string;
    cpfCnpj: string;
    postalCode: string;
    addressNumber: string;
    phone: string;
  };
};

const texto = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";
const objeto = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const emailValido = (value: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254;

export function lerCartao(
  bruto: unknown,
  emailDoCliente: string,
  agora = new Date(),
): { ok: true; cartao: CartaoLido } | { ok: false; erro: string } {
  const c = objeto(bruto);
  const h = objeto(c.holder_info);
  const M = MAXIMO_DE_TEXTO;
  for (const [value, max] of [
    [c.holder_name, M.nome],
    [h.name, M.nome],
    [h.email, M.email],
    [h.addressNumber, M.numero],
  ] as const) {
    if (typeof value === "string" && value.length > max)
      return { ok: false, erro: "Confira os dados: algum campo ficou longo demais." };
  }

  const holderName = texto(c.holder_name);
  const number = texto(c.card_number).replace(/[\s-]/g, "");
  const month = texto(c.expiry_month).padStart(2, "0");
  const rawYear = texto(c.expiry_year);
  const year = /^\d{2}$/.test(rawYear) ? `20${rawYear}` : rawYear;
  const ccv = texto(c.ccv);
  const cpfCnpj = texto(h.cpfCnpj).replace(/\D/g, "");
  const postalCode = texto(h.postalCode).replace(/\D/g, "");
  const addressNumber = texto(h.addressNumber);
  const phone = texto(h.phone).replace(/\D/g, "");
  const email = texto(h.email) || emailDoCliente;

  // Número de cartão de pagamento nunca começa com 0 (ISO/IEC 7812: o dígito
  // 0 não é emitido para cartão). Aceitar "0" + número fazia o MESMO cartão
  // ter outra impressão e ganhar outro teste grátis (auditoria de 14/12/2026).
  if (!holderName || !/^[1-9]\d{12,18}$/.test(number) || !/^\d{3,4}$/.test(ccv))
    return {
      ok: false,
      erro: "Confira o nome, o número e o código de segurança do cartão.",
    };
  if (
    !/^(?:0[1-9]|1[0-2])$/.test(month) ||
    !/^\d{4}$/.test(year) ||
    Number(year) < agora.getUTCFullYear() ||
    Number(year) > agora.getUTCFullYear() + 30 ||
    (Number(year) === agora.getUTCFullYear() &&
      Number(month) < agora.getUTCMonth() + 1)
  )
    return { ok: false, erro: "Validade do cartão inválida." };
  if (
    !/^(?:\d{11}|\d{14})$/.test(cpfCnpj) ||
    !/^\d{8}$/.test(postalCode) ||
    !addressNumber ||
    !/^\d{10,11}$/.test(phone) ||
    !emailValido(email)
  )
    return { ok: false, erro: "Dados do titular incompletos." };

  return {
    ok: true,
    cartao: {
      holderName,
      number,
      expiryMonth: month,
      expiryYear: year,
      ccv,
      titular: {
        name: texto(h.name) || holderName,
        email,
        cpfCnpj,
        postalCode,
        addressNumber,
        phone,
      },
    },
  };
}
