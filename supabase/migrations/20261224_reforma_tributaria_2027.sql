-- Checklist Tecnoar — adequação à reforma tributária do consumo (IBS e CBS).
-- Idempotente.
--
-- O QUE É
--
-- A partir de 01/01/2027 o IBS e a CBS passam a ser destacados nos documentos
-- fiscais (EC 132/2023; LC 214/2025; LC 227/2026). O sistema hoje não tem onde
-- guardar alíquota, base de cálculo nem valor de tributo, e o cadastro não tem
-- o regime do cliente — e é o regime dele que decide quanto de crédito a nota
-- da Tecnoar vale para quem compra.
--
-- O QUE ESTA MIGRAÇÃO NÃO FAZ
--
-- Nada do que já existe muda de comportamento. `valor_total` da OS continua
-- sendo exatamente o que sempre foi: serviços mais produtos, menos desconto,
-- mais acréscimo. Toda tela, PDF, relatório e envio à Omie que lê essa coluna
-- continua lendo o mesmo número. O tributo é calculado POR FORA (art. 12,
-- § 2º, I da LC 214/2025) e vive em colunas novas, ao lado.
--
-- ALÍQUOTAS SÃO DADO, NUNCA CÓDIGO
--
-- O Senado fixa a alíquota de referência da CBS a cada ano, de 2027 a 2033
-- (LC 214/2025, art. 349). Fixar número em função seria garantir que o sistema
-- fica errado todo mês de dezembro. Por isso `tributos_vigencia` é tabela, com
-- a fonte de cada linha escrita junto.
--
-- O QUE FICA EM BRANCO DE PROPÓSITO
--
-- CNPJ, regime da empresa e regime de cada cliente nascem nulos. São fatos que
-- só a Tecnoar e a contabilidade dela têm. Enquanto estiverem nulos o sistema
-- diz que falta, em vez de calcular com um palpite.

/* ═══════════════════════════════════════════════ 1. recurso e concessões */

insert into public.recursos (chave, nome, grupo, acoes, ordem) values
  ('fiscal', 'Fiscal e tributos', 'Sistema',
   '{visualizar,configurar}'::public.acao_permissao[], 245)
on conflict (chave) do nothing;

insert into public.perfil_permissoes (perfil_id, recurso, acao)
select p.id, 'fiscal', a.acao
from public.perfis_acesso p
cross join unnest(array['visualizar', 'configurar']::public.acao_permissao[]) as a(acao)
where p.nome in ('Administrador', 'Gestão')
on conflict do nothing;

/* ═══════════════════════════════════════════════ 2. regime tributário */

do $$
begin
  if not exists (select 1 from pg_type where typname = 'regime_tributario') then
    create type public.regime_tributario as enum
      ('regular', 'simples', 'mei', 'nao_contribuinte');
  end if;
end
$$;

comment on type public.regime_tributario is
  'Regime do contribuinte. Decide o crédito que o adquirente aproveita: optante pelo Simples não se apropria de créditos (LC 214/2025, art. 47, § 9º, I) e quem compra dele no regime regular só credita o equivalente ao devido naquele regime (art. 47, § 9º, II).';

/* ═══════════════════════════════════════════════ 3. alíquotas por vigência */

create table if not exists public.tributos_vigencia (
  id             uuid primary key default gen_random_uuid(),
  vigencia_de    date not null,
  vigencia_ate   date,
  ibs            numeric(7, 4),
  cbs            numeric(7, 4),
  cbs_referencia numeric(7, 4),
  fonte          text not null,
  created_at     timestamptz not null default now()
);

create unique index if not exists tributos_vigencia_de_ux
  on public.tributos_vigencia (vigencia_de);

comment on table public.tributos_vigencia is
  'Alíquotas de IBS e CBS por período. Linha sem ibs ou sem cbs significa "ainda não fixada": o sistema deixa de apurar em vez de supor zero.';
comment on column public.tributos_vigencia.cbs_referencia is
  'Alíquota de referência fixada pelo Senado (art. 349). A efetiva pode ser menor, como em 2027.';
comment on column public.tributos_vigencia.fonte is
  'De onde veio o número. Sem fonte não entra.';

-- 2027: o Senado fixou a referência da CBS em 10,5% (PRS 76/2026, aprovado em
-- 09/12/2026). A efetiva é 10,4%, reduzida em 0,1 ponto para compensar o IBS,
-- que fica em 0,1% em 2027 e 2028 (LC 214/2025, art. 348 e seguintes).
insert into public.tributos_vigencia (vigencia_de, vigencia_ate, ibs, cbs, cbs_referencia, fonte)
values ('2027-01-01', '2027-12-31', 0.1, 10.4, 10.5,
        'PRS 76/2026, aprovado pelo Plenário do Senado em 09/12/2026')
on conflict (vigencia_de) do nothing;

-- 2028: o IBS de 0,1% está na lei; a CBS do ano ainda não foi fixada.
insert into public.tributos_vigencia (vigencia_de, vigencia_ate, ibs, cbs, cbs_referencia, fonte)
values ('2028-01-01', '2028-12-31', 0.1, null, null,
        'IBS de 0,1% pela LC 214/2025; CBS de 2028 ainda não fixada pelo Senado')
on conflict (vigencia_de) do nothing;

create or replace function public.tributos_na_data(p_data date default current_date)
returns public.tributos_vigencia
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select t.*
  from public.tributos_vigencia t
  where p_data >= t.vigencia_de
    and (t.vigencia_ate is null or p_data <= t.vigencia_ate)
  order by t.vigencia_de desc
  limit 1;
$$;

comment on function public.tributos_na_data(date) is
  'Alíquotas vigentes na data. Devolve nada quando não há linha cadastrada — é assim que o sistema sabe que não pode apurar.';

revoke execute on function public.tributos_na_data(date) from public, anon;
grant execute on function public.tributos_na_data(date) to authenticated;

/* ═══════════════════════════════════════════════ 4. identidade fiscal */

-- Linha única. A Tecnoar é a única cliente (regra 2 das regras de negócio):
-- isto é configuração da casa, não conta de empresa nem seletor de organização.
create table if not exists public.empresa_fiscal (
  unica               boolean primary key default true,
  cnpj                text,
  razao_social        text,
  regime              public.regime_tributario,
  regime_desde        date,
  inscricao_municipal text,
  municipio           text,
  uf                  text,
  procedimento_split  text not null default 'nenhum',
  updated_at          timestamptz not null default now(),
  constraint empresa_fiscal_linha_unica check (unica),
  constraint empresa_fiscal_split_valido
    check (procedimento_split in ('nenhum', 'padrao', 'simplificado'))
);

insert into public.empresa_fiscal (unica) values (true) on conflict (unica) do nothing;

comment on table public.empresa_fiscal is
  'Identidade fiscal da Tecnoar. Uma linha só, por construção.';
comment on column public.empresa_fiscal.procedimento_split is
  'Como o IBS e a CBS chegam ao caixa. nenhum: o split payment ainda não alcança a operação, e vale o art. 48 — a extinção do débito é dispensada e o crédito do cliente fica condicionado ao destaque correto. padrao: o tributo é segregado na liquidação. simplificado: o percentual retido não guarda relação com os débitos do período (art. 33, § 2º, III) e o adquirente do regime regular NÃO se credita.';

do $$
begin
  -- `tg_set_updated_at` existe no banco real; o esqueleto do teste do SOS não
  -- tem. Sem ela, fica sem o carimbo — o resto da migração não depende dele.
  if not exists (
    select 1 from pg_trigger where tgname = 'empresa_fiscal_updated_at'
  ) and to_regprocedure('public.tg_set_updated_at()') is not null then
    create trigger empresa_fiscal_updated_at before update on public.empresa_fiscal
      for each row execute function public.tg_set_updated_at();
  end if;
end
$$;

/* ═══════════════════════════════════════════════ 5. campos nos cadastros */

-- O regime do cliente decide quanto a nota da Tecnoar vale para ele.
alter table public.clientes
  add column if not exists regime_tributario public.regime_tributario;

comment on column public.clientes.regime_tributario is
  'Nulo quer dizer "não informado", e o sistema diz isso em vez de supor. Para um frotista PJ o normal é regular.';

-- NCM já existe em produtos. Faltam a classificação tributária e o CST.
alter table public.produtos
  add column if not exists cst text,
  add column if not exists classificacao_tributaria text;

comment on column public.produtos.classificacao_tributaria is
  'cClassTrib do documento fiscal eletrônico. Sem ele e sem NCM a NF-e não é autorizada a partir de 2027.';

alter table public.servicos
  add column if not exists codigo_servico text,
  add column if not exists cst text,
  add column if not exists classificacao_tributaria text;

comment on column public.servicos.codigo_servico is
  'Código do serviço na NFS-e nacional.';

/* ═══════════════════════════════════════════════ 6. tributo na OS */

-- Por fora: estas colunas NÃO entram em valor_total, que segue intacto.
alter table public.os_produtos
  add column if not exists base_fiscal numeric(14, 2),
  add column if not exists valor_ibs   numeric(14, 2),
  add column if not exists valor_cbs   numeric(14, 2);

alter table public.os_servicos
  add column if not exists base_fiscal numeric(14, 2),
  add column if not exists valor_ibs   numeric(14, 2),
  add column if not exists valor_cbs   numeric(14, 2);

alter table public.ordens_servico
  add column if not exists base_fiscal        numeric(14, 2),
  add column if not exists valor_ibs          numeric(14, 2),
  add column if not exists valor_cbs          numeric(14, 2),
  add column if not exists valor_com_tributos numeric(14, 2),
  add column if not exists tributos_apurados_em timestamptz;

comment on column public.ordens_servico.valor_com_tributos is
  'Base mais IBS mais CBS. É o que o cliente paga a partir de 2027. valor_total continua sendo a base, e nada que já existia passou a ler esta coluna.';
comment on column public.ordens_servico.tributos_apurados_em is
  'Nulo quer dizer que não houve apuração: ou não há alíquota cadastrada para a data, ou a OS é anterior à vigência.';

create or replace function public.calcular_tributos_os(p_os uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tributos public.tributos_vigencia;
  v_data     date;
  v_base     numeric(14, 2);
  v_ibs      numeric(14, 2);
  v_cbs      numeric(14, 2);
begin
  -- A data fiscal é a de Brasília. Em UTC, uma OS aberta às 22h de 31/12
  -- cairia no ano seguinte e pegaria a alíquota errada.
  select (coalesce(o.encerrada_em, o.aberta_em) at time zone 'America/Sao_Paulo')::date into v_data
  from public.ordens_servico o where o.id = p_os;

  if v_data is null then
    return;
  end if;

  select * into v_tributos from public.tributos_na_data(v_data);

  -- Sem alíquota fixada para a data, nada é apurado e as colunas voltam a
  -- nulo. Zero seria mentira: diria "não há tributo" onde o certo é "não sei".
  if v_tributos.ibs is null or v_tributos.cbs is null then
    update public.os_produtos
       set base_fiscal = null, valor_ibs = null, valor_cbs = null
     where os_id = p_os;
    update public.os_servicos
       set base_fiscal = null, valor_ibs = null, valor_cbs = null
     where os_id = p_os;
    update public.ordens_servico
       set base_fiscal = null, valor_ibs = null, valor_cbs = null,
           valor_com_tributos = null, tributos_apurados_em = null
     where id = p_os;
    return;
  end if;

  update public.os_produtos
     set base_fiscal = valor_total,
         valor_ibs   = round(valor_total * v_tributos.ibs / 100, 2),
         valor_cbs   = round(valor_total * v_tributos.cbs / 100, 2)
   where os_id = p_os and situacao = 'ativo' and aprovacao <> 'recusado';

  update public.os_servicos
     set base_fiscal = valor_total,
         valor_ibs   = round(valor_total * v_tributos.ibs / 100, 2),
         valor_cbs   = round(valor_total * v_tributos.cbs / 100, 2)
   where os_id = p_os and situacao = 'ativo' and aprovacao <> 'recusado';

  -- Item recusado ou inativo não tem tributo: limpa, para não restar número
  -- de uma versão anterior da OS.
  update public.os_produtos set base_fiscal = null, valor_ibs = null, valor_cbs = null
   where os_id = p_os and (situacao <> 'ativo' or aprovacao = 'recusado');
  update public.os_servicos set base_fiscal = null, valor_ibs = null, valor_cbs = null
   where os_id = p_os and (situacao <> 'ativo' or aprovacao = 'recusado');

  -- A base da OS é o total comercial, com desconto e acréscimo já aplicados:
  -- é o valor da operação (art. 12, caput e § 1º), não a soma crua dos itens.
  select o.valor_total into v_base from public.ordens_servico o where o.id = p_os;

  v_ibs := round(v_base * v_tributos.ibs / 100, 2);
  v_cbs := round(v_base * v_tributos.cbs / 100, 2);

  update public.ordens_servico
     set base_fiscal          = v_base,
         valor_ibs            = v_ibs,
         valor_cbs            = v_cbs,
         valor_com_tributos   = v_base + v_ibs + v_cbs,
         tributos_apurados_em = now()
   where id = p_os;
end;
$$;

comment on function public.calcular_tributos_os(uuid) is
  'Apura IBS e CBS por fora, sem tocar em valor_total. Roda depois de recalcular_totais_os.';

revoke execute on function public.calcular_tributos_os(uuid) from public, anon;
grant execute on function public.calcular_tributos_os(uuid) to authenticated;

create or replace function public.tg_os_item_tributos()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.calcular_tributos_os(coalesce(new.os_id, old.os_id));
  return coalesce(new, old);
end;
$$;

revoke execute on function public.tg_os_item_tributos() from public, anon, authenticated;

-- Duas coisas importam aqui.
--
-- "tributos" vem depois de "totais" na ordem alfabética, e gatilhos de mesmo
-- momento disparam nessa ordem: a base já está recalculada quando este roda.
--
-- E o gatilho escuta SÓ as colunas de origem. `calcular_tributos_os` grava
-- `base_fiscal`, `valor_ibs` e `valor_cbs` nestas mesmas tabelas: escutando
-- `update` inteiro, a própria escrita chamaria o gatilho de novo, sem fim.
drop trigger if exists os_produtos_tributos on public.os_produtos;
create trigger os_produtos_tributos
  after insert or delete
     or update of quantidade, valor_unitario, desconto, situacao, aprovacao
  on public.os_produtos
  for each row execute function public.tg_os_item_tributos();

drop trigger if exists os_servicos_tributos on public.os_servicos;
create trigger os_servicos_tributos
  after insert or delete
     or update of quantidade, valor_unitario, desconto, situacao, aprovacao
  on public.os_servicos
  for each row execute function public.tg_os_item_tributos();

-- Desconto e acréscimo mudam a base sem passar pelos itens.
create or replace function public.tg_os_tributos_cabecalho()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.valor_total is distinct from old.valor_total then
    perform public.calcular_tributos_os(new.id);
  end if;
  return new;
end;
$$;

revoke execute on function public.tg_os_tributos_cabecalho() from public, anon, authenticated;

-- Mesmo cuidado: escuta só `valor_total`, que esta função nunca escreve.
drop trigger if exists os_tributos_cabecalho on public.ordens_servico;
create trigger os_tributos_cabecalho
  after update of valor_total on public.ordens_servico
  for each row execute function public.tg_os_tributos_cabecalho();

/* ═══════════════════════════════════════════════ 7. débitos do período */

-- Débitos, não apuração completa. O saldo a recolher é débito menos crédito
-- (art. 45), e o crédito nasce das notas de ENTRADA, que este sistema ainda
-- não guarda. Chamar isto de apuração seria prometer um número que não existe.
create or replace view public.debitos_fiscais_mensal
with (security_invoker = true) as
select
  to_char(coalesce(o.encerrada_em, o.aberta_em) at time zone 'America/Sao_Paulo', 'YYYY-MM') as competencia,
  count(*)                                                  as ordens,
  sum(o.base_fiscal)                                        as base,
  sum(o.valor_ibs)                                          as debito_ibs,
  sum(o.valor_cbs)                                          as debito_cbs
from public.ordens_servico o
where o.situacao = 'ativo'
  and o.tributos_apurados_em is not null
group by 1;

comment on view public.debitos_fiscais_mensal is
  'Débito de IBS e de CBS por competência. Os dois são separados de propósito: crédito de IBS não compensa débito de CBS, nem o contrário (LC 214/2025, art. 47, § 1º, I).';

/* ═══════════════════════════════════════════════ 8. RLS */

alter table public.tributos_vigencia enable row level security;
alter table public.empresa_fiscal    enable row level security;

-- Leitura exige `fiscal:visualizar`, como o resto do sistema: estar autenticado
-- não é permissão. Quem calcula é `calcular_tributos_os`, que é security
-- definer e não depende destas políticas.
drop policy if exists tributos_vigencia_leitura on public.tributos_vigencia;
create policy tributos_vigencia_leitura on public.tributos_vigencia
  for select to authenticated
  using (public.tem_permissao('fiscal', 'visualizar'));

drop policy if exists empresa_fiscal_leitura on public.empresa_fiscal;
create policy empresa_fiscal_leitura on public.empresa_fiscal
  for select to authenticated
  using (public.tem_permissao('fiscal', 'visualizar'));

-- Escrita só para quem tem `fiscal:configurar`. A identidade fiscal e as
-- alíquotas decidem o que sai no documento: não é campo de uso diário.
drop policy if exists empresa_fiscal_escrita on public.empresa_fiscal;
create policy empresa_fiscal_escrita on public.empresa_fiscal
  for update to authenticated
  using (public.tem_permissao('fiscal', 'configurar'))
  with check (public.tem_permissao('fiscal', 'configurar'));

drop policy if exists tributos_vigencia_escrita on public.tributos_vigencia;
create policy tributos_vigencia_escrita on public.tributos_vigencia
  for all to authenticated
  using (public.tem_permissao('fiscal', 'configurar'))
  with check (public.tem_permissao('fiscal', 'configurar'));

grant select on public.tributos_vigencia, public.empresa_fiscal,
               public.debitos_fiscais_mensal to authenticated;
grant insert, update, delete on public.tributos_vigencia to authenticated;
grant update on public.empresa_fiscal to authenticated;

/* ═══════════════════════════════════════════════ 9. blindagem */

-- O destaque de IBS e CBS é conta do banco, não da interface. Quem tem
-- permissão de editar OS consegue mandar `update` direto pela API; sem esta
-- trava, poderia gravar um valor_cbs qualquer e ele sairia no documento.
-- Vindo de papel de API (anon, authenticated), as colunas fiscais voltam ao
-- que eram. `calcular_tributos_os` roda como dono e passa.
create or replace function public.tg_fiscal_somente_banco()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.base_fiscal := null;
    new.valor_ibs   := null;
    new.valor_cbs   := null;
    if tg_table_name = 'ordens_servico' then
      new.valor_com_tributos   := null;
      new.tributos_apurados_em := null;
    end if;
    return new;
  end if;

  new.base_fiscal := old.base_fiscal;
  new.valor_ibs   := old.valor_ibs;
  new.valor_cbs   := old.valor_cbs;
  if tg_table_name = 'ordens_servico' then
    new.valor_com_tributos   := old.valor_com_tributos;
    new.tributos_apurados_em := old.tributos_apurados_em;
  end if;
  return new;
end;
$$;

revoke execute on function public.tg_fiscal_somente_banco() from public, anon, authenticated;

drop trigger if exists os_fiscal_somente_banco on public.ordens_servico;
create trigger os_fiscal_somente_banco
  before insert or update on public.ordens_servico
  for each row execute function public.tg_fiscal_somente_banco();

drop trigger if exists os_produtos_fiscal_somente_banco on public.os_produtos;
create trigger os_produtos_fiscal_somente_banco
  before insert or update on public.os_produtos
  for each row execute function public.tg_fiscal_somente_banco();

drop trigger if exists os_servicos_fiscal_somente_banco on public.os_servicos;
create trigger os_servicos_fiscal_somente_banco
  before insert or update on public.os_servicos
  for each row execute function public.tg_fiscal_somente_banco();

-- Ninguém de fora precisa chamar a apuração: os gatilhos chamam. Aberta para
-- `authenticated`, qualquer conta logada recalcularia OS que não pode ver.
revoke execute on function public.calcular_tributos_os(uuid) from authenticated;

-- A consulta das alíquotas passa a respeitar a RLS de quem pergunta. Dentro
-- da apuração ela roda como dono e continua enxergando a tabela.
alter function public.tributos_na_data(date) security invoker;

-- A vista roda com os privilégios de quem consulta, mas quem vê OS não
-- necessariamente pode ver débito fiscal. A permissão entra no filtro.
create or replace view public.debitos_fiscais_mensal
with (security_invoker = true) as
select
  to_char(coalesce(o.encerrada_em, o.aberta_em) at time zone 'America/Sao_Paulo', 'YYYY-MM') as competencia,
  count(*)                                                  as ordens,
  sum(o.base_fiscal)                                        as base,
  sum(o.valor_ibs)                                          as debito_ibs,
  sum(o.valor_cbs)                                          as debito_cbs
from public.ordens_servico o
where o.situacao = 'ativo'
  and o.tributos_apurados_em is not null
  and public.tem_permissao('fiscal', 'visualizar')
group by 1;

-- Dado fiscal sai em documento: formato errado vira nota rejeitada.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'empresa_fiscal_formatos') then
    alter table public.empresa_fiscal add constraint empresa_fiscal_formatos check (
          (cnpj is null or cnpj ~ '^\d{2}\.\d{3}\.\d{3}/\d{4}-\d{2}$')
      and (uf is null or uf ~ '^[A-Z]{2}$')
      and (razao_social is null or length(razao_social) between 2 and 150)
      and (inscricao_municipal is null or length(inscricao_municipal) <= 20)
      and (municipio is null or length(municipio) <= 80)
    );
  end if;

  if not exists (select 1 from pg_constraint where conname = 'tributos_vigencia_faixas') then
    alter table public.tributos_vigencia add constraint tributos_vigencia_faixas check (
          (ibs is null or ibs between 0 and 50)
      and (cbs is null or cbs between 0 and 50)
      and (cbs_referencia is null or cbs_referencia between 0 and 50)
      and (vigencia_ate is null or vigencia_ate >= vigencia_de)
      and length(trim(fonte)) >= 5
    );
  end if;

  if not exists (select 1 from pg_constraint where conname = 'produtos_fiscal_formatos') then
    alter table public.produtos add constraint produtos_fiscal_formatos check (
          (cst is null or cst ~ '^\d{3}$')
      and (classificacao_tributaria is null or classificacao_tributaria ~ '^\d{6}$')
    );
  end if;

  if not exists (select 1 from pg_constraint where conname = 'servicos_fiscal_formatos') then
    alter table public.servicos add constraint servicos_fiscal_formatos check (
          (cst is null or cst ~ '^\d{3}$')
      and (classificacao_tributaria is null or classificacao_tributaria ~ '^\d{6}$')
      and (codigo_servico is null or length(codigo_servico) <= 20)
    );
  end if;
end
$$;
