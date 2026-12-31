"use client";

import { useState } from "react";
import { Check, Copy, Loader2 } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";

export type PixDaCompra = {
  paymentId: string | null;
  /** O "copia e cola", de onde sai também o QR code. */
  payload: string | null;
  /** A fatura no Asaas: o caminho quando o código não veio. */
  link: string | null;
};

const texto = (v: unknown) => (typeof v === "string" && v ? v : null);

/** O Pix que a compra devolveu, como a janela precisa dele. */
export function pixDaResposta(dados: Record<string, unknown>): PixDaCompra {
  const id = texto(dados.payment_id);
  return {
    paymentId: id?.startsWith("pay_") ? id : null,
    payload: texto(dados.pixPayload),
    link: texto(dados.pixLink),
  };
}

/** A etapa de pagar: fica na tela até o pagamento cair ou a pessoa sair. */
export function PixParaPagar({
  pix,
  valor,
  entrarNoCrm,
}: {
  pix: PixDaCompra;
  valor: string | null;
  entrarNoCrm: string;
}) {
  const [copiado, setCopiado] = useState(false);
  const [falhouCopiar, setFalhouCopiar] = useState(false);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(pix.payload ?? "");
      setCopiado(true);
      setFalhouCopiar(false);
      setTimeout(() => setCopiado(false), 3000);
    } catch {
      setFalhouCopiar(true);
    }
  };

  return (
    <div className="p-8 text-center" data-testid="pix-para-pagar">
      <h2 className="text-2xl font-bold text-slate-900 mb-2">
        Falta só pagar o Pix
      </h2>
      <p className="text-slate-600 mb-6">
        {valor ? (
          <>
            Total: <strong className="text-slate-900">{valor}</strong>.{" "}
          </>
        ) : null}
        Assim que o pagamento cair, o seu plano é liberado sozinho.
      </p>

      {pix.payload ? (
        <>
          <div className="inline-block p-4 bg-white border border-slate-200 rounded-xl mb-4">
            <QRCodeSVG value={pix.payload} size={208} title="QR code do Pix" />
          </div>
          <p className="text-sm text-slate-500 mb-4">
            Abra o aplicativo do seu banco, escolha Pix e leia o código. No
            celular, copie o código e cole em Pix copia e cola.
          </p>
          <textarea
            readOnly
            rows={3}
            aria-label="Código do Pix copia e cola"
            value={pix.payload}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full border border-slate-300 rounded-lg px-4 py-3 mb-3 text-xs text-slate-600 break-all resize-none outline-none focus:border-indigo-500"
          />
          <button
            type="button"
            onClick={copiar}
            className="w-full bg-indigo-600 text-white py-4 rounded-xl font-bold hover:bg-indigo-700 transition-colors flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/30"
          >
            {copiado ? (
              <Check className="w-5 h-5" />
            ) : (
              <Copy className="w-5 h-5" />
            )}
            {copiado ? "Código copiado" : "Copiar código do Pix"}
          </button>
          {falhouCopiar ? (
            <p role="alert" className="text-sm text-red-600 mt-2">
              Não deu para copiar. Toque no código acima e copie por ele.
            </p>
          ) : null}
        </>
      ) : pix.link ? (
        <a
          href={pix.link}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full bg-indigo-600 text-white py-4 rounded-xl font-bold hover:bg-indigo-700 transition-colors flex items-center justify-center shadow-lg shadow-indigo-600/30"
        >
          Abrir o Pix para pagar
        </a>
      ) : (
        <p className="bg-amber-50 border border-amber-100 text-amber-700 text-sm p-4 rounded-xl">
          Sua compra foi registrada, mas o código do Pix não apareceu aqui. Entre
          no CRM pelo botão abaixo e toque em &quot;Pagar a fatura em aberto&quot;.
          Não faça a compra de novo.
        </p>
      )}

      {pix.payload || pix.link ? (
        <p
          role="status"
          className="flex items-center justify-center gap-2 text-indigo-600 font-medium text-sm mt-6"
        >
          <Loader2 className="w-4 h-4 animate-spin" />
          Esperando o pagamento...
        </p>
      ) : null}

      <div className="border-t border-slate-100 mt-6 pt-6">
        <p className="text-sm text-slate-500 mb-4">
          Quer pagar depois? O link do Pix também vai para o seu e-mail.
        </p>
        <a
          href={entrarNoCrm}
          className="w-full border-2 border-slate-200 hover:border-indigo-300 text-slate-600 py-3 rounded-xl font-semibold transition-all flex items-center justify-center"
        >
          Pagar depois e entrar no CRM
        </a>
      </div>
    </div>
  );
}
