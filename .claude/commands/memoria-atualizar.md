---
description: Revisar as mudanças recentes e atualizar só os documentos de memória afetados
---

Atualize a memória do projeto a partir do que **de fato** mudou. Atualização
incremental: toque apenas no que mudou.

1. Levante as mudanças: `git status --short`, `git diff --stat` e
   `git log --oneline -10`. Considere também o que foi feito nesta conversa.
2. Decida quais documentos de `docs/memoria/` são afetados:

   | Mudou | Atualizar |
   | --- | --- |
   | funcionalidade entrou no ar, saiu ou quebrou | `DEVELOPMENT_STATUS.md` |
   | decisão técnica foi tomada | `DECISIONS.md`, com o **porquê** |
   | problema ou armadilha descoberto | `KNOWN_ISSUES.md` |
   | migração, tabela, view, RLS | `DATABASE.md` |
   | Edge Function, Omie, IA, push | `API_INTEGRATIONS.md` |
   | regra de operação | `BUSINESS_RULES.md` |
   | tela, módulo, rota | `MODULES.md` |
   | marca, cor, movimento, 3D | `DESIGN_SYSTEM.md` (e `DESIGN.md`, se for diário) |
   | estrutura, build, pilha | `ARCHITECTURE.md`, `TECH_STACK.md` |
   | prioridade mudou | `ROADMAP.md` |
   | commit novo ou marco | `CHANGELOG.md` |

3. Sempre atualize `CURRENT_TASK.md` ao final.

Regras:

- **Não registre hipótese como fato.** Use as marcas de `INDEX.md`
  (`[ok]`, `[sem-teste]`, `[andamento]`, `[plano]`, `[travado]`, `[?]`, `[velho]`).
- **Não copie** conteúdo que já existe em `DOCUMENTACAO-TECNICA.md`, `DESIGN.md`
  ou `MANUAL-DO-USUARIO.md` — referencie.
- **Nunca** escreva valor de `.env`, chave, token ou senha.
- Não reescreva documento que não mudou. Não crie arquivo novo de memória.
- Não commite.

Termine listando, em uma linha por documento, o que você mudou e por quê.
