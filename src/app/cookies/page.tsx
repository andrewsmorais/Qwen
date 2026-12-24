import { Header } from '@/components/Header';
import { jsonLdDaPagina, jsonLdSeguro, metadadosDaPagina } from '@/lib/seo/site';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

export const metadata = metadadosDaPagina('/cookies');

export default function CookiesPage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdSeguro(jsonLdDaPagina('/cookies')) }} />
      <Header />
    <main className="min-h-screen pt-24 bg-white text-slate-700 py-16 px-6 font-sans">
      <div className="max-w-4xl mx-auto">
        <Link href="/" className="inline-flex items-center text-indigo-600 hover:text-indigo-700 mb-8 transition-colors">
          <ArrowLeft className="w-4 h-4 mr-2" />
          Voltar para a página inicial
        </Link>
        
        <header className="mb-12 border-b border-slate-200 pb-8">
          <h1 className="text-3xl md:text-5xl font-bold text-slate-900 mb-4 tracking-tight">Política de Cookies</h1>
          <p className="text-slate-500 text-sm">Última atualização: 24 de dezembro de 2026</p>
        </header>
        
        <article className="space-y-6 text-lg leading-relaxed">
          <p>
            O ChatAI Online, operado por Andrews Rocha De Morais, inscrito sob o CPF n.º 423.495.698-88, com sede na Avenida Marginal, 761, CEP 11687-147, Ubatuba - São Paulo, Brasil, explica nesta página como usa cookies e tecnologias semelhantes no website <em className="text-slate-500">chataionline.io</em> e nos seus subdomínios.
          </p>
          <p>
            Esta Política de Cookies explica o que são cookies, para que os utilizamos e como pode geri-los ou desativá-los no seu navegador.
          </p>

          <h2 className="text-2xl font-semibold text-slate-900 mt-12 mb-6">1. O que são Cookies?</h2>
          <p><strong className="text-slate-900 font-semibold">1.1.</strong> Cookies são pequenos ficheiros de texto guardados no seu computador, telemóvel ou tablet quando visita um website ou utiliza uma aplicação online.</p>
          <p><strong className="text-slate-900 font-semibold">1.2.</strong> Estes ficheiros armazenam informações pontuais de navegação que permitem reconhecer o seu dispositivo, manter a sua sessão ativa no CRM e memorizar preferências.</p>

          <h2 className="text-2xl font-semibold text-slate-900 mt-12 mb-6">2. Categorias de Cookies Utilizados</h2>
          <p>Usamos apenas o necessário para o sistema funcionar:</p>
          <ul className="list-disc pl-6 space-y-4 mt-4 text-slate-700">
            <li>
              <strong className="text-slate-900 font-semibold block mb-1">Cookies Estritamente Necessários (Essenciais):</strong>
              Fundamentais para o login e a navegação segura no CRM. Não podem ser desativados sem comprometer o acesso ao sistema.
            </li>
            <li>
              <strong className="text-slate-900 font-semibold block mb-1">Preferências:</strong>
              Gravam no seu navegador escolhas feitas no CRM (como aparência, estado de menus e filtros), para não precisar reconfigurar o painel a cada acesso.
            </li>
          </ul>
          <p>
            <strong className="text-slate-900 font-semibold">Não usamos, hoje, cookies de análise de visitas nem de publicidade</strong> no site <em className="text-slate-500">chataionline.io</em>. Se passarmos a usar, atualizaremos esta página antes e pediremos o seu consentimento quando a lei exigir.
          </p>

          <h2 className="text-2xl font-semibold text-slate-900 mt-12 mb-6">3. Cookies de Terceiros</h2>
          <p><strong className="text-slate-900 font-semibold">3.1.</strong> Alguns serviços de terceiros podem gravar cookies próprios em situações específicas: a Cloudflare, na verificação contra robôs durante o pagamento (quando ativada), e a Meta, quando o USUÁRIO escolhe conectar a API oficial do WhatsApp dentro do CRM.</p>
          <p><strong className="text-slate-900 font-semibold">3.2.</strong> Esses terceiros tratam os dados de acordo com as suas próprias políticas de privacidade.</p>

          <h2 className="text-2xl font-semibold text-slate-900 mt-12 mb-6">4. Como Gerir ou Desativar Cookies</h2>
          <p><strong className="text-slate-900 font-semibold">4.1.</strong> Pode alterar as permissões de cookies a qualquer momento diretamente nas definições do seu navegador web. A maioria dos browsers permite bloquear todos os cookies, rejeitar cookies de terceiros ou alertar quando um cookie é enviado.</p>
          <p><strong className="text-slate-900 font-semibold">4.2.</strong> Consulte as instruções do seu navegador:</p>
          <ul className="list-disc pl-6 space-y-3 mt-4 text-slate-700">
            <li><strong className="text-slate-900 font-semibold">Google Chrome:</strong> Definições &gt; Privacidade e segurança &gt; Cookies e outros dados do site.</li>
            <li><strong className="text-slate-900 font-semibold">Mozilla Firefox:</strong> Opções &gt; Privacidade e Segurança &gt; Cookies e dados de sites.</li>
            <li><strong className="text-slate-900 font-semibold">Safari:</strong> Preferências &gt; Privacidade &gt; Gerir dados do site.</li>
            <li><strong className="text-slate-900 font-semibold">Microsoft Edge:</strong> Definições &gt; Permissões do site &gt; Cookies e dados do site.</li>
          </ul>
          <p className="mt-4 italic text-slate-500 text-sm">
            Nota: Ao bloquear ou eliminar cookies estritamente necessários, determinadas funcionalidades do painel do CRM ou o acesso com login podem deixar de funcionar corretamente.
          </p>

          <h2 className="text-2xl font-semibold text-slate-900 mt-12 mb-6">5. Alterações nesta Política de Cookies</h2>
          <p>
            Podemos atualizar esta política periodicamente para refletir alterações nos cookies utilizados ou por exigências legais e regulatórias. Recomendamos a consulta regular desta página para se manter informado sobre o uso destas tecnologias.
          </p>

          <h2 className="text-2xl font-semibold text-slate-900 mt-12 mb-6">6. Contacto e Dúvidas</h2>
          <p>Para quaisquer questões sobre o tratamento de cookies ou sobre os nossos termos legais, envie uma mensagem para os nossos canais de suporte:</p>
          <ul className="list-disc pl-6 space-y-3 mt-4 text-slate-700">
            <li><strong className="text-slate-900 font-semibold">Titular do Serviço:</strong> Andrews Rocha De Morais</li>
            <li><strong className="text-slate-900 font-semibold">E-mail de Contacto:</strong> <a href="mailto:suporte@chataionline.io" className="text-indigo-600 hover:text-indigo-700 transition-colors">suporte@chataionline.io</a></li>
            <li><strong className="text-slate-900 font-semibold">Localização:</strong> Avenida Marginal, 761, Ubatuba - São Paulo, Brasil</li>
          </ul>
        </article>
      </div>
    </main>
    </>
  );
}



