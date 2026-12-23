# Índice da memória do projeto

Roteador da memória persistente. **Leia este arquivo primeiro e abra só o que a
tarefa pedir.** Cada linha diz quando o documento vale a leitura.

Projeto: **Sistema Operacional Tecnoar 3.0** (`tecnoar-os`) · raiz:
`C:\Users\lucca\Desktop\CLAUDE PROJETO LUCCA88\Checklist Tecnoar 3.0`

## Nível 1 — sempre (barato)

| Documento | Abrir quando |
| --- | --- |
| [CURRENT_TASK.md](CURRENT_TASK.md) | sempre: o que está em curso agora |
| [SESSION_HANDOFF.md](SESSION_HANDOFF.md) | sempre: estado deixado pela última sessão |
| [PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md) | primeira sessão, ou para lembrar o que o sistema é |

## Nível 2 — sob demanda (pela tarefa)

| Documento | Abrir quando |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | mexer em estrutura, rotas, build, dois aplicativos |
| [TECH_STACK.md](TECH_STACK.md) | dependências, versões, comandos de build e teste |
| [MODULES.md](MODULES.md) | achar a tela/módulo certo, ou criar um novo |
| [DATABASE.md](DATABASE.md) | tabela, view, RLS, migração, tipos do banco |
| [API_INTEGRATIONS.md](API_INTEGRATIONS.md) | Omie, IA, push, placa, Edge Functions |
| [BUSINESS_RULES.md](BUSINESS_RULES.md) | **antes de alterar comportamento**: regras que não se mexe |
| [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) | interface, marca, cor, movimento, 3D |
| [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md) | saber o que está no ar e o que não está |
| [KNOWN_ISSUES.md](KNOWN_ISSUES.md) | antes de dizer que algo é bug novo |
| [ROADMAP.md](ROADMAP.md) | decidir o que vem depois |

## Nível 3 — histórico (raro)

| Documento | Abrir quando |
| --- | --- |
| [DECISIONS.md](DECISIONS.md) | entender por que algo é assim antes de desfazer |
| [CHANGELOG.md](CHANGELOG.md) | reconstituir a ordem das mudanças |
| [MEMORY_HEALTH.md](MEMORY_HEALTH.md) | auditar a própria memória |

## Documentação de origem (fora da memória, não duplicar aqui)

| Arquivo | Conteúdo |
| --- | --- |
| `DOCUMENTACAO-TECNICA.md` | 931 linhas: arquitetura, dados, RLS, fluxos, infra, SOS. **Fonte da verdade técnica.** |
| `MANUAL-DO-USUARIO.md` | uso no dia a dia da oficina |
| `DESIGN.md` | sistema visual e diário das decisões de interface |
| `PRODUCT.md` | propósito e compromissos do produto SOS |
| `README.md` | como rodar, configurar e organizar |
| `docs/AUDITORIA-2026-09-13.md` | dívida técnica por prioridade |
| `docs/MIGRACAO-SUPABASE-VPS.md` | plano e diário da autohospedagem |
| `docs/CHAT-TECNOAR-ATIVACAO.md` | passo a passo para ativar o Chat Tecnoar (aplicar **só** `20261024`) |
| `docs/produtos-sos/` | capacidades do SOS cliente/plataforma |
| `docs/PUBLICACAO-LOJAS.md` | o que falta para o app SOS entrar na Play Store e na App Store |
| `docs/manual/` | capturas do manual do usuário (geradas por `scripts/manual/`) |
| `deploy/README.md` | infraestrutura da VPS — **nunca foi lido pela memória** |
| `supabase/functions/_dicionario-omie.md` | mapa de campos Tecnoar ↔ Omie |
| `scripts/testes-chat/` | testes do chat |
| `scripts/banco/` | `comparar-impressao.mjs` e `gerar-arquivo-unico.mjs` |

## Legenda de confiabilidade (usada em todos os documentos)

| Marca | Significado |
| --- | --- |
| `[ok]` | implementado **e** verificado |
| `[sem-teste]` | implementado, não testado |
| `[andamento]` | em desenvolvimento |
| `[plano]` | planejado, nada escrito |
| `[travado]` | bloqueado por dependência externa |
| `[?]` | **não verificado** — confira no código antes de usar |
| `[velho]` | provavelmente desatualizado |

Sem marca = `[?]`. Nada aqui vale mais que o código: em conflito, o código ganha
e o documento é corrigido.

## Duas memórias, papéis diferentes

| Onde | Guarda | Versionado |
| --- | --- | --- |
| **`docs/memoria/`** (esta pasta) | conhecimento **do projeto**: arquitetura, banco, regras, estado, decisões, pendências | sim, no Git |
| Memória automática do assistente (`~/.claude/projects/.../memory/`) | preferências **do usuário** e jeito de trabalhar | não, é local |

**Não duplicar entre as duas.** Conhecimento de projeto que mora só na memória
local se perde ao trocar de máquina; preferência de usuário no repositório
polui a documentação.

## Automação instalada

| Gatilho | Script | O que faz |
| --- | --- | --- |
| `SessionStart` | `.claude/hooks/sessao-inicio.mjs` | resumo curto (até 1.600 caracteres): ponteiros, estado do Git, próximo passo, onde a última sessão parou |
| `Stop` | `.claude/hooks/ponto-de-controle.mjs` | compara o Git com o início da sessão; se o código andou e a memória não, grava aviso para o próximo início. **Não responde ao modelo e não bloqueia** |
| `PreCompact` | `.claude/hooks/antes-de-compactar.mjs` | grava checkpoint de estado do Git em `SESSION_HANDOFF.md`. **Não copia a transcrição** |
| `SessionEnd` | `.claude/hooks/fim-de-sessao.mjs` | registra metadado mínimo em `.claude/memoria-sessoes.log` |
| a pedido | `.claude/hooks/validar-memoria.mjs` | auditor: referência quebrada, documento velho, marca ausente, cara de segredo |

Registro em `.claude/settings.json`. Estado local em
`.claude/.memoria-estado.json`.

### O que de `.claude/` é versionado

Desde 31/10/2026 a automação acompanha o repositório: `settings.json`,
`launch.json`, os 5 comandos e os 6 scripts de `hooks/`. **Fora do Git**, por
`.gitignore`, fica só o estado local: `settings.local.json`,
`.memoria-estado.json`, `memoria-sessoes.log` e `scheduled_tasks*`.

Por isso os comandos dos hooks usam **caminho relativo**
(`node .claude/hooks/...`): caminho absoluto quebraria em qualquer outra
máquina. Isso depende do diretório de trabalho ser a raiz do projeto, que é o
comportamento documentado. **Se o resumo de contexto não aparecer no início de
uma sessão nova**, a causa provável é essa — a solução é trocar os quatro
comandos em `.claude/settings.json` pelo caminho absoluto, por exemplo
`node "<raiz do projeto>/.claude/hooks/sessao-inicio.mjs"`. Os scripts em si
não dependem do diretório: cada um resolve a raiz pela própria localização.

**O que o hook não faz:** ele não entende a conversa. Preservar *o que foi
decidido e por quê* é trabalho do Claude, por `/memoria-salvar`. E encerramento
abrupto (queda de energia, processo morto) não dispara hook nenhum.

## Manutenção

`/memoria-retomar` · `/memoria-atualizar` · `/memoria-salvar` ·
`/memoria-auditar` · `/memoria-compactar` (ver `.claude/commands/`).

Última revisão do índice: **31/10/2026**.
