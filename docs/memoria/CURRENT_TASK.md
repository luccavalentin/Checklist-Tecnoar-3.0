# Tarefa em curso

> **Este documento é o primeiro a ler e o primeiro a atualizar.**
> Atualizado em **21/12/2026**.
> A solicitação atual do usuário sempre manda. Nada aqui deve ser executado
> automaticamente só por estar escrito.

## Sessão de 21/12/2026: visual novo, Tarefas da equipe e Atendimento

Pedido: refazer o visual, trazer o Kanban e o CRM de WhatsApp para **dentro**
deste sistema, e testar de ponta a ponta. Código pronto e testado no ambiente
local (`scripts/banco-local/LEIA-ME.md`). Commit local no ramo `visual-tarefas-atendimento`,
**sem push e sem nada em produção.**

Para entrar no ar, nesta ordem e só com pedido do usuário:

1. Aplicar `20261221_tarefas_da_equipe.sql` e `20261222_atendimento_whatsapp.sql`.
2. Publicar as funções `atendimento-canal`, `atendimento-ia` e
   `atendimento-mensagens`, e `atendimento-webhook` **sem** verificação de JWT.
3. Publicar os dois aplicativos.
4. Em Atendimento › Números: ligar o servidor da Evolution e conectar cada número.
   Só então desligar o CRM antigo: o mesmo número não atende nos dois.
5. Liberar o módulo Atendimento aos cargos que forem usar (Recepção, Gestão e
   Administrador já nascem com ele).

O histórico do CRM antigo e as demandas do Kanban antigo **não foram copiados**:
depende de acesso aos bancos deles.

## Frente aberta do projeto

**Autohospedar o Supabase na VPS** (`docs/MIGRACAO-SUPABASE-VPS.md`).
A pilha está de pé, o banco foi copiado e conferido, e os dois aplicativos já
rodaram contra a VPS por túnel SSH com dados reais. **A virada não aconteceu**:
o Supabase hospedado `zdhebeqlhynffxfmedvj` continua sendo a produção.

### Próximo passo concreto

Nesta ordem, conforme [ROADMAP.md](ROADMAP.md):

1. **Dar push** do ramo `visual-tarefas-atendimento` — o trabalho existe só neste
   computador.
2. **Aplicar `20261009_conversa_completa.sql` e `20261024_chat_equipe_tecnoar.sql`**
   em produção, antes de clonar o banco (senão a cópia nasce com os mesmos dois
   defeitos).
3. Agendar o `backup.sh` no cron da VPS e escolher o destino da cópia **fora**
   da VPS.

### O que depende de você (não de código)

| Pendência | Onde |
| --- | --- |
| DNS `api.tecnoarsistemas.com.br` → `179.199.140.86` | painel da **Hostinger** (o DNS está lá, não no Cloudflare) |
| Destino e frequência do backup externo | decisão |
| Confirmar o subdomínio da API | decisão |
| SendPulse sair da moderação, com SPF e DKIM | prazo fora do nosso controle |
| Confirmação de e-mail e proteção contra senha vazada | painel do **Supabase Auth** |
| JWT secret: reaproveitar o atual | decisão (recomendação registrada: reaproveitar) |

### Retomar os testes contra a VPS

Abrir o túnel e usar os previews `checklist-na-vps` (5175) e `sos-na-vps` (5176),
que já apontam para lá por `.env.vps`:

```bash
ssh -i ~/.ssh/tecnoar_vps -N -L 8000:172.16.1.5:8000 root@179.199.140.86
```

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
