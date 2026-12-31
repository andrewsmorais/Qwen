/**
 * Só mostra o que o sistema faz de verdade, em todos os planos: entende áudio, manda o LINK de pagamento
 * (não um Pix copia e cola), confere se foi pago e leva o negócio a "Aguardando pagamento" e "Pago".
 *
 * A conversa do celular do topo da página. PURO: dado o tempo, diz o que está na tela.
 * Por ser função do tempo, pausar, retomar e recomeçar não precisam de nada além do relógio.
 */
export type Mensagem = {
  de: "cliente" | "ia";
  hora: string;
  texto?: string;
  /** Mensagem de voz do cliente: a IA entende áudio. */
  audio?: string;
  /** O link de pagamento que o agente gera (Pix ou cartão, na conta da própria empresa). */
  cobranca?: { itens: string; total: string; link: string };
  /** Etapa do funil em que o negócio fica quando esta mensagem aparece. */
  etapa?: number;
};

export const ETAPAS = ["Novo contato", "Aguardando pagamento", "Pago"] as const;

export const CONVERSA: Mensagem[] = [
  { de: "cliente", hora: "14:10", texto: "Oi, boa tarde! Vocês estão abertos?" },
  { de: "ia", hora: "14:10", texto: "Boa tarde! 😊 Estamos sim, até as 20h. O que vai querer hoje?" },
  { de: "cliente", hora: "14:11", audio: "0:06" },
  {
    de: "ia",
    hora: "14:11",
    texto: "Tem bolo de cenoura, sim! Acabou de sair do forno 🥕 O inteiro sai por R$ 48. Quer com café com leite?",
  },
  { de: "cliente", hora: "14:12", texto: "Quero! Com 2 cafés" },
  { de: "ia", hora: "14:12", texto: "Fechado! Pague por aqui, no Pix ou no cartão:", cobranca: { itens: "1 bolo + 2 cafés com leite", total: "R$ 62,00", link: "asaas.com/c/bolo62" }, etapa: 1 },
  { de: "cliente", hora: "14:13", texto: "Prontinho, paguei no Pix" },
  { de: "ia", hora: "14:13", texto: "Pagamento confirmado ✅ Fica pronto em 20 minutos. Até já!", etapa: 2 },
];

export type Cena = {
  /** Quantas mensagens já estão na conversa. */
  visiveis: number;
  iaDigitando: boolean;
  /** O que o cliente está escrevendo na caixa. */
  rascunho: string;
  gravando: boolean;
  /** O cliente está tocando no link de pagamento. */
  tocando: boolean;
  etapa: number;
  saindo: boolean;
};

const POR_LETRA = 42;
const FIM = 5200;
const SAIDA = 450;

/** Quanto dura cada mensagem, da vez de quem fala até ela aparecer. */
function tempos(m: Mensagem, depoisDoLink: boolean) {
  if (m.de === "ia") return { espera: 450, faz: Math.min(1900, 700 + (m.texto?.length ?? 0) * 14), toque: 0 };
  // Antes de escrever, dá tempo de ler a resposta; depois do link, também de abrir e pagar.
  return { espera: 1300, faz: m.audio ? 1700 : (m.texto?.length ?? 0) * POR_LETRA + 250, toque: depoisDoLink ? 1500 : 0 };
}

export function cenaEm(t: number): Cena {
  const cena: Cena = {
    visiveis: 0, iaDigitando: false, rascunho: "", gravando: false, tocando: false, etapa: 0, saindo: false,
  };
  let resta = t;
  for (const [i, m] of CONVERSA.entries()) {
    const { espera, faz, toque } = tempos(m, Boolean(CONVERSA[i - 1]?.cobranca));
    if (toque) {
      cena.tocando = resta >= espera && resta < espera + 450;
    }
    const comeca = espera + toque;
    if (resta < comeca + faz) {
      if (resta >= comeca) {
        const fez = resta - comeca;
        if (m.de === "ia") cena.iaDigitando = true;
        else if (m.audio) cena.gravando = true;
        else cena.rascunho = [...(m.texto ?? "")].slice(0, Math.floor(fez / POR_LETRA) + 1).join("");
      }
      return cena;
    }
    resta -= comeca + faz;
    cena.visiveis = i + 1;
    cena.etapa = m.etapa ?? cena.etapa;
  }
  cena.saindo = resta >= FIM;
  return cena;
}

export const DURACAO =
  CONVERSA.reduce((soma, m, i) => {
    const { espera, faz, toque } = tempos(m, Boolean(CONVERSA[i - 1]?.cobranca));
    return soma + espera + toque + faz;
  }, 0) + FIM + SAIDA;

/** Conversa completa, parada: para quem pede menos movimento no aparelho. */
export const CENA_FINAL: Cena = cenaEm(DURACAO - SAIDA - 1);
/** O que o servidor desenha: a primeira pergunta já feita e a IA respondendo. */
export const INICIO = tempos(CONVERSA[0]!, false).espera + tempos(CONVERSA[0]!, false).faz + 500;
