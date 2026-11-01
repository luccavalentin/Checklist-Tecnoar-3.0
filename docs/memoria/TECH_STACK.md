# Pilha técnica

Versões conforme `package.json` (v3.0.0) em 31/10/2026. Para a lista completa,
leia o `package.json`; aqui ficam só as que decidem escolhas.

## Núcleo

| Peça | Versão | Nota |
| --- | --- | --- |
| Vite | ^6.0.5 | **dois builds**: `vite.config.ts` (Checklist) e `vite.app.config.ts` (app SOS) |
| React | ^18.3.1 | não é 19; não usar APIs de 19 |
| TypeScript | ^5.7.2 | `tsc -b` no build |
| Tailwind CSS | ^4.0.0 | v4 via `@tailwindcss/vite`, **sem** `tailwind.config.js`; tokens em `src/styles/theme.css` |
| React Router | ^6.28.0 | rotas com carregamento sob demanda |
| TanStack Query | ^5.62.7 | cache e revalidação |
| Supabase JS | ^2.47.10 | Auth, Postgres com RLS, Storage, Edge Functions, Realtime |
| vite-plugin-pwa | ^0.21.1 | aplicativo instalável |
| Capacitor | ^8.5.2 | Android e iOS a partir do build do app SOS |
| react-hook-form + zod | ^7.54 / ^3.24 | formulários e validação |
| leaflet + react-leaflet | ^1.9.4 / ^4.2.1 | mapa do SOS |
| pdfmake | ^0.3.11 | impressão e documentos |
| lucide-react | ^0.468.0 | ícones (o menu usa esses componentes) |

Node em uso: **v26.7.0**. **Não há ESLint instalado** — e existem
`eslint-disable` espalhados para um linter que não existe
(ver [KNOWN_ISSUES.md](KNOWN_ISSUES.md)).

**PGlite não tem PostGIS** e não aceita duas transações ao mesmo tempo. Isso não
é detalhe de teste: é o motivo pelo qual o cálculo de distância do SOS é feito
à mão (ver [BUSINESS_RULES.md](BUSINESS_RULES.md), item 8). **Não há teste de
unidade nem de interface** — sem Vitest e sem CI, "testar" hoje é o teste de
banco mais abrir o preview e olhar.

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Checklist em `http://localhost:5173` |
| `npm run dev:app` | App SOS em `http://localhost:5174` |
| `npm run build` | `tsc -b` e os dois builds (`dist/` e `dist/app/`) |
| `npm run typecheck` | só verificação de tipos |
| `npm run test` | `test:checklist` e `test:sos` |
| `npm run test:sos` | banco do SOS em **PGlite** (`@electric-sql/pglite`), em memória, **sem tocar na produção**; roda também `scripts/testes-sos/impressao.mjs` |
| `npm run test:checklist` | testes do Checklist |
| `npm run test:pendentes` | migrações pendentes nos testes |
| `npm run nativo` | build do app e `cap sync` |
| `npm run omie:estoque` | ferramenta de conciliação de estoque Omie |

## Previews registrados (`.claude/launch.json`)

`tecnoar-dev` 5173 · `sos-app-dev` 5174 · `sos-app-producao` 4174 ·
`checklist-na-vps` 5175 · `sos-na-vps` 5176 · `omie-estoque-painel` 4190.

Para ver uma mudança rodando, usar o preview pelo nome em vez de subir servidor
à mão.

## Variáveis de ambiente

`.env`, copiado de `.env.example`, **fora do Git**:

| Variável | Para quê |
| --- | --- |
| `VITE_SUPABASE_URL` | URL do projeto Supabase |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | chave publicável; o acesso real é da RLS |

Existe também `.env.vps`, do modo `vps`, igualmente ignorado pelo Git.
**Nunca** copiar valores de `.env*` para documentação, log ou commit.
