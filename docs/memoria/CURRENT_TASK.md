# Tarefa em curso

> **Este documento é o primeiro a ler e o primeiro a atualizar.**
> Atualizado em **23/12/2026**.
> A solicitação atual do usuário sempre manda. Nada aqui deve ser executado
> automaticamente só por estar escrito.

## Estado em 23/12/2026: reforma tributária no ar

IBS e CBS calculados por fora na OS a partir de 01/01/2027, com telas de
Identidade Fiscal e Débitos de IBS e CBS. Migração aplicada na VPS e site
publicado. Falta a Tecnoar e a contabilidade preencherem os dados fiscais
(CNPJ, regime da empresa e dos clientes, CST e cClassTrib) — o sistema mostra
em branco o que falta, não supõe. Ver [DECISIONS.md](DECISIONS.md).

Em paralelo, outra sessão cuida da refatoração de design (inclui a tela de
entrada, em `src/paginas/auth/`, ainda sem commit).

## Estado em 21/12/2026: versão nova no ar, com o banco na VPS

O visual novo, as Tarefas da equipe e o Atendimento estão publicados. Na mesma
data, com autorização do usuário, **a produção saiu do Supabase hospedado e foi
para `/opt/supabase` na VPS**. Endereço público do banco:
`https://checklist.tecnoarsistemas.com.br` (só `/auth/v1`, `/rest/v1`,
`/storage/v1`, `/functions/v1` e `/realtime/v1`; painel só por túnel SSH).

O que falta:

1. Usuário entrar com a conta real e conferir. Ninguém testou logado no ar.
2. Em Atendimento › Números: ligar o servidor da Evolution e conectar cada
   número. Só então desligar o CRM antigo: o mesmo número não atende nos dois.
3. Copiar 5 anexos do hospedado (4 imagens de teste de 70 bytes e 1 áudio de
   44 kB do chat do SOS): os registros vieram, os arquivos não.
4. Gerar o APK novo do SOS `[?]` se houver aparelho com o instalado: ele aponta
   para o banco antigo.
5. Conferir o e-mail de recuperação de senha (SendPulse). O cadastro no app não
   depende dele: a confirmação por e-mail está desligada, como era antes.
6. Destino da cópia de segurança **fora** da VPS. A diária local roda às 6h15 UTC.
7. Depois de alguns dias sem problema: desligar o hospedado e apagar
   `/opt/supabase/.senha-producao`.

Histórico do CRM antigo e demandas do Kanban antigo **não foram copiados**.

### Voltar atrás

Site anterior na VPS: imagem `checklist-tecnoar:antes-20261221`. `.env` anterior:
`.env.hospedado.local`. Banco e ajustes: `/opt/backups/supabase/antes-visual-novo-20261221/`.
O que for lançado na VPS depois da troca **não** existe no hospedado.

## Tarefa desta sessão (31/10/2026)

Instalar a infraestrutura de memória persistente do projeto: `CLAUDE.md`,
`docs/memoria/`, hooks em `.claude/hooks/` e comandos `/memoria-*`.
**Somente documentação e configuração** — nenhum código de produção alterado e
nenhuma migração executada. Entregue no commit **`ab41f16`** (32 arquivos), que
levou apenas `CLAUDE.md`, `docs/memoria/`, `.claude/` e a parte da memória no
`.gitignore`. **O resto da árvore suja ficou intacto**, inclusive a alteração do
`.gitignore` referente à ferramenta Omie, que continua esperando o commit dela.

Estado: **concluída**. Documentos escritos, hooks e comandos instalados e
testados, e um teste de recuperação feito em contexto novo — que achou sete
defeitos na memória, todos corrigidos. O relato está em
[MEMORY_HEALTH.md](MEMORY_HEALTH.md).

## Trabalho solto na árvore

Cerca de 80 caminhos sujos, detalhados em [CHANGELOG.md](CHANGELOG.md).
**A contagem exata vive no "Checkpoint automático" de
[SESSION_HANDOFF.md](SESSION_HANDOFF.md)**, escrito por hook — número escrito à
mão aqui envelhece na primeira edição. Os destaques:
8 migrações novas do SOS e do financeiro, o `PopupSistema` novo,
`ferramentas/omie-estoque/`, `scripts/banco/`, `scripts/testes-checklist/` e
`docs/produtos-sos/`. **Decidir o que entra em commit antes de qualquer
reorganização.** `tmp/` é descartável.
