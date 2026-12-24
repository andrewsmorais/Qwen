import type { NextConfig } from "next";

const securityHeaders = [
  {
    key: "X-Frame-Options",
    value: "DENY",
  },
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=()",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains; preload",
  },
];

const nextConfig: NextConfig = {
  // "Sobre nós" mudou de /sobre para /sobre-nos (o endereço que buscadores e
  // assistentes de IA reconhecem como a página da empresa). O antigo continua
  // valendo e leva ao novo, para nenhum link já publicado quebrar.
  async redirects() {
    return [
      { source: "/sobre", destination: "/sobre-nos", permanent: true },
      // Um endereço só para o Google: www leva ao endereço sem www. As rotas de
      // /api ficam FORA: o aviso de pagamento do Asaas não segue redirecionamento.
      {
        source: "/:caminho((?!api(?:/|$)).*)",
        has: [{ type: "host", value: "www.chataionline.io" }],
        destination: "https://chataionline.io/:caminho",
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
