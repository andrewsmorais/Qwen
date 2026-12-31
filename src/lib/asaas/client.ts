// SDK wrapper para a API do Asaas
// Todas as chamadas passam por aqui para centralizar headers e error handling

// Desenvolvimento usa Sandbox por padrão. A seleção explícita do ambiente
// evita usar uma credencial de teste contra o serviço financeiro de produção.
const ASAAS_BASE_URL =
  process.env.ASAAS_BASE_URL ||
  (process.env.NODE_ENV === "production"
    ? "https://api.asaas.com"
    : "https://api-sandbox.asaas.com");

function getHeaders() {
  const key = process.env.ASAAS_API_KEY;
  if (!key) throw new Error("ASAAS_API_KEY não configurada");
  return {
    "Content-Type": "application/json",
    access_token: key,
  };
}

/** O Asaas RESPONDEU com erro. Falha de rede ou resposta ilegível não é isto. */
export class ErroDoAsaas extends Error {
  constructor(
    mensagem: string,
    readonly status: number,
  ) {
    super(mensagem);
    this.name = "ErroDoAsaas";
  }

  /**
   * O pedido foi recusado, e nada foi criado? 408 e 5xx não dizem isso: o
   * servidor pode ter feito e falhado ao responder.
   */
  get recusaCerta(): boolean {
    return this.status >= 400 && this.status < 500 && this.status !== 408;
  }
}

async function handleResponse<T>(res: Response): Promise<T> {
  const data = await res.json().catch((erro) => {
    if (res.ok) throw erro;
    return null; // página de erro sem JSON: o status basta
  });
  if (!res.ok) {
    const errorMsg =
      data?.errors?.[0]?.description || data?.message || "Erro na API do Asaas";
    throw new ErroDoAsaas(errorMsg, res.status);
  }
  return data as T;
}

// ───── Customers ─────

/**
 * Cliente do Asaas pelo identificador do NOSSO sistema (o id da organização).
 *
 * Nunca procure pelo CPF/CNPJ: o mesmo documento pode estar em mais de uma
 * organização, e o cliente do Asaas guarda o e-mail que recebe os avisos de
 * cobrança. Reaproveitar pelo documento dava a uma organização o cadastro de
 * outra — e, como `asaas_customers.asaas_customer_id` é único, a segunda
 * organização nunca conseguia contratar.
 */
export async function findCustomerByExternalReference(externalReference: string) {
  const res = await fetch(
    `${ASAAS_BASE_URL}/v3/customers?externalReference=${encodeURIComponent(externalReference)}&limit=1`,
    { headers: getHeaders() },
  );
  const data = await handleResponse<{
    data: Array<{ id: string; name: string; email: string; cpfCnpj: string }>;
  }>(res);
  return data.data?.[0] ?? null;
}

export async function createCustomer(params: {
  name: string;
  email: string;
  cpfCnpj: string;
  phone?: string;
  postalCode?: string;
  address?: string;
  addressNumber?: string;
  complement?: string;
  province?: string;
  externalReference?: string;
}) {
  const res = await fetch(`${ASAAS_BASE_URL}/v3/customers`, {
    method: "POST",
    headers: getHeaders(),
    body: JSON.stringify(params),
  });
  return handleResponse<{
    id: string;
    name: string;
    email: string;
    cpfCnpj: string;
  }>(res);
}

/**
 * O cliente do Asaas DESTA organização: o que já tem o id dela como
 * `externalReference`, ou um novo. Uma tentativa que criou o cliente e caiu
 * antes de gravar `asaas_customers` reencontra o mesmo cliente aqui, em vez de
 * criar outro a cada nova tentativa.
 */
export async function clienteDaOrganizacao(params: {
  name: string;
  email: string;
  cpfCnpj: string;
  phone?: string;
  postalCode?: string;
  addressNumber?: string;
  externalReference: string;
}) {
  const existente = await findCustomerByExternalReference(
    params.externalReference,
  );
  if (existente) return existente;
  return createCustomer(params);
}

// ───── Payments ─────

export async function createPayment(params: Record<string, unknown>) {
  const res = await fetch(`${ASAAS_BASE_URL}/v3/payments`, {
    method: "POST",
    headers: getHeaders(),
    body: JSON.stringify(params),
  });
  return handleResponse<{
    id: string;
    status: string;
    billingType: string;
    value: number;
    invoiceUrl?: string;
    bankSlipUrl?: string;
  }>(res);
}

export async function getPayment(paymentId: string) {
  const res = await fetch(`${ASAAS_BASE_URL}/v3/payments/${paymentId}`, {
    headers: getHeaders(),
  });
  return handleResponse<{
    id: string;
    subscription?: string | null;
    status: string;
    billingType: string;
    value: number;
    invoiceUrl?: string;
    bankSlipUrl?: string;
    confirmedDate?: string;
  }>(res);
}

// ───── PIX QR Code ─────

export async function getPixQrCode(paymentId: string) {
  const res = await fetch(
    `${ASAAS_BASE_URL}/v3/payments/${paymentId}/pixQrCode`,
    {
      headers: getHeaders(),
    },
  );
  return handleResponse<{
    encodedImage: string;
    payload: string;
    expirationDate: string;
  }>(res);
}

// ───── Card Tokenization ─────

export async function tokenizeCreditCard(params: {
  customer: string;
  remoteIp: string;
  creditCard: {
    holderName: string;
    number: string;
    expiryMonth: string;
    expiryYear: string;
    ccv: string;
  };
  creditCardHolderInfo: {
    name: string;
    email: string;
    cpfCnpj: string;
    postalCode: string;
    addressNumber: string;
    phone: string;
  };
}) {
  const res = await fetch(
    `${ASAAS_BASE_URL}/v3/creditCard/tokenizeCreditCard`,
    {
      method: "POST",
      headers: getHeaders(),
      body: JSON.stringify(params),
    },
  );
  return handleResponse<{
    creditCardNumber: string;
    creditCardBrand: string;
    creditCardToken: string;
  }>(res);
}

// ————— Subscriptions —————

export async function createSubscription(params: {
  customer: string;
  billingType: string;
  value: number;
  nextDueDate: string;
  cycle: "MONTHLY" | "QUARTERLY" | "YEARLY";
  description?: string;
  externalReference?: string;
  creditCardToken?: string;
  remoteIp?: string;
  creditCard?: {
    holderName: string;
    number: string;
    expiryMonth: string;
    expiryYear: string;
    ccv: string;
  };
  creditCardHolderInfo?: {
    name: string;
    email: string;
    cpfCnpj: string;
    postalCode: string;
    addressNumber: string;
    phone: string;
  };
}) {
  const res = await fetch(`${ASAAS_BASE_URL}/v3/subscriptions`, {
    method: "POST",
    headers: getHeaders(),
    body: JSON.stringify(params),
  });
  return handleResponse<{
    id: string;
    status: string;
    billingType: string;
    value: number;
    cycle: string;
  }>(res);
}

/**
 * Todas as assinaturas que o Asaas tem desta organização, inclusive as já
 * removidas. É por aqui que uma tentativa que o Asaas criou mas a página não
 * conseguiu gravar (resposta perdida) aparece, antes de criar outra por cima.
 */
export async function assinaturasDaOrganizacao(organizationId: string) {
  const res = await fetch(
    `${ASAAS_BASE_URL}/v3/subscriptions?externalReference=${encodeURIComponent(organizationId)}&includeDeleted=true&limit=100`,
    { headers: getHeaders() },
  );
  const r = await handleResponse<{
    data: Array<{ id: string; status?: string; deleted?: boolean }>;
  }>(res);
  if (!Array.isArray(r.data)) throw new Error("Lista de assinaturas ilegível.");
  return r.data;
}

export async function deleteSubscription(id: string) {
  if (!/^sub_[A-Za-z0-9_]+$/.test(id)) throw new Error("Assinatura inválida.");
  const res = await fetch(`${ASAAS_BASE_URL}/v3/subscriptions/${id}`, {
    method: "DELETE",
    headers: getHeaders(),
  });
  return handleResponse<{ deleted: boolean; id: string }>(res);
}

/**
 * Apaga um cliente do Asaas que acabou de nascer e não vai ser usado (cartão
 * recusado numa conta nova; auditoria run-7, 20/12/2026). Só aceita id do Asaas.
 */
export async function deleteCustomer(id: string) {
  if (!/^cus_[A-Za-z0-9_]+$/.test(id)) throw new Error("Cliente inválido.");
  const res = await fetch(`${ASAAS_BASE_URL}/v3/customers/${id}`, {
    method: "DELETE",
    headers: getHeaders(),
  });
  return handleResponse<{ deleted: boolean; id: string }>(res);
}

/**
 * O vencimento seguinte que o Asaas marcou para a assinatura, entre duas datas
 * (aaaa-mm-dd). Olha a cobrança já gerada e, sem ela, a próxima da recorrência.
 * `null` = nenhuma cai na janela. Falha lança.
 */
export async function vencimentoEntre(
  id: string,
  de: string,
  ate: string,
): Promise<string | null> {
  if (!/^sub_[A-Za-z0-9_]+$/.test(id)) throw new Error("Assinatura inválida.");
  const ler = async (caminho: string) =>
    handleResponse<Record<string, unknown>>(
      await fetch(`${ASAAS_BASE_URL}${caminho}`, {
        headers: getHeaders(),
        signal: AbortSignal.timeout(5000),
      }),
    );
  const naJanela = (v: unknown): v is string =>
    typeof v === "string" && v >= de && v <= ate;
  const busca = new URLSearchParams({
    subscription: id,
    "dueDate[ge]": de,
    "dueDate[le]": ate,
    limit: "10",
  });
  const { data } = await ler(`/v3/payments?${busca}`);
  const datas = (Array.isArray(data) ? data : [])
    .map((c: { dueDate?: unknown }) => c.dueDate)
    .filter(naJanela)
    .sort();
  if (datas[0]) return datas[0];
  const { nextDueDate } = await ler(`/v3/subscriptions/${id}`);
  return naJanela(nextDueDate) ? nextDueDate : null;
}

/** Apaga uma cobrança avulsa ainda aberta (a diferença de uma troca que venceu). */
export async function deletePayment(id: string) {
  if (!/^pay_[A-Za-z0-9_]+$/.test(id)) throw new Error("Cobrança inválida.");
  const res = await fetch(`${ASAAS_BASE_URL}/v3/payments/${id}`, {
    method: "DELETE",
    headers: getHeaders(),
  });
  return handleResponse<{ deleted: boolean; id: string }>(res);
}

/**
 * Muda o valor da recorrência (troca de plano, CRM 0508). `updatePendingPayments`
 * leva o valor novo também à cobrança do próximo período que o Asaas já gerou.
 */
export async function updateSubscriptionValue(id: string, value: number) {
  if (!/^sub_[A-Za-z0-9_]+$/.test(id) || !(value > 0))
    throw new Error("Assinatura ou valor inválido.");
  const res = await fetch(`${ASAAS_BASE_URL}/v3/subscriptions/${id}`, {
    method: "PUT",
    headers: getHeaders(),
    body: JSON.stringify({ value, updatePendingPayments: true }),
  });
  return handleResponse<{ id: string; value: number }>(res);
}

export async function getSubscriptionPayments(id: string) {
  const res = await fetch(`${ASAAS_BASE_URL}/v3/subscriptions/${id}/payments`, {
    headers: getHeaders(),
  });
  return handleResponse<{
    data: Array<{
      id: string;
      status: string;
      value: number;
      billingType: string;
      invoiceUrl?: string;
      bankSlipUrl?: string;
    }>;
  }>(res);
}
