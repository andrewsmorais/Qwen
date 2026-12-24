/**
 * CPF ou CNPJ com os dígitos verificadores certos. Conferido ANTES de criar
 * conta, empresa e cliente no Asaas: um dígito trocado só era descoberto lá
 * dentro, e deixava uma conta pela metade com o documento errado.
 */
export function documentoValido(digitos: string): boolean {
  if (/^(\d)\1+$/.test(digitos)) return false;
  const digito = (base: string, pesos: number[]) => {
    const soma = pesos.reduce((t, p, i) => t + p * Number(base[i]), 0);
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  if (/^\d{11}$/.test(digitos)) {
    const d1 = digito(digitos, [10, 9, 8, 7, 6, 5, 4, 3, 2]);
    const d2 = digito(digitos, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
    return digitos.endsWith(`${d1}${d2}`);
  }
  if (/^\d{14}$/.test(digitos)) {
    const p = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    return digitos.endsWith(`${digito(digitos, p)}${digito(digitos, [6, ...p])}`);
  }
  return false;
}
