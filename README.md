# Mod Commons

Mod Browser comunitário para buscar mods e jogos por tipo, tópico, jogo compatível e popularidade.

## Site no GitHub Pages

O site está na pasta `docs/`. No repositório, abra **Settings → Pages**, escolha **Deploy from a branch**, selecione `main` e a pasta `/docs`, e salve. O endereço será:

`https://matteohalfonabrahao-beep.github.io/mod-commons/`

O Pages publica arquivos estáticos. Busca, filtros, ordenação e downloads do catálogo funcionam no navegador. Para publicar um item, adicione os dados em `docs/mods.json` e coloque o arquivo em `docs/downloads/` ou informe um link HTTPS público.

Exemplo de item em `docs/mods.json`:

```json
{
  "mods": [
    {
      "id": "mod-exemplo",
      "title": "Nome do mod",
      "kind": "mod",
      "category": "Aventura",
      "version": "1.0.0",
      "gameTitle": "Nome do jogo",
      "gameVersion": "1.2+",
      "description": "Descrição curta do mod.",
      "uploader": "criador",
      "downloadUrl": "./downloads/mod-exemplo.zip",
      "fileName": "mod-exemplo.zip",
      "fileSize": 12345,
      "downloads": 0,
      "createdAt": "2026-12-31"
    }
  ]
}
```

O botão **Enviar mod** abre um formulário de sugestão do GitHub. A equipe revisa o link e depois adiciona o item ao catálogo. Como o Pages não executa um servidor, o site não oferece cadastro próprio nem upload direto de arquivos; esses recursos precisam do servidor Node abaixo.

## Servidor com login e upload direto

O modo Node continua disponível para quem quiser autenticação e envio direto ao servidor. Requer Node.js 20.6 ou mais recente:

```powershell
Copy-Item .env.example .env
npm install
node --env-file=.env server.js
```

Abra `http://localhost:3000`. O login por e-mail e senha funciona sem configurar provedores externos. Google, Discord e GitHub precisam de credenciais OAuth no `.env`. Os arquivos e contas desse modo ficam na pasta `data/`.

## Antes de hospedar uploads públicos

O servidor Node é um MVP: os arquivos enviados não são verificados automaticamente, as sessões ficam na memória e não há moderação nem limites de envio por conta/IP. Hospede-o com armazenamento persistente e adicione controles de segurança antes de aceitar uploads de visitantes.

