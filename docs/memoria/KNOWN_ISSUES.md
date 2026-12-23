# Problemas conhecidos

**Consulte antes de tratar algo como bug novo.** Origem: `docs/AUDITORIA-2026-09-13.md`
(dívida por prioridade) e `docs/MIGRACAO-SUPABASE-VPS.md` seção 8.

## Quebrado de verdade hoje

| # | Problema | Causa | Efeito |
| --- | --- | --- | --- |
| 1 | Apagar mensagem e segundo tique no chat do chamado falham | `20261009_conversa_completa.sql` nunca aplicada | `sos_apagar_mensagem` e `sos_marcar_mensagens_entregues` não existem no banco |
| 2 | Chat com a Tecnoar mostra "canal ainda não ativado" | `20261024_chat_equipe_tecnoar.sql` nunca aplicada | tela inutilizável |
| 3 | Totais errados com volume | somas e listas feitas no cliente | Visão Geral, uso de tags, exportação de clientes e Garantias (teto de 200) **erram sem aviso acima de 1.000 linhas** |

Os itens 1 e 2 devem ser resolvidos **antes de clonar o banco** para a VPS, para
a cópia nascer correta.

## Risco de perder trabalho ou dados

| # | Problema | Nota |
| --- | --- | --- |
| 4 | **~42 mil linhas existem só neste computador** | o SOS inteiro, migrações, testes e funções. Commitar e dar push é o item nº 1 da auditoria. Depois, fazer `deploy/publicar.sh` recusar publicar com árvore suja e gravar o commit publicado |
| 5 | Backup sem restauração testada e sem cópia fora | o `backup.sh` da VPS foi testado, mas não está agendado e não sai da VPS; PITR do plano Supabase não confirmado |
| 6 | Supabase Auth: confirmação de e-mail e proteção contra senha vazada desligadas | sem confirmação, conta do app **nunca herda cadastro sozinha** — a central vincula. Ajuste é no painel |

## Armadilhas que já custaram tempo (não repetir)

- **Gemini com raciocínio gasta o teto de saída** (corrigido em `motor.ts`,
  23/12/2026). Os tokens de pensamento contam em `maxOutputTokens`: o JSON da
  resposta saía cortado (`MAX_TOKENS`) e virava "formato inesperado". Os apelidos
  `-latest` não recebiam ajuste de raciocínio. Agora há folga de 2.048 tokens,
  ajuste por família (2.5 `thinkingBudget`, 3.x `thinkingLevel`) e erro claro
  quando corta.
- **A chave do Gemini da produção é do plano gratuito** (conferido 23/12/2026):
  15 pedidos por minuto por modelo e "You exceeded your current quota" em
  rajada. `gemini-flash-latest`, o modelo configurado, respondeu 503 "high
  demand" e passou de 20 s. Com a IA ligada para clientes, isso vira resposta
  da reserva ou conversa jogada para a equipe. Precisa de chave com cobrança.
- **Bateria da IA no plano gratuito:** rodar com `--rpm=14`. Sem isso, metade
  das respostas cai na reserva e a medição de variação mistura dois modelos.
- **Camada com `animation-delay` e sem estado parado mostra o valor natural
  durante o atraso.** A lavagem laranja do acesso tinha 6 s de atraso e
  nenhuma `opacity` própria: ficava em 1 e tingia o palco de marrom. Toda
  camada atrasada precisa declarar o estado parado (`acesso.css`).
- **Preview do app não abre com o Lucca no celular (Remote Control):** pede
  aprovação no computador. Para mostrar movimento, gravar vídeo com Playwright
  e enviar o arquivo.

- **`COMPOSE_FILE` no `.env` oficial do Supabase desliga o override
  automático.** Apontando só para `docker-compose.yml`, os ajustes de porta eram
  ignorados em silêncio e o Postgres subiu exposto em `0.0.0.0`, numa VPS sem
  firewall ativo. Hoje a variável lista os três arquivos.
- **O banco do Supabase só atende em IPv6.** O host tem; os containers do
  compose, não. O cliente roda num container com `--network host`.
- **Senha com `@` quebra a URL `postgresql://`.** Usar `PGPASSWORD` e
  parâmetros, não URL.
- **`docker compose exec -T` engole o stdin do script.** Dentro de heredoc
  precisa de `< /dev/null`, ou o resto do script desaparece sem erro.
- **Monolito `20260912_sos_tecnoar.sql`**: produção o divide em oito partes.
  Aplicá-lo depois do histórico reinstala versões antigas de nove funções do
  SOS. Está em `JA-APLICADAS.json` por isso.
- **Rota registrada sem tela em `TELAS`** cai em `ModuloPendente` — se o item
  apareceu no menu e a tela "não existe", é isso.
- `DOCUMENTACAO-TECNICA.md` seção 13 descreve o despacho com **60 km**; a
  migração `20261002` mudou a regra para **80 km medidos da base**. Documento
  desatualizado, não bug.
- A senha do banco de produção está em `/opt/supabase/.senha-producao` (600) na
  VPS. **Apagar quando a migração terminar.**

- **Ordem de media query no Tailwind**: `min-[1500px]:` perde para `lg:` (px e rem
  são ordenados à parte). Ponto de corte próprio se escreve em rem: `min-[94rem]:`.
- **Setor sem cargo com o módulo**: dar o número ao setor não basta; o cargo da
  pessoa precisa da permissão Atendimento. A tela do número avisa.
- Desenho de `background` com SVG em classe arbitrária do Tailwind não aparecia na tela;
  a seta do `Selecao` virou `.seta-selecao` em `theme.css`.

## Dívida estrutural (não é bug, é custo)

| # | Item | Tamanho |
| --- | --- | --- |
| 7 | **Chamadas diretas ao Supabase espalhadas pelas telas** do Checklist; falta `src/dados/<domínio>.ts` com chaves de cache padronizadas, como já existe em `src/sos/api.ts`. A auditoria de 13/09/2026 contou 393 chamadas em 64 telas; em 31/10/2026, **60 arquivos de `src/paginas` têm `.from('` ou `.rpc(`**. Para remedir, sem depender de número escrito à mão: `grep -rlE "\.from\('\|\.rpc\(" src/paginas \| wc -l` | G |
| 8 | Arquivos gigantes: Fornecedores 1.355, ConfiguracoesSOS 1.330, Clientes 1.087, EditorOS 1.039, DetalheChamado, Usuarios, Checklists; no app FluxoSOS, ChamadoCliente, EmServico | M/G |
| 9 | Três kits de interface: páginas "Premium" do Checklist com cores fixas (`KpiCard` definido **8 vezes**) e dois kits no app (`comum/ui.tsx` e `mecanico/ui.tsx`) que já divergem | M |
| 10 | `sos_vigiar` existe em **duas cópias de ~200 linhas**; falta uma função por arquivo | M |
| 11 | `src/tipos/supabase.ts` não conhece nenhuma tabela `sos_`; os tipos do SOS são escritos à mão | P |
| 12 | Tempo real assina tabelas inteiras e recarrega tudo a cada evento | M/G |
| 13 | `notificacoes`, `sos_eventos`, `sos_ia_mensagens` e `auditoria` crescem para sempre, sem retenção | P |
| 14 | `eslint-disable` para um linter que não está instalado: **30 ocorrências em 20 arquivos** de `src/` e `app/src/` em 31/10/2026 | P |
| 15 | OSRM de demonstração, Nominatim e tiles do OSM **não permitem uso comercial intenso** | M |
| 16 | Omie apaga cliente que perdeu a tag (cascata em agendamentos, contratos e histórico do SOS); deveria inativar | P |

## Pendências de desempenho deliberadamente não resolvidas

Registradas em `DOCUMENTACAO-TECNICA.md` seção 5 ("Pendências de desempenho
deliberadamente não resolvidas" e "Pendência conhecida"). **Não "corrigir" sem
ler o motivo lá.**

## Resolvido: mapa vazio na primeira abertura (21/12/2026)

A base vetorial podia levar mais de 10 s e, até lá, sobravam só os pinos num
fundo liso: o usuário entendeu que o mapa tinha sido retirado. `montarBase`
(`src/sos/baseMapa.ts`) agora põe a imagem de reserva após 600 ms e só a tira
com o vetor desenhado.

## Cópia do Supabase: só `public` não basta (21/12/2026)

`migrar-de-producao.sh` copiava só o esquema `public`. Ficavam de fora o esquema
`privado` (avisos e notificações), as políticas de arquivos, o gatilho de cadastro
em `auth.users` e a publicação do tempo real, e 191 funções nasciam executáveis
sem login pelo padrão do destino. **Não usar esse script.** Refazer com
`/opt/supabase/virada/refazer.sh` e conferir com `prova.sh`, na mesma pasta.

## `src/tipos/supabase.ts` é também o esqueleto dos testes (23/12/2026)

Os testes de banco geram o Postgres local a partir deste arquivo e aplicam as
migrações por cima. Regerá-lo do banco atual muda a base de todos os testes, e
apaga o bloco escrito à mão no fim (`Visoes`, `AnexoIA`, `RespostaEstruturada`),
quebrando `src/tipos/db.ts`. `npx tsc --noEmit -p .` não pega isso; use
`npm run typecheck` (`tsc -b`). Tabela nova sem tipo gerado: tipo à mão, como em
`src/tipos/fiscal.ts` e `src/sos/tipos.ts`.

## Várias sessões na mesma pasta (23/12/2026)

Com mais de uma sessão na mesma pasta, uma pode desfazer o trabalho da outra
com `git checkout` ou apagando arquivo. Já aconteceu com os arquivos fiscais.
Commitar cedo protege, e `deploy/publicar.sh` empacota a pasta, não o commit:
publique de um `git archive HEAD`.

### Prettier sem configuração muda o estilo do projeto

O repositório não tem `.prettierrc`. `npx prettier --write` puro põe ponto e
vírgula e aspas duplas. Se for formatar, usar
`--no-semi --single-quote --print-width 120 --trailing-comma all`.

