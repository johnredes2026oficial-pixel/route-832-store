# ROUTE 832 STORE

Aplicação de gestão de estoque, compras, vendas, fornecedores, precificação e relatórios.

## Tecnologias

- React 19 + TypeScript
- Vite + TanStack Start/Router
- Tailwind CSS
- Better Auth
- PGlite para banco local/embarcado; PostgreSQL quando `DATABASE_URL` estiver configurada

## Requisitos

- Node.js compatível com o projeto
- npm

## Executar localmente

1. Clone o repositório.
2. Instale as dependências:

   ```bash
   npm install
   ```

3. Copie `.env.example` para `.env` e preencha apenas as variáveis necessárias.
4. Inicie o ambiente de desenvolvimento:

   ```bash
   npm run dev
   ```

O servidor de desenvolvimento usa a porta `8080`.

## Verificações

```bash
npm run typecheck
npm run lint
npm test
```

## Build

```bash
npm run build
npm run preview
```

## Configuração de autenticação

As credenciais OAuth não são incluídas neste repositório. Para habilitar autenticação federada em um ambiente próprio, configure no provedor de hospedagem as variáveis de ambiente **do lado do servidor**:

- `GROK_AUTH_ISSUER`
- `GROK_AUTH_CLIENT_ID`
- `GROK_AUTH_CLIENT_SECRET`
- `BETTER_AUTH_URL`
- `BETTER_AUTH_SECRET`
- `DATABASE_URL` (se usar PostgreSQL externo)

Nunca coloque segredos em variáveis `VITE_*`, no código-fonte, em commits ou em capturas de tela. O `.env` está excluído pelo `.gitignore`.

## Segurança

Este repositório foi preparado sem os arquivos temporários do ambiente Grok e sem o artefato de build da Vercel. O segredo OAuth compartilhado que veio no pacote original foi removido da cópia preparada. Antes de habilitar OAuth em produção, configure credenciais próprias e rotacione qualquer credencial que possa ter sido exposta anteriormente.
