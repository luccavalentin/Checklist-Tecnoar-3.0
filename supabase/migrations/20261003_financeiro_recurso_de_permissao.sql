-- Checklist Tecnoar — o Financeiro passa a ter permissão de verdade.
-- Idempotente.
--
-- O BUG
--
-- `src/paginas/financeiro/Financeiro.tsx` decide o acesso assim:
--
--     const podeVer    = pode('financeiro', 'visualizar') || pode('indicadores', 'visualizar')
--     const podeBaixar = pode('financeiro', 'editar')     || pode('ordens_servico', 'editar')
--
-- Só que o recurso `financeiro` NUNCA foi cadastrado em `public.recursos`. E
-- `perfil_permissoes.recurso` tem chave estrangeira para `recursos.chave`:
--
--     perfil_permissoes_recurso_fkey → FOREIGN KEY (recurso) REFERENCES recursos(chave)
--
-- Ou seja, conceder "financeiro / visualizar" a um perfil era impossível — o
-- banco recusava a linha. Consequências no dia a dia:
--
--   · `pode('financeiro', …)` só era verdadeiro para quem tem `is_admin`.
--   · A tela de Perfis e Permissões não oferecia o Financeiro na lista, porque
--     ela monta as opções a partir de `recursos`.
--   · Quem recebia o perfil "Financeiro" (que existe em `perfis_acesso` desde
--     a etapa 2) só via a tela por causa do `|| pode('indicadores', …)`, e só
--     dava baixa por causa do `|| pode('ordens_servico', 'editar')` — isto é,
--     por permissões de outro assunto. Tirar `indicadores` de um usuário do
--     financeiro tirava o Financeiro dele junto, sem explicação visível.
--
-- Nada disso dava erro na tela: dava uma tela que "não aparece". É o tipo de
-- falha que teste manual não encontra, porque quem testa é administrador.
--
-- POR QUE NÃO ERA A MIGRAÇÃO 20260902_financeiro.sql
--
-- Existe `supabase/migrations/20260902_financeiro.sql`, nunca aplicada, que
-- tentava cadastrar o recurso — e falhava, porque insere em
-- `recursos (chave, nome, descricao)` e a tabela real não tem `descricao`
-- (tem `chave, nome, grupo, acoes, ordem`). Além disso aquela migração cria
-- `contas_pagar`, `categorias_financeiras` e `movimentos_financeiros`, que
-- nenhuma tela usa: o Financeiro de hoje trabalha sobre `faturas`,
-- `fatura_parcelas` e `vendas`, que já existem em produção.
--
-- Esta migração resolve só a permissão, que é o que está quebrado. A adoção do
-- módulo de contas a pagar continua sendo uma decisão em aberto.

-- O recurso, na forma real da tabela. Grupo e ordem seguem a etapa 2: o
-- Financeiro é Administrativo e fica depois de Gestão (500) e antes de
-- Inteligência (600).
insert into public.recursos (chave, nome, grupo, acoes, ordem) values
  ('financeiro', 'Financeiro', 'Administrativo',
   '{visualizar,editar,exportar}'::public.acao_permissao[], 550)
on conflict (chave) do nothing;

-- O perfil Administrador recebe todas as ações de todos os recursos
-- (20260910162222). Aquela migração já rodou, então o recurso novo precisa ser
-- concedido aqui — senão o perfil "Administrador" fica sem o Financeiro, que é
-- justamente o problema que ela corrigiu para os outros recursos.
insert into public.perfil_permissoes (perfil_id, recurso, acao)
select p.id, 'financeiro', a.acao
from public.perfis_acesso p
cross join unnest(array['visualizar', 'editar', 'exportar']::public.acao_permissao[]) as a(acao)
where p.nome = 'Administrador'
on conflict do nothing;

-- O perfil "Financeiro" existe desde a etapa 2 e é, hoje, um perfil sem o
-- recurso do próprio nome. Ganha ver e editar; exportar fica a critério da
-- gestão, como nos outros perfis operacionais.
insert into public.perfil_permissoes (perfil_id, recurso, acao)
select p.id, 'financeiro', a.acao
from public.perfis_acesso p
cross join unnest(array['visualizar', 'editar']::public.acao_permissao[]) as a(acao)
where p.nome = 'Financeiro'
on conflict do nothing;
