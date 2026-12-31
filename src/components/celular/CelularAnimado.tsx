"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Camera, CheckCheck, ChevronLeft, Mic, Pause, Phone, Play, Plus, QrCode, Video } from "lucide-react";

import s from "./celular.module.css";
import { CENA_FINAL, CONVERSA, DURACAO, ETAPAS, INICIO, cenaEm, type Cena, type Mensagem } from "./roteiro";

const ONDA = [4, 7, 11, 6, 13, 16, 9, 5, 12, 17, 14, 8, 11, 15, 7, 4, 10, 14, 9, 6, 12, 8, 5, 3];
const useLayout = typeof window === "undefined" ? useEffect : useLayoutEffect;

function Balao({ m, cena }: { m: Mensagem; cena: Cena }) {
  const cliente = m.de === "cliente";
  return (
    <div className={`${s.balao} ${cliente ? s.cliente : s.ia}`}>
      {m.audio ? (
        <div className={s.audio}>
          <Play className={s.tocar} fill="currentColor" strokeWidth={0} />
          <span className={s.onda}>
            {ONDA.map((h, i) => (
              <i key={i} style={{ height: `${h / 16}em`, animationDelay: `${0.5 + i * 0.09}s` }} />
            ))}
          </span>
          <span className={s.duracao}>{m.audio}</span>
        </div>
      ) : (
        <span>{m.texto}</span>
      )}
      {m.pix && (
        <span className={s.pix}>
          <span className={s.pixTopo}>
            <span className={s.pixIcone}>
              <QrCode />
            </span>
            <span>
              <b>{m.pix.total}</b>
              <small>{m.pix.itens}</small>
            </span>
          </span>
          <span className={`${s.pixBotao} ${cena.tocando ? s.tocado : ""}`}>
            {cena.copiou ? "Código copiado" : "Copiar código Pix"}
          </span>
        </span>
      )}
      <span className={s.hora}>
        {m.hora}
        {cliente && <CheckCheck className={s.lido} />}
      </span>
    </div>
  );
}

/** O celular do topo: uma venda inteira pelo WhatsApp, do "oi" ao Pix pago, com o funil andando junto. */
export function CelularAnimado() {
  const [cena, setCena] = useState<Cena>(() => cenaEm(INICIO));
  const [pausado, setPausado] = useState(false);
  const [volta, setVolta] = useState(0);
  const raiz = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const altura = useRef<number | null>(null);
  const tempo = useRef(INICIO);

  useEffect(() => {
    if (pausado) return;
    const menosMovimento = window.matchMedia("(prefers-reduced-motion: reduce)");
    let naTela = true;
    let antes = performance.now();
    let chave = "";
    const observador = new IntersectionObserver(([e]) => {
      naTela = e?.isIntersecting ?? true;
    });
    if (raiz.current) observador.observe(raiz.current);
    const relogio = window.setInterval(() => {
      const agora = performance.now();
      // Teto por batida: aba que volta do fundo continua de onde parou, sem pular a conversa.
      const passou = Math.min(agora - antes, 100);
      antes = agora;
      if (menosMovimento.matches) {
        if (chave !== "fim") setCena(CENA_FINAL);
        chave = "fim";
        return;
      }
      if (!naTela || document.hidden) return;
      tempo.current += passou;
      if (tempo.current >= DURACAO) {
        tempo.current = 0;
        altura.current = null;
        setVolta((v) => v + 1);
      }
      const nova = cenaEm(tempo.current);
      const novaChave = JSON.stringify(nova);
      if (novaChave !== chave) setCena(nova);
      chave = novaChave;
    }, 40);
    return () => {
      window.clearInterval(relogio);
      observador.disconnect();
    };
  }, [pausado]);

  // A conversa fica presa embaixo: quando cresce, desliza para cima em vez de pular.
  useLayout(() => {
    const el = lista.current;
    if (!el) return;
    const nova = el.offsetHeight;
    const cresceu = altura.current === null ? 0 : nova - altura.current;
    altura.current = nova;
    if (cresceu && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.animate([{ transform: `translateY(${cresceu}px)` }, { transform: "none" }], {
        duration: 320,
        easing: "cubic-bezier(.2,.8,.2,1)",
      });
    }
  }, [cena.visiveis, cena.iaDigitando, volta]);

  const escrevendo = cena.rascunho !== "";
  return (
    <div ref={raiz} className={s.raiz}>
      <div
        role="img"
        aria-label="Celular com uma venda pelo WhatsApp: o cliente pergunta por texto e por áudio, a IA do ChatAI Online responde, envia a cobrança por Pix e confirma o pagamento."
      >
        <ol className={s.funil} aria-hidden="true">
          {ETAPAS.map((nome, i) => (
            <li key={nome} className={i < cena.etapa ? s.feita : i === cena.etapa ? s.atual : undefined}>
              {nome}
            </li>
          ))}
        </ol>
        <div className={s.aparelho} aria-hidden="true">
          <i className={`${s.lateral} ${s.volumeMais}`} />
          <i className={`${s.lateral} ${s.volumeMenos}`} />
          <i className={`${s.lateral} ${s.ligar}`} />
          <div className={s.tela}>
            <div className={s.status}>
              <b>{CONVERSA[Math.max(cena.visiveis, 1) - 1]?.hora}</b>
              <span className={s.ilha} />
              <span className={s.sinais}>
                <i className={s.antena}>
                  <u />
                  <u />
                  <u />
                  <u />
                </i>
                <i className={s.bateria} />
              </span>
            </div>
            <div className={s.topo}>
              <ChevronLeft className={s.voltar} />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo-192.webp" alt="" width={36} height={36} className={s.foto} />
              <span className={s.nome}>
                <b>
                  Chat<em>AI</em> Online
                </b>
                <small className={cena.iaDigitando ? s.digitando : undefined}>
                  {cena.iaDigitando ? "digitando…" : "online"}
                </small>
              </span>
              <Video />
              <Phone />
            </div>
            <div className={`${s.conversa} ${cena.saindo ? s.saindo : ""}`}>
              <div ref={lista} className={s.lista} key={volta}>
                <span className={s.dia}>Hoje</span>
                {CONVERSA.slice(0, cena.visiveis).map((m, i) => (
                  <Balao key={i} m={m} cena={cena} />
                ))}
                {cena.iaDigitando && (
                  <div className={`${s.balao} ${s.ia} ${s.pontos}`}>
                    <i />
                    <i />
                    <i />
                  </div>
                )}
              </div>
            </div>
            <div className={s.barra}>
              <Plus />
              <span className={s.caixa}>
                {cena.gravando ? (
                  <span className={s.gravando}>
                    <i /> Gravando áudio
                  </span>
                ) : escrevendo ? (
                  <span className={s.rascunho}>
                    <bdi>{cena.rascunho}</bdi>
                  </span>
                ) : (
                  <span className={s.vazio}>Mensagem</span>
                )}
              </span>
              {!escrevendo && !cena.gravando && <Camera />}
              <span className={`${s.enviar} ${escrevendo || cena.gravando ? s.ativo : ""}`}>
                {escrevendo ? <Play fill="currentColor" strokeWidth={0} /> : <Mic />}
              </span>
            </div>
            <i className={s.inicio} />
          </div>
        </div>
      </div>
      <button
        type="button"
        className={s.pausar}
        onClick={() => setPausado((p) => !p)}
        aria-label={pausado ? "Continuar a animação" : "Pausar a animação"}
      >
        {pausado ? <Play fill="currentColor" strokeWidth={0} /> : <Pause fill="currentColor" strokeWidth={0} />}
      </button>
    </div>
  );
}
