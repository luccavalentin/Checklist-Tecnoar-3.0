# Transferência entre sessões

> O que a próxima conversa precisa saber para continuar sem o histórico antigo.
> **Escrito pelo Claude** ao final de uma etapa (`/memoria-salvar`); a seção
> "Checkpoint automático" é reescrita por hook e não deve ser editada à mão.

## Último handoff — 23/12/2026

### Onde paramos

**Reforma tributária de 2027: pronta, testada, commitada e no ar.** Migração
`20261224_reforma_tributaria_2027.sql` aplicada na VPS (backup em
`/opt/backups/supabase/antes-reforma-20261223/`), telas fiscais e campos nos
cadastros publicados. Os tipos fiscais são escritos à mão em `src/tipos/fiscal.ts`.

**Incidente:** às 00:49 de 23/12, outra sessão apagou quatro arquivos fiscais da
pasta e voltou `App.tsx`, `navegacao.ts` e `Pagamento.tsx` ao commit. Restaurei
tudo nesta sessão antes do commit.

**Design:** saiu desta sessão. Outra sessão ("Checklist Tecnoar 3.0 —
refatoração de design") cuida do visual, começando pela entrada. Os arquivos de
`src/paginas/auth/` com a terceira versão do login e os protótipos são dela e
**não** entraram no commit nem na publicação: o site foi publicado a partir do
commit, não da pasta.

**Segunda parte (mesmo dia):** editor de alíquotas, recálculo das OS em aberto
quando a alíquota muda, painel do que falta preencher e IBS e CBS no documento e
no PDF da OS. Migração `20261225_fiscal_recalculo_e_pendencias.sql`.

**Terceira parte (mesmo dia):** o cálculo passou a respeitar o regime da Tecnoar
e a classificação de cada item. Migração
`20261227_fiscal_regime_e_classificacao.sql`, aplicada na VPS. O cliente ainda
não tem os dados fiscais: nada foi preenchido por ele, e nada é enviado para fora.

### O que foi efetivamente testado

- `teste-fiscal.mjs`, 32 etapas: cálculo, nulo em vez de zero, desconto, item
  recusado, virada do ano em Brasília, 200 itens numa OS, e as tentativas de
  burlar (gravar CBS pela API, inserir item com IBS inventado, chamar a apuração,
  ler débitos sem permissão, alíquota fora de faixa, injeção pelo texto).
- `percorrer_fiscal.py`, 9 etapas no navegador contra o banco local: identidade
  fiscal grava e volta, CNPJ errado não grava, recepção não vê o menu e cai em
  "Acesso restrito", cadastros recusam CST e cClassTrib errados, sem rolagem
  lateral em 390 e 1366 px, claro e escuro.
- API de produção sem login: leitura fiscal volta vazia, escrita e funções dão
  `permission denied`.
- `npm test` inteiro, `npm run typecheck` e `conferir-cores`.

### O que NÃO foi testado

- Conta real logada no ar (não uso senha de ninguém).
- OS de verdade em 2027: a produção não tem nenhuma OS lançada ainda.
- Emissão de nota: o sistema não emite NF-e nem NFS-e.

### Armadilhas que já custaram tempo

- Os gatilhos fiscais escutam **só as colunas de origem**. `calcular_tributos_os`
  escreve nas mesmas tabelas que o disparam; escutar `update` inteiro causa
  recursão infinita (`ERRORDATA_STACK_SIZE exceeded`).
- No percurso, `get_by_label("Descrição", exact=True)` não acha campo
  obrigatório: o asterisco entra no rótulo. Use expressão regular.
- A guarda de rota mostra "Acesso restrito" antes da própria tela; o aviso de
  permissão da página fiscal só aparece se a rota deixar passar.
- `deploy/publicar.sh` empacota a **pasta**, não o commit. Com outra sessão
  editando, publique de uma cópia do commit (`git archive HEAD`) mais o `.env`.

### Pendências a decidir com o Lucca

- Quem na Tecnoar preenche a Identidade Fiscal e o regime dos clientes.
- `tmp/` e `.codex-remote-attachments/` seguem soltos e não rastreados.

## Handoff anterior — 21/12/2026

### Onde paramos

Visual novo do Checklist, módulo **Tarefas da equipe** (o Kanban) e módulo
**Atendimento** (WhatsApp com vários números e IA) prontos e testados no ambiente
local e enviados à `main`, junto com o trabalho anterior que estava solto na
árvore. **Tudo no ar em 21/12/2026, com
o banco de produção na VPS.** O caminho para entrar no ar está em
[CURRENT_TASK.md](CURRENT_TASK.md).

### O que foi efetivamente testado

- Banco: Checklist 47, Tarefas 16, Atendimento 30, funções do atendimento 27 e
  SOS 219 etapas, sem falha.
- Navegador, contra o sistema compilado e um banco local: Atendimento 21, Tarefas
  20, mapa da central 6 e mapa do app 2 etapas, sem falha.
- 60 rotas fotografadas em 390 px e 1366 px, claro e escuro: sem erro de página e
  sem rolagem lateral.
- `tsc`, `conferir-cores` e a compilação dos dois aplicativos passam.

### O que não foi testado

- WhatsApp de verdade e IA de verdade: os testes usam servidores de mentira
  (`scripts/banco-local/falsos.mjs`). Nenhum número real foi conectado.
- As duas migrações novas sobre os dados reais de produção.

Armadilha: lista carregada sem linhas é `vazio`, não `ok` (`useListagem`). Três
cadastros e o CRM comparavam com `ok` e não mostravam aviso nenhum.

## Handoff anterior — 31/10/2026

### Onde paramos

Infraestrutura de memória persistente instalada do zero: `CLAUDE.md` na raiz,
17 documentos em `docs/memoria/`, quatro hooks em `.claude/hooks/`, cinco
comandos `/memoria-*` em `.claude/commands/` e `.claude/settings.json` com os
hooks registrados.

Nada de produção foi tocado: **nenhum arquivo de `src/`, `app/` ou `supabase/`
foi alterado, nenhuma migração executada, nenhum segredo copiado.** Fora de
`CLAUDE.md`, `docs/memoria/` e `.claude/`, só duas coisas mudaram: cinco linhas
no `.gitignore`, para o estado local da memória não ser versionado, e a retirada
da linha `.claude/` do `.git/info/exclude`.

Entregue no commit **`ab41f16`** — 32 arquivos, 2.175 linhas, **não enviado ao
remoto**. O commit levou só a memória: **os 78 caminhos sujos do trabalho
anterior continuam na árvore**, inclusive a alteração do `.gitignore` referente
à ferramenta Omie, que foi deliberadamente deixada de fora para ir no commit
dela.

### O que foi efetivamente testado

- Os quatro hooks rodaram à mão com entrada simulada: saída 0, sem exceção.
- `SessionStart` devolveu o JSON com o contexto recortado dentro do limite.
- `PreCompact` gravou o checkpoint entre os marcadores do próprio arquivo.
- `SessionEnd` criou `.claude/memoria-sessoes.log`.
- `validar-memoria.mjs`: 17/17 documentos, 0 erro, 0 aviso.
- **Os quatro hooks dispararam de verdade** em 31/10 e 01/11/2026, já com o
  caminho relativo que está no `settings.json`. A prova está em arquivo, não na
  lembrança de uma conversa: `SessionStart` injetou o resumo e gravou
  `inicioSessao` em `.claude/.memoria-estado.json`; `PreCompact` reescreveu o
  bloco de checkpoint no fim deste documento; `Stop` gravou `pendente: null`
  (nenhum outro hook escreve esse valor); `SessionEnd` deixou três linhas em
  `.claude/memoria-sessoes.log`, uma delas com `fim=clear`.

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

**Risco que ficou:** os comandos dos hooks usam caminho relativo, porque
absoluto quebraria em outra máquina — então dependem de o diretório de trabalho
ser a raiz. **Nesta máquina funciona**, confirmado no início de sessão de
01/11/2026; se algum dia o resumo não aparecer, [INDEX.md](INDEX.md) diz
exatamente qual linha trocar. Também é possível que a ferramenta recoloque a linha `.claude/` no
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

Gravado em **23/12/2026 01:50** antes de compactação automática. Só estado do Git; sem transcrição.

- Ramo: `main`
- Último commit: `2813492 feat: tela de acesso nova, com palco por tema e planta do freio a ar`
- Caminhos sujos: **62** (42 novos, 20 modificados)

### Arquivos modificados (rastreados)
- `docs/memoria/CHANGELOG.md`
- `docs/memoria/DATABASE.md`
- `docs/memoria/DESIGN_SYSTEM.md`
- `docs/memoria/DEVELOPMENT_STATUS.md`
- `docs/memoria/SESSION_HANDOFF.md`
- `package.json`
- `scripts/banco-local/percorrer_fiscal.py`
- `scripts/testes-checklist/teste-atendimento-funcoes.mjs`
- `scripts/testes-checklist/teste-atendimento.mjs`
- `scripts/testes-checklist/teste-fiscal.mjs`
- `src/documentos/pdfOS.ts`
- `src/fiscal/campos.ts`
- `src/fiscal/dados.ts`
- `src/paginas/auth/acesso.css`
- `src/paginas/auth/usePalcoVivo.ts`
- `src/paginas/operacao/os/DocumentoOS.tsx`
- `src/paginas/sistema/IdentidadeFiscal.tsx`
- `src/tipos/supabase.ts`
- `supabase/functions/_compartilhado/atendimento/motor.ts`
- `supabase/functions/atendimento-ia/index.ts`

> Este bloco é reescrito por hook. O que foi decidido e por quê fica em
> `DECISIONS.md` e `CURRENT_TASK.md`, escritos pelo Claude — o hook não
> consegue deduzir isso sozinho.
<!-- CHECKPOINT:FIM -->
