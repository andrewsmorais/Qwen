import { Header } from '@/components/Header';
import { jsonLdDaPagina, jsonLdSeguro, metadadosDaPagina } from '@/lib/seo/site';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

export const metadata = metadadosDaPagina('/exclusao-de-dados');

export default function ExclusaoDeDadosPage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdSeguro(jsonLdDaPagina('/exclusao-de-dados')) }} />
      <Header />
    <main className="min-h-screen pt-24 bg-white text-slate-700 py-16 px-6 font-sans">
      <div className="max-w-4xl mx-auto">
        <Link href="/" className="inline-flex items-center text-indigo-600 hover:text-indigo-700 mb-8 transition-colors">
          <ArrowLeft className="w-4 h-4 mr-2" />
          Voltar para a página inicial
        </Link>
        
        <header className="mb-12 border-b border-slate-200 pb-8">
          <h1 className="text-3xl md:text-5xl font-bold text-slate-900 mb-4 tracking-tight">Exclusão de dados</h1>
          <p className="text-slate-500 text-sm">Última atualização: 31 de dezembro de 2026</p>
        </header>

        <article className="space-y-6 text-lg leading-relaxed">
          <p>Você pode pedir, a qualquer momento e sem custo, que seus dados sejam apagados do ChatAI Online.</p>

          <h2 className="text-2xl font-semibold text-slate-900 mt-12 mb-6">Como pedir</h2>
          <ol className="list-decimal pl-6 space-y-3 text-slate-700">
            <li>Envie um e-mail para <a href="mailto:suporte@chataionline.io?subject=Excluir%20meus%20dados" className="text-indigo-600 hover:text-indigo-700 transition-colors">suporte@chataionline.io</a> com o assunto &quot;Excluir meus dados&quot;.</li>
            <li>Diga qual é a sua conta: o e-mail do cadastro, ou o seu nome de usuário na rede social e o nome da empresa com quem você conversou.</li>
            <li>Respondemos em até 15 (quinze) dias, confirmando o que foi apagado.</li>
          </ol>
          <p>Se você conversou com uma empresa que usa o ChatAI Online, essa empresa é a responsável pelos seus dados. Você pode pedir direto a ela, ou a nós, que encaminhamos o pedido.</p>

          <h2 className="text-2xl font-semibold text-slate-900 mt-12 mb-6">O que é apagado</h2>
          <p>Seus dados de identificação (nome, telefone e identificador na rede social) e o conteúdo das suas conversas são apagados ou tornados anônimos, sem volta. Mantemos apenas o que a lei exige, como registros de acesso e documentos fiscais.</p>

          <h2 className="text-2xl font-semibold text-slate-900 mt-12 mb-6">Como retirar o acesso à sua conta de rede social</h2>
          <p>Para quem conectou uma conta ao ChatAI Online:</p>
          <ul className="list-disc pl-6 space-y-3 text-slate-700">
            <li><strong className="text-slate-900 font-semibold">No ChatAI Online:</strong> em Conexões, Redes sociais, desconecte a conta. A chave de acesso é apagada.</li>
            <li><strong className="text-slate-900 font-semibold">No Instagram:</strong> em Configurações, Permissões de sites, Apps e sites, remova o aplicativo.</li>
            <li><strong className="text-slate-900 font-semibold">No Facebook:</strong> em Configurações, Integrações comerciais, remova o aplicativo.</li>
          </ul>
          <p>Mais detalhes na <Link href="/privacidade" className="text-indigo-600 hover:text-indigo-700 transition-colors">Política de Privacidade</Link>.</p>
        </article>
      </div>
    </main>
    </>
  );
}



