# Publicar a página de vendas na VPS

> Em português simples. A VPS roda o CRM e esta página lado a lado; quem atende a
> internet é o **Caddy** do CRM. A página roda no **pm2** (`chatai-landing`, porta
> 3001).

## Ordem

1. Atualize o **CRM primeiro**. A página escreve no banco do CRM, e uma página
   mais nova que o banco pode pedir coisa que o banco ainda não tem.
   Desde 03/12 a página precisa do CRM **2.1.0 ou mais novo**: ele traz a tabela
   `cartoes_que_usaram_teste` (um cartão, um teste) e a tela "Confirme seu
   e-mail" que destrava as contas novas do checkout. E o **envio de e-mails do
   CRM precisa estar ligado** (Resend ou SMTP): sem ele, quem compra fica preso
   na tela de confirmação.
2. Depois atualize a página: `git pull`, a instalação e o build do jeito que a
   pasta já usa (o repositório tem `package-lock.json` e `pnpm-lock.yaml`; confira
   qual dos dois a VPS usou antes de escolher), e por fim `pm2 restart chatai-landing`.

## O endereço de quem compra (limite de tentativas e cartão)

O checkout limita as tentativas por endereço (IP) e envia esse endereço ao
Asaas no pagamento com cartão. Ele lê o endereço de um cabeçalho, e só de um
cabeçalho que o **Caddy grava por cima** do que o visitante mandou.

O Caddy **não** faz isso sozinho com o `X-Real-IP`. Sem a linha abaixo, qualquer
pessoa escreve um endereço falso e escapa do limite.

### 1. O bloco da página no Caddyfile

```
chataionline.io, www.chataionline.io {
	encode gzip
	reverse_proxy 172.16.2.1:3001 {
		header_up X-Real-IP {remote_host}
	}
}
```

`{remote_host}` é o endereço de quem abriu a conexão com o Caddy. A linha
`header_up` **substitui** qualquer `X-Real-IP` que o visitante tenha mandado.

Esse bloco é um acréscimo nosso ao Caddyfile do CRM. Antes de atualizar o CRM,
tire-o (`git checkout -- Caddyfile`) e, depois da atualização, ponha-o de volta;
endereço repetido no Caddyfile derruba o Caddy.

### 2. A variável no `.env` da página

Só **depois** do passo 1:

```
ORIGEM_CARTAO_CABECALHO=x-real-ip
```

Sem ela, o pagamento com cartão fica desligado (a página oferece Pix e boleto) e
o limite de tentativas vira um balde só para todo mundo.

### 3. A porta 3001 não pode estar aberta para a internet

Quem chega direto na porta 3001 pula o Caddy e escreve o cabeçalho que quiser.
Do seu computador (não da VPS), troque `IP_DA_VPS` pelo endereço da VPS:

```
curl -m 5 http://IP_DA_VPS:3001
```

O certo é **dar erro ou tempo esgotado**. Se a página responder, a porta está
aberta e é preciso fechá-la antes de ligar a variável do passo 2.

**Como ela foi fechada na VPS (09/12/2026):** a página escuta só no endereço
interno por onde o Caddy fala com ela, e não em todos os endereços. O pm2 roda
assim, e esta é a forma de recriar o processo se um dia for preciso:

```
pm2 delete chatai-landing
pm2 start npm --name chatai-landing --cwd /root/chatai-landing -- start -- -H 172.16.2.1 -p 3001
pm2 save
```

Para conferir: `ss -ltnp | grep ':3001'` tem de mostrar `172.16.2.1:3001`, e
nunca `*:3001`. Se a rede do Docker do CRM for recriada com outro endereço,
troque o `172.16.2.1` aqui e no bloco do Caddyfile.

## Trava contra robôs no checkout (recomendada antes de anunciar)

O checkout já sabe usar o Turnstile, da Cloudflare (grátis), mas ele nasce
**desligado**. Sem ele, quem segura robô testando cartão roubado é só o limite de
tentativas. Crie o widget no painel da Cloudflare para `chataionline.io` e ponha
as duas chaves no `.env` da página, **antes do build** (a primeira entra na página
durante o build):

```
NEXT_PUBLIC_TURNSTILE_SITE_KEY=...
TURNSTILE_SECRET_KEY=...
```

Ponha as duas juntas: só a secreta, e nenhuma compra passa.

## Avisos do Asaas (webhook)

No painel do Asaas, o webhook precisa ter ligados os eventos de cobrança
(confirmada, recebida, vencida, removida, estornada, contestação) e os de
assinatura (atualizada, inativada, removida). Um aviso de pagamento pode receber
`503` uma vez e ser reenviado pelo Asaas: é o checkout ainda gravando a
assinatura, e é esperado.

## A instalação usa npm

A VPS instala com `npm ci`. O `.npmrc` do repositório liga `legacy-peer-deps`,
porque sem ele o npm trava ao resolver as dependências de par do vitest
(`Cannot read properties of null (reading 'edgesOut')`). Quem mudar o
`package.json` regenera o lock com `npm install --package-lock-only` e confere
num diretório limpo que o `npm ci` passa antes de subir.

### Como conferir que funcionou

Na VPS, depois do passo 1:

```
curl -s -o /dev/null -w "%{http_code}\n" -H "X-Real-IP: 1.2.3.4" https://chataionline.io
```

Tem de responder `200`. O cabeçalho falso é trocado pelo Caddy e não chega à página.

## Depois de publicar: avisar os buscadores

```
npm run avisar-buscadores
```

Avisa o Bing (de onde vem parte das respostas do ChatGPT e do Copilot) e os outros
buscadores do IndexNow. O **Google** não usa esse aviso: nele, abra o Search
Console e envie `sitemap.xml` uma vez.
