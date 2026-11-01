---
description: Preparar o handoff completo para a próxima conversa (checkpoint semântico)
---

Grave um checkpoint para que a próxima conversa continue **sem** este histórico.
Use quando uma etapa terminou, antes de compactar, ou antes de encerrar.

1. Confira o estado real: `git status --short` e `git log --oneline -3`.
2. Reescreva a seção **"Último handoff"** de `docs/memoria/SESSION_HANDOFF.md`
   com, nesta ordem:

   - **Onde paramos** — o que foi feito nesta sessão, em fatos.
   - **Arquivos tocados** — os que importam, não a lista inteira.
   - **Decisões tomadas** e o porquê de cada uma (e copie para `DECISIONS.md`).
   - **O que foi testado** e o que **não** foi.
   - **O que ficou quebrado ou pela metade.**
   - **O que a próxima sessão deve fazer primeiro.**
   - **O que depende de uma decisão ou ação do usuário.**
   - **Verificações pendentes** — o que você afirmou sem conferir.
   - **Estado do Git** — ramo, último commit, quantos caminhos sujos.

3. Atualize `CURRENT_TASK.md` com a tarefa, o objetivo e o próximo passo.
4. Atualize `DEVELOPMENT_STATUS.md` e `KNOWN_ISSUES.md` se algo mudou de estado.

Regras:

- Não escreva o que você não verificou — marque `[?]`.
- Não transcreva a conversa. Resumo útil, não ata de reunião.
- **Não** inclua valor de `.env`, chave, token ou senha.
- Não toque na seção "Checkpoint automático": ela é do hook.
- Não commite nem dê push sem o usuário pedir.

Ao final, diga em duas linhas o que foi preservado e o que **não foi possível**
preservar.
