---
description: Auditar a memória — documento velho, informação conflitante, referência quebrada
allowed-tools: Bash(node .claude/hooks/validar-memoria.mjs), Bash(git status:*), Bash(git log:*)
---

Audite a própria memória do projeto.

1. Rode o verificador mecânico:

   ```bash
   node .claude/hooks/validar-memoria.mjs
   ```

   Ele checa documento ausente, link quebrado, arquivo citado que não existe,
   marca de confiabilidade ausente, trecho `[?]`/`[velho]`, documento mais
   antigo que o último commit e qualquer coisa com cara de segredo.

2. Depois faça o que o script não consegue:

   - **Conflito** — duas afirmações incompatíveis entre documentos. Confira no
     código ou no banco e diga qual está certa.
   - **Desatualização de conteúdo** — afirmação que o código já contradiz.
     Verifique por amostragem os pontos mais arriscados: `src/layout/navegacao.ts`,
     `package.json`, `supabase/migrations/` e `src/styles/theme.css`.
   - **Excesso** — informação que uma busca simples no código reconstruiria.
   - **Promessa vazia** — afirmação `[ok]` sem evidência.

3. Registre o resultado em `docs/memoria/MEMORY_HEALTH.md`, com a data, o que
   foi verificado, os conflitos que **ficaram** abertos e as lacunas assumidas.

Corrija apenas o que você conseguir **confirmar** no código. O que não deu para
confirmar fica marcado `[?]` e listado como pendência. Não apague informação só
porque parece velha: marque.
