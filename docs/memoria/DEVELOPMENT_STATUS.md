# Estado do desenvolvimento

Atualizado em **21/12/2026**. Legenda em [INDEX.md](INDEX.md).

## Checklist Tecnoar

- **Reforma tributária (IBS e CBS)** — no ar em 23/12/2026. Falta a Tecnoar
  preencher CNPJ e regime em Sistema › Identidade Fiscal (sem regime, nenhuma OS
  de 2027 apura), as classificações com redução que ela usar, o regime de cada
  cliente e o CST e cClassTrib das peças e serviços. Emissão de NF-e e NFS-e e
  crédito de notas de entrada **não** existem no sistema. A CBS de 2028, quando
  o Senado fixar, se cadastra na própria tela (Nova vigência / Alterar).

| Área | Estado |
| --- | --- |
| Operação (recepção, OS, checklists entrada/saída, saída do pátio) | `[ok]` no ar |
| Painel do Pátio e Modo TV | `[ok]` |
| Peças em Teste, Garantias e Retornos | `[ok]` |
| Cadastros (clientes, fornecedores, vendedores, veículos, produtos, serviços, status, tags) | `[ok]` |
| Usuários, Perfis e Permissões, Dados da Empresa | `[ok]` |
| Relacionamento (CRM, Follow-up) | `[ok]` |
| Estoque (Comercial) | `[ok]` |
| Gestão (Indicadores, Performance, Checklist 5S) | `[ok]` |
| Financeiro | `[sem-teste]` migração `20260902_financeiro.sql` **alterada e não commitada**; `20261003_financeiro_recurso_de_permissao.sql` não commitada |
| Inteligência (Tecnoar IA, Base Técnica, E-books) | `[ok]` |
| Integrações (Omie) | `[ok]` mão dupla funcionando |
| Tarefas da equipe (Kanban) | `[sem-teste]` pronto e testado no ambiente local; `20261221` **não aplicada** em produção |
| Atendimento pelo WhatsApp com IA | `[sem-teste]` pronto e testado com WhatsApp e IA de mentira; `20261222` e as 4 funções **não publicadas** |
| Visual novo do Checklist | `[sem-teste]` aplicado, não publicado |
| Totais com volume alto | `[travado]` somas da Visão Geral, tags, exportação de clientes e Garantias (teto de 200) **erram sem aviso acima de 1.000 linhas** |
| Pop-ups do sistema (`PopupSistema.tsx`) | `[sem-teste]` novo, 26/10/2026, não commitado |

## SOS Tecnoar

| Área | Estado |
| --- | --- |
| Ciclo do chamado (abrir, aceitar, avançar, avaliar) | `[ok]` |
| Despacho em ondas (`20260930` + `20261001`) | `[ok]` em produção |
| Cobertura de 80 km, bases/filiais, política versionada (`20261002`) | `[?]` migração escrita, **não commitada**, aplicação em produção não confirmada |
| Tela "Cobertura e despacho" na central | `[sem-teste]` commit `add40ed` |
| Prestadores e parceiros (`20260928`) | `[ok]` |
| Atendimento premium e IA do SOS | `[ok]` |
| OS em campo, estoque no app | `[ok]` |
| Chamado aberto pelo mecânico | `[ok]` |
| Chat do chamado — apagar mensagem e segundo tique | `[travado]` `20261009_conversa_completa.sql` **nunca aplicada**: `sos_apagar_mensagem` e `sos_marcar_mensagens_entregues` não existem no banco |
| Chat com a Tecnoar (equipe) | `[travado]` `20261024_chat_equipe_tecnoar.sql` **nunca aplicada**: a tela mostra "canal ainda não ativado" |
| Reserva atômica (`20261006`), orçamento versionado (`20261007`), notificações sem emoji (`20261008`) | `[?]` migrações no repositório, **não commitadas**, aplicação não confirmada |
| Redesign 3D (cliente e mecânico) | `[sem-teste]` implementado e revisado por capturas; ver `DESIGN.md` |

Das **117 funções** que os dois aplicativos chamam, **111 existem e estão
liberadas** em produção (backteste de 25/10/2026). As 6 que faltam são de
`20261009` e `20261024`.

## Infraestrutura

| Item | Estado |
| --- | --- |
| Dois builds servidos pela VPS (Docker + Traefik) | `[ok]` |
| Supabase hospedado `zdhebeqlhynffxfmedvj` | `[ok]` **é a produção** |
| Pilha Supabase autohospedada em `/opt/supabase` | `[ok]` 11 serviços `healthy`, nenhuma porta publicada |
| Cópia do banco na VPS | `[ok]` 96 tabelas com a mesma contagem de linhas, 198 funções, 343 índices, 292 políticas, 60 gatilhos, 58 enums, 4 contas |
| `pg_cron` na VPS | `[ok]` 1.6.4, 6 tarefas, `sos_girar_ondas` a 15 s e `sos_vigiar` a 30 s |
| 11 Edge Functions na VPS | `[ok]` o runtime as serve |
| Prova de ponta a ponta contra a VPS | `[ok]` os dois apps rodaram por túnel SSH, com dados reais, sem erro de console |
| Backup na VPS (`/opt/supabase/backup.sh`) | `[ok]` testado, 2,2 MB comprimidos — **agendamento no cron pendente** |
| Cópia do backup fora da VPS | `[travado]` destino não escolhido |
| DNS `api.tecnoarsistemas.com.br` | `[travado]` painel da Hostinger |
| Roteamento no Traefik (`docker-compose.borda.yml`) | `[travado]` depende do DNS; `traefik.enable` ainda `false` |
| SMTP SendPulse | `[travado]` conta em moderação desde 26/10/2026 |
| Arquivos do Storage | `[plano]` de propósito só na virada |
| Virada e APK | `[plano]` depende de tudo acima |

## Qualidade

| Item | Estado |
| --- | --- |
| Testes de banco (`test:sos`, `test:checklist`) | `[ok]` PGlite local, sem tocar produção |
| CI | `[plano]` não existe |
| ESLint | `[plano]` não instalado (há ~25 `eslint-disable` órfãos) |
| Vitest | `[plano]` |
| Monitoramento (Sentry, `/healthz`, alerta do vigia) | `[plano]` |
| Ambiente de teste separado no Supabase | `[plano]` hoje teste real roda em produção dentro de transação desfeita |
| Tipos do banco (`src/tipos/supabase.ts`) | `[velho]` não conhece nenhuma tabela `sos_` |

## Git

Branch `main`. Os **dois últimos commits são a própria memória do projeto** e
**nenhum dos dois foi enviado ao remoto**. O hash do último não está escrito
aqui de propósito — envelheceria no commit seguinte; ele aparece no resumo do
início de sessão e em `git log -1`. Restam **18 arquivos modificados** e cerca de
60 novos (contagem exata no checkpoint de
[SESSION_HANDOFF.md](SESSION_HANDOFF.md)) — incluindo 8 migrações do SOS e do
financeiro, `ferramentas/`,
`scripts/banco/`, `scripts/testes-checklist/`, `docs/produtos-sos/`,
`design/telas/` e `design/conceitos-3d/`. Ver [CURRENT_TASK.md](CURRENT_TASK.md).
