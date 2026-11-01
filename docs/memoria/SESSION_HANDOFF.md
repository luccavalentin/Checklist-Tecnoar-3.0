# Transferência entre sessões

> O que a próxima conversa precisa saber para continuar sem o histórico antigo.
> **Escrito pelo Claude** ao final de uma etapa (`/memoria-salvar`); a seção
> "Checkpoint automático" é reescrita por hook e não deve ser editada à mão.

## Último handoff — 31/10/2026

### Onde paramos

Infraestrutura de memória persistente instalada do zero: `CLAUDE.md` na raiz,
17 documentos em `docs/memoria/`, quatro hooks em `.claude/hooks/`, cinco
comandos `/memoria-*` em `.claude/commands/` e `.claude/settings.json` com os
hooks registrados.

Nada de produção foi tocado: **nenhum arquivo de `src/`, `app/` ou
`supabase/` foi alterado, nenhuma migração executada, nenhum commit feito,
nenhum segredo copiado.** A única alteração fora de `.claude/` e
`docs/memoria/` foi acrescentar duas linhas ao `.gitignore`, para o estado
local da memória não ser versionado.

### O que foi efetivamente testado

- Os quatro hooks rodaram à mão com entrada simulada: saída 0, sem exceção.
- `SessionStart` devolveu o JSON com o contexto recortado dentro do limite.
- `PreCompact` gravou o checkpoint entre os marcadores do próprio arquivo.
- `SessionEnd` criou `.claude/memoria-sessoes.log`.
- `validar-memoria.mjs`: 17/17 documentos, 0 erro, 0 aviso.
- **Não testado**: o disparo real dos hooks pelo assistente. Isso só acontece
  numa sessão nova — `.claude/settings.json` é lido na inicialização. Se o
  resumo de contexto não aparecer no próximo início de sessão, o problema está
  no registro, não nos scripts.

### O que a próxima sessão deve fazer primeiro

1. Ler `CLAUDE.md`, depois [INDEX.md](INDEX.md), depois este arquivo e
   [CURRENT_TASK.md](CURRENT_TASK.md).
2. Perguntar ao usuário o que ele quer nesta sessão. **Não** retomar a migração
   para a VPS por conta própria só porque está registrada.
3. Se a tarefa for a migração, o próximo passo concreto está em
   [CURRENT_TASK.md](CURRENT_TASK.md): commitar e dar push, depois aplicar as
   duas migrações pendentes em produção.

### A automação passou a ser versionada

A pedido do usuário, a linha `.claude/` foi retirada de `.git/info/exclude`
(cópia do original em `.git/info/exclude.antes-da-memoria`), para hooks e
comandos acompanharem o repositório em vez de viverem só nesta máquina. O bloco
de exclusões gerenciado pela ferramenta, acima dela, **não foi tocado**.

Entram no Git 13 arquivos: `settings.json`, `launch.json`, 5 comandos e 6
scripts. Ficam fora, agora por `.gitignore` (que é versionado, então vale em
qualquer máquina): `settings.local.json`, `.memoria-estado.json`,
`memoria-sessoes.log` e `scheduled_tasks*`.

**Risco que ficou:** os comandos dos hooks voltaram a usar caminho relativo,
porque absoluto quebraria em outra máquina. Isso depende de o diretório de
trabalho ser a raiz. **Confirmar no próximo início de sessão** que o resumo de
contexto aparece; se não aparecer, [INDEX.md](INDEX.md) diz exatamente qual
linha trocar. Também é possível que a ferramenta recoloque a linha `.claude/` no
exclude numa atualização futura — se os arquivos sumirem do `git status`, é isso.

### O nome da pasta

A pasta é **`docs/memoria/`**, nome escolhido pelo usuário em 31/10/2026 para
respeitar a regra permanente de que **nenhum arquivo do projeto cita
ferramenta de assistência**. **Se ela for renomeada outra vez, acertar
`CLAUDE.md`, os cinco comandos e os cinco scripts de `.claude/hooks/`** — são
os únicos lugares que carregam o caminho.

### Verificações que ficaram pendentes

- Se as migrações `20261002` a `20261008` já estão aplicadas em produção
  (marcadas `[?]` em [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md)).
- Qual paleta vale: a do `README.md` ou a do `DESIGN.md`
  (ver [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md)).
- Se `supabase/aplicar-no-banco/cobertura-80km-e-correcoes.sql` já foi colado no
  painel.
- O domínio do Checklist (está em `deploy/`, não foi lido).
- Recontagem de tabelas e views para a seção 4 da documentação técnica (71+7 no
  documento, 96 tabelas na cópia da VPS).

<!-- CHECKPOINT:INICIO -->
## Checkpoint automático

Gravado em **31/10/2026 21:53** antes de compactação manual. Só estado do Git; sem transcrição.

- Ramo: `main`
- Último commit: `97259c6 fix(testes): esqueleto do banco ganha realtime e mime types do bucket`
- Caminhos sujos: **81** (63 novos, 18 modificados)

### Arquivos modificados (rastreados)
- `.gitignore`
- `DESIGN.md`
- `app/src/cliente/dados.ts`
- `app/src/main.tsx`
- `app/src/mecanico/dados.ts`
- `package.json`
- `scripts/testes-sos/LEIA-ME.md`
- `scripts/testes-sos/fluxos-sos.mjs`
- `scripts/testes-sos/teste-sos.mjs`
- `src/componentes/ui/Sobreposicoes.tsx`
- `src/layout/AlertaSOS.tsx`
- `src/layout/BuscaGlobal.tsx`
- `src/layout/ConviteInstalacao.tsx`
- `src/main.tsx`
- `src/notificacoes/NotificacoesDoAparelho.tsx`
- `src/paginas/operacao/os/CabecalhoOS.tsx`
- `src/paginas/sos/ConfiguracoesSOS.tsx`
- `supabase/migrations/20260902_financeiro.sql`

> Este bloco é reescrito por hook. O que foi decidido e por quê fica em
> `DECISIONS.md` e `CURRENT_TASK.md`, escritos pelo Claude — o hook não
> consegue deduzir isso sozinho.
<!-- CHECKPOINT:FIM -->
