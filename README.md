# Mod Commons

Um MVP para descobrir e compartilhar mods e jogos. O catálogo e os downloads são públicos; o envio exige uma conta.

## O que já funciona

- Cadastro e login com e-mail e senha.
- Login com Google, Discord e GitHub quando as credenciais de cada provedor estiverem configuradas.
- Interface de Mod Browser com busca, filtros por tipo, tópico e jogo, ordenação por recentes ou populares, e download.
- Envio autenticado de arquivos de até 150 MB nos formatos ZIP, 7Z, RAR, MCPACK, MCADDON, PAK, PCK, MOD e JAR.
- Cada envio pode informar o jogo e a versão compatíveis.
- Dados gravados localmente na pasta `data/`.

## Rodar localmente

Requer Node.js 20.6 ou mais recente.

```powershell
Copy-Item .env.example .env
npm install
node --env-file=.env server.js
```

Abra `http://localhost:3000`. O cadastro por e-mail e senha funciona sem configurar provedores externos. Para login social, preencha as variáveis correspondentes no `.env` e cadastre a URL local como origem ou callback no painel do provedor.

## Configurar login social

- **Google:** crie um OAuth Client ID para uma aplicação Web, adicione `http://localhost:3000` como origem autorizada e coloque o Client ID em `GOOGLE_CLIENT_ID`.
- **Discord:** crie uma aplicação OAuth2 e registre `http://localhost:3000/auth/discord/callback` como redirect URI. Preencha `DISCORD_CLIENT_ID` e `DISCORD_CLIENT_SECRET`.
- **GitHub:** crie um OAuth App e registre `http://localhost:3000/auth/github/callback` como callback URL. Preencha `GITHUB_CLIENT_ID` e `GITHUB_CLIENT_SECRET`.
- Em hospedagem, defina `SITE_URL` com a origem HTTPS do site e atualize os callbacks cadastrados nos provedores. As variáveis de segredo ficam no ambiente do host, nunca no repositório.

O ID token do Google é validado no servidor com a biblioteca oficial `google-auth-library`; Discord e GitHub usam o fluxo OAuth com `state` temporário vinculado a cookie.

## Armazenamento e lançamento público

Este MVP usa arquivos JSON e armazenamento local. Para que vários visitantes compartilhem arquivos, hospede-o em um único servidor com volume persistente montado na pasta `data/`. As sessões ficam na memória do processo, então reiniciar o servidor encerra as sessões atuais.

Antes de abrir o envio ao público, adicione moderação, verificação antivírus, limites por conta/IP, recuperação e verificação de e-mail, proteção contra abuso e armazenamento de objetos. O site avisa que os arquivos não são verificados automaticamente e pede confirmação de autorização antes do envio. Baixe arquivos somente de fontes em que confia.

