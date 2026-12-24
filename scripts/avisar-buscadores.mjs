/**
 * Avisa o Bing e os buscadores do IndexNow que a página mudou.
 * Rode DEPOIS de publicar:  npm run avisar-buscadores
 * (O Google não participa do IndexNow: nele, envie o sitemap no Search Console.)
 */
const SITE = "https://chataionline.io";
// Não é segredo: o IndexNow exige que a chave esteja publicada no próprio site.
const CHAVE = "60ff50c3e9c8f978c79fe2aa0329b6c6";

const mapa = await fetch(`${SITE}/sitemap.xml`);
if (!mapa.ok) throw new Error(`O sitemap respondeu ${mapa.status}. A página está no ar?`);
const urlList = [...(await mapa.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
if (urlList.length === 0) throw new Error("O sitemap veio vazio.");

const r = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify({ host: new URL(SITE).host, key: CHAVE, keyLocation: `${SITE}/${CHAVE}.txt`, urlList }),
});
// 200 = recebido; 202 = recebido, chave ainda em conferência.
if (r.status !== 200 && r.status !== 202) throw new Error(`O IndexNow respondeu ${r.status}: ${await r.text()}`);
console.log(`Pronto: ${urlList.length} endereços avisados (resposta ${r.status}).`);
