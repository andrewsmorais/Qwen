import { PLANOS } from "@/lib/planos";

/**
 * OS GUIAS — páginas que respondem a perguntas que a pessoa faz ANTES de
 * procurar um produto. Cada um abre com a resposta direta (é o trecho que o
 * Google e os assistentes de IA citam) e só depois explica.
 *
 * Regra: só entra aqui o que o CRM faz de verdade (conferido no DeskcommCRM em
 * 24/12/2026) ou o que tem fonte com link. Nada de número de mercado sem fonte,
 * depoimento inventado ou promessa de resultado. Mudou no CRM, muda aqui — e a
 * data `atualizadoEm` junto.
 */
export type Bloco =
  | { tipo: "texto"; texto: string }
  | { tipo: "lista"; itens: string[]; numerada?: boolean }
  | { tipo: "tabela"; colunas: string[]; linhas: string[][] };

export type Guia = {
  slug: string;
  /** Rodapé e migalha. */
  nomeCurto: string;
  titulo: string;
  tituloSeo: string;
  descricao: string;
  /** A resposta direta, em até três frases. */
  resposta: string;
  secoes: { titulo: string; blocos: Bloco[] }[];
  perguntas: { q: string; a: string }[];
  fontes?: { nome: string; url: string }[];
  publicadoEm: string;
  atualizadoEm: string;
};

const brl = (centavos: number) =>
  (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\s/g, " ");
const ESSENCIAL = brl(PLANOS.essencial.price_monthly);
const HOJE = "2026-12-24";

export const GUIAS: Guia[] = [
  {
    slug: "recuperar-carrinho-abandonado-whatsapp",
    nomeCurto: "Recuperar carrinho",
    titulo: "Como recuperar carrinho abandonado e Pix não pago pelo WhatsApp",
    tituloSeo: "Recuperar carrinho abandonado e Pix pelo WhatsApp",
    descricao:
      "Passo a passo para lembrar pelo WhatsApp quem abandonou o carrinho ou não pagou o Pix: o que ligar na loja, quando mandar e quando parar.",
    resposta:
      "Para recuperar um carrinho abandonado pelo WhatsApp, a loja precisa avisar o seu sistema de atendimento na hora em que a pessoa sai do checkout. O sistema espera cerca de 30 minutos, manda uma mensagem com o produto e o link que retoma a compra, e para sozinho se a pessoa pagar ou responder. No ChatAI Online isso funciona em todos os planos.",
    secoes: [
      {
        titulo: "Como funciona, do carrinho à venda",
        blocos: [
          {
            tipo: "lista",
            numerada: true,
            itens: [
              "A pessoa sai do checkout, ou gera um Pix e não paga.",
              "A loja avisa o ChatAI Online por um endereço (webhook) que você cola uma vez no painel dela.",
              "A pessoa entra no funil, na etapa Carrinho abandonado ou Aguardando pagamento, com o produto e o link do checkout.",
              "O lembrete sai sozinho pelo WhatsApp.",
              "Se o pagamento entrar, o lembrete para e a pessoa recebe a confirmação. Se ela responder, a conversa vai para o atendimento.",
            ],
          },
        ],
      },
      {
        titulo: "Quando mandar cada mensagem",
        blocos: [
          {
            tipo: "texto",
            texto:
              "Estes são os tempos que o ChatAI Online já traz prontos. Você lê e muda os textos antes de ligar.",
          },
          {
            tipo: "tabela",
            colunas: ["Situação", "Primeira mensagem", "Última mensagem"],
            linhas: [
              ["Carrinho abandonado", "30 minutos depois", "Cerca de 20 horas depois da primeira"],
              ["Pix não pago", "15 minutos depois", "Cerca de 20 horas depois da primeira"],
              ["Pagamento confirmado", "Na hora", "Não há segunda mensagem"],
            ],
          },
          {
            tipo: "texto",
            texto:
              "Os 30 minutos existem por um motivo simples: muita gente só trocou de aba ou foi buscar o cartão. E são só dois lembretes porque insistir mais do que isso incomoda o cliente e põe o seu número em risco.",
          },
        ],
      },
      {
        titulo: "O que cada plataforma avisa",
        blocos: [
          {
            tipo: "tabela",
            colunas: ["Plataforma", "Carrinho abandonado", "Pedido e pagamento"],
            linhas: [
              ["Shopify", "Sim", "Sim"],
              ["Yampi", "Sim", "Sim"],
              ["CartPanda", "Não: a loja não envia esse aviso", "Sim"],
              ["Kiwify, Cakto e Kirvano", "Sim", "Sim"],
              ["WooCommerce", "Não: a loja não envia esse aviso", "Sim"],
              ["Hotmart", "Não", "Sim, com Pix e compra vencida"],
              ["Wix", "Pelas Automações do Wix", "Pelas Automações do Wix"],
              ["Nuvemshop", "Em breve", "Em breve"],
            ],
          },
        ],
      },
      {
        titulo: "Cuidados para não perder o número",
        blocos: [
          {
            tipo: "lista",
            itens: [
              "Fale só com quem comprou ou começou a comprar na sua loja.",
              "Diga na primeira linha de onde você está falando e qual era o produto.",
              "Pare quando a pessoa pedir. O ChatAI Online reconhece o pedido e bloqueia novos envios.",
              "Não use a recuperação para mandar promoção em massa.",
            ],
          },
        ],
      },
    ],
    perguntas: [
      {
        q: "Preciso saber programar para ligar a loja?",
        a: "Não. Você copia um endereço no ChatAI Online e cola na área de webhooks da sua loja. Quando a loja mostra uma chave de assinatura, você cola essa chave de volta no sistema.",
      },
      {
        q: "A recuperação de carrinho é paga à parte?",
        a: `Não. Ela está nos três planos, a partir do Essencial, de ${ESSENCIAL} por mês. No Essencial a mensagem é um texto pronto; a partir do Impulso, a IA também pode escrever a mensagem.`,
      },
      {
        q: "E se o cliente pagar enquanto o lembrete está programado?",
        a: "O aviso de pagamento tira a pessoa da etapa de espera e cancela o lembrete.",
      },
    ],
    publicadoEm: HOJE,
    atualizadoEm: HOJE,
  },
  {
    slug: "agente-de-ia-ou-chatbot-whatsapp",
    nomeCurto: "Agente de IA ou chatbot",
    titulo: "Agente de IA ou chatbot no WhatsApp: qual a diferença e qual usar",
    tituloSeo: "Agente de IA ou chatbot no WhatsApp: qual usar",
    descricao:
      "O chatbot segue um caminho que você desenha; o agente de IA entende a conversa e decide a resposta. Veja a diferença e quando usar os dois juntos.",
    resposta:
      "O chatbot segue um caminho fixo que você desenhou: a pessoa escolhe opções e ele responde sempre igual. O agente de IA entende o que foi escrito ou falado, consulta os materiais da empresa e conduz a conversa. Use o chatbot para o que se repete e o agente de IA para vender, tirar dúvidas abertas e agendar.",
    secoes: [
      {
        titulo: "Comparação lado a lado",
        blocos: [
          {
            tipo: "tabela",
            colunas: ["", "Chatbot", "Agente de IA"],
            linhas: [
              ["Como responde", "Segue os passos que você montou", "Entende a pergunta e monta a resposta"],
              ["Pergunta fora do roteiro", "Repete as opções ou chama uma pessoa", "Responde com base nos seus materiais"],
              ["Áudio e foto", "Não interpreta", "Entende áudio e foto"],
              ["Previsibilidade", "Total: a mesma entrada dá a mesma resposta", "Varia o texto, dentro das regras que você deu"],
              ["Bom para", "Menu, segunda via, horário, triagem", "Venda, dúvida aberta, orçamento, agendamento"],
              ["Preparação", "Desenhar o fluxo", "Escrever as instruções e subir os materiais"],
            ],
          },
        ],
      },
      {
        titulo: "Quando o chatbot basta",
        blocos: [
          {
            tipo: "texto",
            texto:
              "Se quase todas as mensagens cabem em cinco ou seis opções, o chatbot resolve: horário, endereço, segunda via, falar com um setor. Ele também é a melhor porta de entrada quando o cliente prefere clicar em vez de escrever.",
          },
        ],
      },
      {
        titulo: "Quando vale usar o agente de IA",
        blocos: [
          {
            tipo: "texto",
            texto:
              "Quando a pessoa escreve do jeito dela, manda áudio, compara produtos ou precisa ser convencida. O agente pergunta o que falta, responde com o que está nos seus materiais, marca o horário e passa a conversa para uma pessoa quando o assunto pede.",
          },
        ],
      },
      {
        titulo: "Como usar os dois juntos",
        blocos: [
          {
            tipo: "lista",
            itens: [
              "Um número com o chatbot, para suporte e perguntas repetidas, e outro com o agente de IA, para vendas.",
              "No mesmo número, o chatbot abre com o menu e transfere para o agente de IA na opção de vendas.",
              "Nos dois casos, um atendente pode assumir a conversa a qualquer momento.",
            ],
          },
          {
            tipo: "texto",
            texto:
              "No ChatAI Online, o plano Essencial já inclui um agente de IA, um chatbot e dois números de WhatsApp, o que permite essa divisão desde o começo.",
          },
        ],
      },
    ],
    perguntas: [
      {
        q: "O agente de IA inventa informação?",
        a: "Todo modelo de IA pode errar. Para reduzir isso, o agente do ChatAI Online é orientado a responder preço e regra só com o que está nos seus materiais e a chamar uma pessoa quando não achar a resposta. Teste antes de publicar.",
      },
      {
        q: "Preciso trocar meu chatbot por um agente de IA?",
        a: "Não. Os dois funcionam juntos, e o chatbot continua sendo a melhor escolha para o que é sempre igual.",
      },
      {
        q: "Existe limite de mensagens da IA?",
        a: "Nos planos do ChatAI Online o uso da IA não tem limite. O que muda entre os planos é a quantidade de agentes, chatbots e números.",
      },
    ],
    publicadoEm: HOJE,
    atualizadoEm: HOJE,
  },
  {
    slug: "agendamento-automatico-whatsapp",
    nomeCurto: "Agendamento automático",
    titulo: "Agendamento automático pelo WhatsApp para barbearia, salão e clínica",
    tituloSeo: "Agendamento automático pelo WhatsApp",
    descricao:
      "Como deixar o cliente marcar horário pelo WhatsApp sem ninguém da equipe digitar: o que preparar, como evitar horário duplicado e o que a IA faz.",
    resposta:
      "No agendamento automático, o cliente pede o horário no WhatsApp, o sistema consulta a agenda da equipe, oferece só os horários livres e grava o compromisso, sem ninguém da equipe digitar. Para funcionar, a empresa precisa cadastrar os serviços com a duração de cada um e os horários em que cada profissional atende.",
    secoes: [
      {
        titulo: "O que preparar antes",
        blocos: [
          {
            tipo: "lista",
            numerada: true,
            itens: [
              "Os serviços e quanto tempo cada um leva. Um corte de 40 minutos e uma coloração de 2 horas não podem ocupar o mesmo espaço.",
              "Os dias e horários de cada profissional, com as folgas.",
              "A regra de cancelamento e de atraso, para a IA responder igual à equipe.",
              "Preço, endereço e formas de pagamento, que são as perguntas que vêm antes de marcar.",
            ],
          },
        ],
      },
      {
        titulo: "Como fica a conversa",
        blocos: [
          {
            tipo: "texto",
            texto:
              "O cliente escreve “tem horário sábado de manhã para corte?”. O agente olha a agenda, oferece os horários livres, confirma o nome e grava. O compromisso aparece na agenda da equipe na mesma hora, e o profissional pode ser avisado no próprio WhatsApp.",
          },
          {
            tipo: "texto",
            texto:
              "Quem prefere clicar em vez de escrever pode receber um menu do chatbot com serviço, profissional e horário.",
          },
        ],
      },
      {
        titulo: "Como evitar dois clientes no mesmo horário",
        blocos: [
          {
            tipo: "texto",
            texto:
              "O horário precisa sair de uma agenda só. No ChatAI Online, o que a IA marca, o que o chatbot marca e o que a equipe marca à mão caem na mesma agenda, e um horário ocupado é recusado. Quem conecta o Google Agenda também tem os compromissos do Google contados como ocupados.",
          },
        ],
      },
      {
        titulo: "Depois de marcar",
        blocos: [
          {
            tipo: "lista",
            itens: [
              "O cliente recebe lembrete do horário.",
              "A equipe registra se a pessoa compareceu ou faltou.",
              "Quem faltou pode receber uma mensagem para remarcar.",
            ],
          },
        ],
      },
    ],
    perguntas: [
      {
        q: "O agendamento está em qual plano?",
        a: `Em todos os planos do ChatAI Online, a partir do Essencial, de ${ESSENCIAL} por mês, tanto pela IA quanto pelo chatbot.`,
      },
      {
        q: "Funciona com mais de um profissional?",
        a: "Sim. Cada profissional que é usuário do sistema tem os próprios horários. O plano Essencial inclui 2 usuários, o Impulso 4 e o Escala 6.",
      },
      {
        q: "Clínica pode usar?",
        a: "Sim, para marcar, lembrar e responder dúvidas de atendimento. A IA não deve dar diagnóstico nem orientar sobre sintomas: nesses casos ela precisa chamar a equipe.",
      },
    ],
    publicadoEm: HOJE,
    atualizadoEm: HOJE,
  },
  {
    slug: "whatsapp-qr-code-ou-api-oficial",
    nomeCurto: "QR code ou API oficial",
    titulo: "WhatsApp por QR code ou API oficial da Meta: riscos, custos e como escolher",
    tituloSeo: "WhatsApp por QR code ou API oficial da Meta",
    descricao:
      "O QR code é simples e sem cobrança por mensagem, mas pode ser bloqueado pelo WhatsApp. A API oficial é autorizada, com cobrança da Meta. Compare.",
    resposta:
      "Conectar por QR code é rápido e não tem cobrança por mensagem, mas não é uma integração oficial da Meta: o WhatsApp pode desconectar ou bloquear o número. A API oficial é o caminho autorizado, exige cadastro na Meta e tem cobrança por mensagem. Volume alto, envio de campanhas e número que não pode parar pedem a API oficial.",
    secoes: [
      {
        titulo: "Comparação lado a lado",
        blocos: [
          {
            tipo: "tabela",
            colunas: ["", "QR code", "API oficial"],
            linhas: [
              ["Autorizada pela Meta", "Não", "Sim"],
              ["Como conecta", "Lê o QR code com o celular, como no WhatsApp Web", "Cadastro da empresa e do número na Meta"],
              ["Cobrança por mensagem", "Não há", "Sim, da Meta, conforme o tipo de mensagem"],
              ["Celular", "Continua com o WhatsApp no aparelho", "No ChatAI Online, o número sai do aplicativo do celular"],
              ["Iniciar conversa", "Texto livre, com o risco de bloqueio", "Só com modelo aprovado pela Meta"],
              ["Risco de bloqueio", "Existe, inclusive sem aviso", "Bem menor, seguindo as regras da Meta"],
            ],
          },
        ],
      },
      {
        titulo: "O risco do QR code, sem rodeio",
        blocos: [
          {
            tipo: "texto",
            texto:
              "Os termos do WhatsApp não permitem envio automático ou em massa pelo aplicativo, e a central de ajuda diz que contas que fazem isso podem ser banidas. Nenhuma ferramenta que conecta por QR code consegue eliminar esse risco, e quem promete “sem bloqueio” está prometendo o que não controla.",
          },
          {
            tipo: "texto",
            texto:
              "O que dá para fazer é reduzir: responder quem chamou, não comprar lista, não disparar em massa, respeitar quem pede para parar e aquecer um número novo aos poucos. Por isso os planos do ChatAI Online não incluem disparo em massa.",
          },
        ],
      },
      {
        titulo: "O que a Meta cobra na API oficial",
        blocos: [
          {
            tipo: "texto",
            texto:
              "A cobrança é por mensagem entregue e depende do tipo: marketing, utilidade, autenticação ou serviço. Desde 1º de outubro de 2026, as respostas livres dentro da janela de 24 horas também são cobradas depois de uma franquia mensal de 1.000 por número. Os valores mudam: confira a tabela da Meta antes de fazer a conta.",
          },
        ],
      },
      {
        titulo: "Como escolher",
        blocos: [
          {
            tipo: "lista",
            itens: [
              "Negócio local que responde quem chama: o QR code costuma bastar, sabendo do risco.",
              "Número principal da empresa, que não pode parar: API oficial.",
              "Muitos contatos por dia ou mensagens para quem não chamou primeiro: API oficial.",
              "Em dúvida: comece com um número separado no QR code e deixe o principal fora.",
            ],
          },
          {
            tipo: "texto",
            texto:
              "No ChatAI Online, os planos conectam por QR code. A API oficial é contratada à parte, e as mensagens da Meta são pagas por você direto à Meta, sem intermediário.",
          },
        ],
      },
    ],
    perguntas: [
      {
        q: "Meu número pode ser bloqueado usando o ChatAI Online por QR code?",
        a: "Pode. A conexão por QR code não é oficial, e o WhatsApp pode desconectar ou banir o número. Isso está nos nossos Termos de Uso. As proteções de ritmo e horário reduzem o risco, mas não o eliminam.",
      },
      {
        q: "Posso começar no QR code e mudar para a API oficial depois?",
        a: "Sim. Como, no ChatAI Online, o número da API oficial não fica no aplicativo do celular ao mesmo tempo, planeje a troca para um horário de pouco movimento.",
      },
    ],
    fontes: [
      { nome: "WhatsApp: uso não autorizado de mensagens automáticas ou em massa", url: "https://faq.whatsapp.com/5957850900902049/" },
      { nome: "WhatsApp: como usar o WhatsApp com responsabilidade", url: "https://faq.whatsapp.com/361005896189245/" },
      { nome: "Wati: mudança de preços da API do WhatsApp em outubro de 2026", url: "https://www.wati.io/pt-br/blog/precos-da-plataforma-do-whatsapp-business/" },
    ],
    publicadoEm: HOJE,
    atualizadoEm: HOJE,
  },
];

export const caminhoDoGuia = (slug: string) => `/guias/${slug}`;
export const guiaPorSlug = (slug: string) => GUIAS.find((g) => g.slug === slug);
