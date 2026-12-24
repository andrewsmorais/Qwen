import { describe, expect, it } from "vitest";
import { documentoValido } from "@/lib/documento";

describe("CPF e CNPJ pelos dígitos verificadores", () => {
  it.each(["12345678909", "98765432100", "11222333000181", "00000000000191"])(
    "%s é válido",
    (d) => expect(documentoValido(d)).toBe(true),
  );
  it.each(["12345678900", "11111111111", "11222333000180", "123", ""])(
    "%s é recusado",
    (d) => expect(documentoValido(d)).toBe(false),
  );
});
