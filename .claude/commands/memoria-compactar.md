---
description: Compactar a documentação de memória — tirar redundância sem perder informação
---

Reduza o custo de leitura da memória **sem** perder informação essencial.

1. Leia os documentos de `docs/memoria/` e localize:

   - **Repetição entre documentos** — o mesmo fato em dois arquivos. Mantenha no
     documento dono do assunto e substitua o outro por uma referência.
   - **Cópia da documentação de origem** — trecho que já existe em
     `DOCUMENTACAO-TECNICA.md`, `DESIGN.md`, `MANUAL-DO-USUARIO.md` ou
     `docs/`. Troque pela referência com a seção.
   - **Reconstruível por busca** — lista de arquivos, nome de função, assinatura
     de componente. Isso o código responde melhor; tire.
   - **Histórico morto** — bug já resolvido e decisão já revertida vão para o
     nível 3 (`DECISIONS.md`, `CHANGELOG.md`) em uma linha, não no documento de
     estado.

2. O que **nunca** se corta:

   - Regra de negócio e o **porquê** de uma decisão.
   - Armadilha que já custou tempo.
   - Pendência, bloqueio e o que depende do usuário.
   - Marca de confiabilidade.
   - Qualquer coisa que uma busca no código **não** responde.

3. Mantenha a estrutura: **não apague documento, não renomeie, não crie novo.**
   Documento que ficou vazio recebe uma linha dizendo que não há nada a
   registrar ainda.

Ao final, diga quantas linhas cada documento tinha e quantas tem agora, e
confirme que nenhuma regra, decisão ou pendência foi perdida.
