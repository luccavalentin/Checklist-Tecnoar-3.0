# Banco de dados

PostgreSQL no Supabase **da VPS** (`/opt/supabase`, contêiner `supabase-db`):
produção desde 21/12/2026. O hospedado `zdhebeqlhynffxfmedvj` ficou intacto, só
para consulta.
Inventário completo de tabelas, views e domínios em `DOCUMENTACAO-TECNICA.md`
seção 4; RLS e permissões na seção 5. **Não duplicar a lista aqui.**

## Números de referência

| | Documentação técnica (seção 4) | Cópia na VPS, 26/10/2026 |
| --- | --- | --- |
| Tabelas | 71 + 7 views | 96 tabelas |
| Funções | — | 198 |
| Políticas RLS | — | 292 |
| Índices / gatilhos / enums | — | 343 / 60 / 58 |

A diferença entre 71 e 96 é o SOS, que cresceu depois da seção 4 ser escrita.
`[velho]` — a seção 4 precisa de recontagem.

## Regras que não se quebram

1. **Toda mudança de schema é uma migração nova** em `supabase/migrations/`,
   com data no nome. **Nunca reaplicar arquivo antigo**: funções redefinidas
   depois voltariam à versão velha.
2. **`supabase/historico-producao/`** guarda a cópia do que já rodou em
   produção e é o que recria o banco nos testes.
3. **`supabase/historico-producao/JA-APLICADAS.json`** lista as migrações que
   **não** devem ser aplicadas por cima do histórico. A regra não é "já está em
   produção", é "aplicar isto reverteria o histórico". Caso que motivou a lista:
   `20260912_sos_tecnoar.sql` é um monolito que a produção divide em oito
   partes; aplicá-lo depois do histórico reinstalava versões antigas de nove
   funções do SOS e o teste passava a provar outra coisa.
4. **Toda view nova declara `security_invoker = true`.** Sem isso a view roda
   com os privilégios de quem a criou e **contorna a RLS das tabelas de
   origem** — seria a saída mais fácil para vazar a base inteira.
5. **Depois de mudar o schema, regerar `src/tipos/supabase.ts`** a partir dos
   tipos do projeto. Não editar à mão. `[velho]` hoje esse arquivo **não conhece
   nenhuma tabela `sos_`**: os tipos do SOS são escritos à mão.
6. **RLS ativa em todas as tabelas.** A interface não é camada de segurança.

## O repositório não é o retrato do banco

As duas abaixo ficaram meses sem rodar em produção; **aplicadas em 21/12/2026**:

| Migração | Efeito de não estar aplicada |
| --- | --- |
| `20261009_conversa_completa.sql` | `sos_apagar_mensagem` e `sos_marcar_mensagens_entregues` não existem: apagar mensagem e o segundo tique falham no chat do chamado |
| `20261024_chat_equipe_tecnoar.sql` | o Chat com a Tecnoar mostra "canal ainda não ativado" |

Das 117 funções que os dois aplicativos chamam, **111 existem e estão liberadas**
em produção; as 6 que faltam são exatamente dessas duas migrações.

**Antes de afirmar que algo existe no banco, confira no banco.** Em
`scripts/banco/` há dois utilitários: `comparar-impressao.mjs` (compara o
repositório com o banco) e `gerar-arquivo-unico.mjs` (consolida migrações para
colar no painel).

Para aplicar o chat da equipe há um passo a passo próprio em
`docs/CHAT-TECNOAR-ATIVACAO.md`, com um aviso que importa: aplicar **somente**
`20261024_chat_equipe_tecnoar.sql`, nunca o conjunto todo de migrações antigas.

## Pasta `aplicar-no-banco/`

SQL consolidado, pronto para colar no painel do Supabase quando uma mudança
precisa entrar em produção sem CLI. Hoje contém
`cobertura-80km-e-correcoes.sql` `[?]` — verificar se já foi aplicado.

## Testes

`npm run test:sos` e `npm run test:checklist` recriam o banco num PostgreSQL
local em memória a partir de `historico-producao/`. **Não tocam na produção.**
Não existe ambiente de teste separado no Supabase: teste de banco real é feito
em produção dentro de transação desfeita (dívida registrada).

## Tarefas da equipe e Atendimento (21/12/2026)

Aplicadas em produção em 21/12/2026, com `20261009`, `20261024` e `20261223`
(que fecha a conversa do SOS para quem não entrou):

- `20261221_tarefas_da_equipe.sql`: tabelas `tarefas_*`. Os setores da equipe
  (`tarefas_setores`, `tarefas_equipe`) são os mesmos que o Atendimento usa.
- `20261222_atendimento_whatsapp.sql`: tabelas `atendimento_*`. Toda escrita passa
  por função; a leitura é filtrada por RLS com `privado.atendimento_canais_de`
  (acesso ao número) e `privado.atendimento_alcanca` (acesso a uma conversa).

O segredo do servidor da Evolution e o token de cada número só são lidos pelas
funções do servidor; nenhuma política os entrega à tela.

## Reforma tributária (23/12/2026)

Migração `20261224_reforma_tributaria_2027.sql`, aplicada na VPS como `postgres`.
Recurso de permissão `fiscal` (`visualizar`, `configurar`), dado a Administrador
e Gestão. Tabelas `tributos_vigencia` (alíquota é dado com fonte, nunca código:
o Senado fixa a CBS todo ano) e `empresa_fiscal` (linha única). Colunas fiscais
em `clientes`, `produtos`, `servicos`, `ordens_servico`, `os_produtos` e
`os_servicos`. Vista `debitos_fiscais_mensal` (`security_invoker`, filtra por
`fiscal:visualizar`). 2027: IBS 0,1% e CBS 10,4%. 2028: CBS ainda não fixada,
então não apura. Para cadastrar a CBS de 2028 basta preencher a linha de 2028.

Tipos: `src/tipos/supabase.ts` **não** foi regerado. Os testes de banco
(`_banco.mjs`, `esqueleto.mjs`) montam o esqueleto a partir dele, como retrato do
banco antes das migrações, e ele tem um bloco escrito à mão no fim (`Visoes`,
`AnexoIA`, `RespostaEstruturada`, as `Linha*`). Dá para gerar os tipos do banco
atual pelo `supabase-meta` da VPS (`/generators/typescript`, PostgREST 14.18),
mas trocar o arquivo exige antes separar esqueleto de teste e tipos de tela.

`20261225_fiscal_recalculo_e_pendencias.sql`: gatilho `tributos_vigencia_recalcula_os`
(alíquota gravada recalcula as OS da faixa com `pago_em` nulo; OS paga não muda)
e `fiscal_pendencias()` (security definer, exige `fiscal:visualizar`, devolve só
contagens do cadastro inteiro).

`20261227_fiscal_regime_e_classificacao.sql`, aplicada na VPS em 23/12/2026
(backup em `/opt/backups/supabase/antes-fiscal-regime-20261223/`): tabela
`classificacoes_tributarias` (cClassTrib → % de redução, com fonte; só CST 000,
200, 400 e 410), `empresa_fiscal.ibs_cbs_por_fora_desde` (opção do Simples, por
semestre), `ordens_servico.tributos_situacao` (por que a OS tem ou não tem IBS e
CBS) e `tributos_itens_sem_classificacao`. Mudar regime, opção, classificação ou
o dado fiscal de peça e serviço recalcula as OS não pagas. Os três primeiros
dígitos do cClassTrib têm de ser o CST (restrição em `produtos` e `servicos`).


## App nas lojas

`20261228_app_nas_lojas.sql`, aplicada na VPS em 23/12/2026 (backup em
`/opt/backups/supabase/antes-lojas-20261223/`): `push_inscricoes.plataforma`,
`sos_ia_permissoes` e `sos_ia_denuncias`. As duas tabelas novas só se escrevem pelas
funções `sos_ia_permitir`, `sos_ia_denunciar` e `sos_ia_denuncia_resolver`.
