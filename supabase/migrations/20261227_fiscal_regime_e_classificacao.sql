-- Checklist Tecnoar — reforma tributária, terceira parte. Idempotente.
--
-- Até aqui toda OS de 2027 saía com a alíquota cheia, qualquer que fosse o
-- regime da Tecnoar e a classificação do item. Agora:
--
--   1. REGIME. Só há destaque de IBS e CBS se a Tecnoar apura pelo regime
--      regular: ou está nele, ou é do Simples e optou por recolher os dois por
--      fora (LC 214/2025, art. 41, § 3º). Regime em branco: não apura.
--   2. CLASSIFICAÇÃO. O cClassTrib do cadastro decide a redução da alíquota.
--      Item sem classificação segue a regra geral, a alíquota cheia, e a OS
--      conta quantos são. Classificação sem regra cadastrada: não apura.
--   3. RATEIO. O desconto e o acréscimo da OS são divididos entre os itens, e a
--      soma dos itens bate com o total da OS até o centavo.
--   4. DATA. Encerrar a OS muda a data fiscal. Uma OS aberta em dezembro e
--      encerrada em janeiro não era recalculada.
--
-- `valor_total` continua intocado. Nada aqui sai do sistema.

/* ═══════════════════════════════════════════════ 1. regras por classificação */

create table if not exists public.classificacoes_tributarias (
  codigo      text primary key,
  descricao   text not null,
  reducao_ibs numeric(5, 2) not null default 0,
  reducao_cbs numeric(5, 2) not null default 0,
  fonte       text not null,
  created_at  timestamptz not null default now(),
  constraint classificacoes_codigo_formato check (codigo ~ '^\d{6}$'),
  -- Diferimento, suspensão, monofásico e alíquota fixa não se resolvem com
  -- percentual de redução. Aceitar aqui daria um número errado com cara de certo.
  constraint classificacoes_cst_calculavel
    check (left(codigo, 3) in ('000', '200', '400', '410')),
  constraint classificacoes_reducao_coerente check (
    reducao_ibs between 0 and 100 and reducao_cbs between 0 and 100
    and case left(codigo, 3)
          when '000' then reducao_ibs = 0 and reducao_cbs = 0
          when '200' then reducao_ibs > 0 or reducao_cbs > 0
          else reducao_ibs = 100 and reducao_cbs = 100
        end),
  constraint classificacoes_descricao_tamanho check (length(trim(descricao)) between 3 and 300),
  constraint classificacoes_fonte_escrita check (length(trim(fonte)) >= 5)
);

comment on table public.classificacoes_tributarias is
  'Redução de alíquota de cada cClassTrib que a Tecnoar usa. Os três primeiros dígitos são o CST. A redução é em % da alíquota: 60 quer dizer que se paga 40% dela.';

-- Só a tributação integral vem pronta. As demais dependem do que a
-- contabilidade disser que se aplica às peças e aos serviços da Tecnoar.
insert into public.classificacoes_tributarias (codigo, descricao, reducao_ibs, reducao_cbs, fonte)
values ('000001', 'Tributação integral', 0, 0, 'Tabela cClassTrib, IT 2025.002 v.1.71 (CST 000)')
on conflict (codigo) do nothing;

alter table public.classificacoes_tributarias enable row level security;

drop policy if exists classificacoes_leitura on public.classificacoes_tributarias;
create policy classificacoes_leitura on public.classificacoes_tributarias
  for select to authenticated
  using (public.tem_permissao('fiscal', 'visualizar'));

drop policy if exists classificacoes_escrita on public.classificacoes_tributarias;
create policy classificacoes_escrita on public.classificacoes_tributarias
  for all to authenticated
  using (public.tem_permissao('fiscal', 'configurar'))
  with check (public.tem_permissao('fiscal', 'configurar'));

grant select, insert, update, delete on public.classificacoes_tributarias to authenticated;

-- CST e cClassTrib do mesmo item não podem se contradizer.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'produtos_cst_da_classificacao') then
    alter table public.produtos add constraint produtos_cst_da_classificacao
      check (cst is null or classificacao_tributaria is null or left(classificacao_tributaria, 3) = cst);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'servicos_cst_da_classificacao') then
    alter table public.servicos add constraint servicos_cst_da_classificacao
      check (cst is null or classificacao_tributaria is null or left(classificacao_tributaria, 3) = cst);
  end if;
end
$$;

/* ═══════════════════════════════════════════════ 2. opção do Simples */

alter table public.empresa_fiscal
  add column if not exists ibs_cbs_por_fora_desde date;

comment on column public.empresa_fiscal.ibs_cbs_por_fora_desde is
  'Só para o Simples Nacional: desde quando a Tecnoar recolhe IBS e CBS pelo regime regular (art. 41, § 3º). Nulo: recolhe dentro do DAS e a OS não destaca. A opção vale por semestre.';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'empresa_fiscal_opcao_por_fora') then
    alter table public.empresa_fiscal add constraint empresa_fiscal_opcao_por_fora check (
      ibs_cbs_por_fora_desde is null
      or (regime is not null and regime = 'simples'
          and to_char(ibs_cbs_por_fora_desde, 'MM-DD') in ('01-01', '07-01')));
  end if;
end
$$;

/* ═══════════════════════════════════════════════ 3. o que a OS guarda */

alter table public.ordens_servico
  add column if not exists tributos_situacao text,
  add column if not exists tributos_itens_sem_classificacao integer;

alter table public.os_produtos add column if not exists classificacao_tributaria text;
alter table public.os_servicos add column if not exists classificacao_tributaria text;

comment on column public.ordens_servico.tributos_situacao is
  'Por que a OS tem ou não tem IBS e CBS: apurado, sem_aliquota, empresa_sem_regime, regime_fora_da_data, regime_sem_destaque ou classificacao_sem_regra.';
comment on column public.ordens_servico.tributos_itens_sem_classificacao is
  'Itens apurados pela alíquota cheia por não terem cClassTrib no cadastro.';
comment on column public.os_produtos.classificacao_tributaria is
  'cClassTrib usado na apuração, copiado do cadastro. Fica na OS mesmo que o cadastro mude depois.';
comment on column public.os_servicos.classificacao_tributaria is
  'cClassTrib usado na apuração, copiado do cadastro. Fica na OS mesmo que o cadastro mude depois.';

-- As colunas novas também só o banco escreve.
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
      new.valor_com_tributos               := null;
      new.tributos_apurados_em             := null;
      new.tributos_situacao                := null;
      new.tributos_itens_sem_classificacao := null;
    else
      new.classificacao_tributaria := null;
    end if;
    return new;
  end if;

  new.base_fiscal := old.base_fiscal;
  new.valor_ibs   := old.valor_ibs;
  new.valor_cbs   := old.valor_cbs;
  if tg_table_name = 'ordens_servico' then
    new.valor_com_tributos               := old.valor_com_tributos;
    new.tributos_apurados_em             := old.tributos_apurados_em;
    new.tributos_situacao                := old.tributos_situacao;
    new.tributos_itens_sem_classificacao := old.tributos_itens_sem_classificacao;
  else
    new.classificacao_tributaria := old.classificacao_tributaria;
  end if;
  return new;
end;
$$;

revoke execute on function public.tg_fiscal_somente_banco() from public, anon, authenticated;

/* ═══════════════════════════════════════════════ 4. o cálculo */

-- Se a Tecnoar destaca IBS e CBS na data. 'ok' ou o motivo de não destacar.
create or replace function public.fiscal_situacao_da_empresa(p_data date)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((
    select case
      when e.regime is null then 'empresa_sem_regime'
      when p_data < e.regime_desde then 'regime_fora_da_data'
      when e.regime = 'regular' then 'ok'
      when e.regime = 'simples' and p_data >= e.ibs_cbs_por_fora_desde then 'ok'
      else 'regime_sem_destaque'
    end
    from public.empresa_fiscal e where e.unica
  ), 'empresa_sem_regime');
$$;

revoke execute on function public.fiscal_situacao_da_empresa(date) from public, anon, authenticated;

create or replace function public.calcular_tributos_os(p_os uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tributos public.tributos_vigencia;
  v_data     date;
  v_total    numeric(14, 2);
  v_situacao text;
  v_soma     numeric;
  v_sem      integer;
  v_base     numeric(14, 2);
  v_ibs      numeric(14, 2);
  v_cbs      numeric(14, 2);
begin
  -- A data fiscal é a de Brasília. Em UTC, uma OS aberta às 22h de 31/12
  -- cairia no ano seguinte e pegaria a alíquota errada.
  select (coalesce(o.encerrada_em, o.aberta_em) at time zone 'America/Sao_Paulo')::date, o.valor_total
    into v_data, v_total
    from public.ordens_servico o where o.id = p_os;

  if v_data is null then
    return;
  end if;

  select * into v_tributos from public.tributos_na_data(v_data);

  if v_tributos.ibs is null or v_tributos.cbs is null then
    v_situacao := 'sem_aliquota';
  else
    v_situacao := public.fiscal_situacao_da_empresa(v_data);
  end if;

  if v_situacao = 'ok' and exists (
    select 1
      from (
        select p.cst, p.classificacao_tributaria as codigo
          from public.os_produtos i join public.produtos p on p.id = i.produto_id
         where i.os_id = p_os and i.situacao = 'ativo' and i.aprovacao <> 'recusado'
        union all
        select s.cst, s.classificacao_tributaria
          from public.os_servicos i join public.servicos s on s.id = i.servico_id
         where i.os_id = p_os and i.situacao = 'ativo' and i.aprovacao <> 'recusado'
      ) x
     where case
             when x.codigo is not null then not exists (
               select 1 from public.classificacoes_tributarias c where c.codigo = x.codigo)
             -- CST diferente de 000 diz que há tratamento próprio, mas sem o
             -- cClassTrib não dá para saber qual.
             else coalesce(x.cst, '000') <> '000'
           end
  ) then
    v_situacao := 'classificacao_sem_regra';
  end if;

  -- Nada resta de um cálculo anterior: item recusado, inativo ou OS que deixou
  -- de ser apurada voltam a nulo. Zero diria "não há tributo" onde o certo é
  -- "não foi apurado".
  update public.os_produtos
     set base_fiscal = null, valor_ibs = null, valor_cbs = null, classificacao_tributaria = null
   where os_id = p_os and (v_situacao <> 'ok' or situacao <> 'ativo' or aprovacao = 'recusado')
     and (base_fiscal is not null or classificacao_tributaria is not null);
  update public.os_servicos
     set base_fiscal = null, valor_ibs = null, valor_cbs = null, classificacao_tributaria = null
   where os_id = p_os and (v_situacao <> 'ok' or situacao <> 'ativo' or aprovacao = 'recusado')
     and (base_fiscal is not null or classificacao_tributaria is not null);

  if v_situacao <> 'ok' then
    update public.ordens_servico
       set base_fiscal = null, valor_ibs = null, valor_cbs = null,
           valor_com_tributos = null, tributos_apurados_em = null,
           tributos_situacao = v_situacao, tributos_itens_sem_classificacao = null
     where id = p_os;
    return;
  end if;

  -- O valor da operação é o total da OS, já com desconto e acréscimo (art. 12).
  -- Cada item leva a sua parte, porque a redução é por item. Arredondar o
  -- acumulado, e não cada linha, faz a soma dos itens dar exatamente o total.
  --
  -- Só grava a linha que mudou: cada escrita em item dispara os totais da OS, e
  -- regravar tudo a cada item deixaria uma OS de 200 itens lenta.
  with itens as (
    select 1 as tipo, i.id, i.ordem, i.valor_total, p.classificacao_tributaria as codigo
      from public.os_produtos i left join public.produtos p on p.id = i.produto_id
     where i.os_id = p_os and i.situacao = 'ativo' and i.aprovacao <> 'recusado'
    union all
    select 2, i.id, i.ordem, i.valor_total, s.classificacao_tributaria
      from public.os_servicos i left join public.servicos s on s.id = i.servico_id
     where i.os_id = p_os and i.situacao = 'ativo' and i.aprovacao <> 'recusado'
  ), rateio as (
    select i.*, left(coalesce(i.codigo, '000'), 3) in ('400', '410') as sem_tributo,
           i.valor_total * v_total / nullif(sum(i.valor_total) over (), 0) as parte,
           v_tributos.ibs * (1 - coalesce(c.reducao_ibs, 0) / 100) / 100 as taxa_ibs,
           v_tributos.cbs * (1 - coalesce(c.reducao_cbs, 0) / 100) / 100 as taxa_cbs
      from itens i left join public.classificacoes_tributarias c on c.codigo = i.codigo
  ), acumulado as (
    select r.*,
           sum(case when r.sem_tributo then 0 else r.parte end) over w as ac_base,
           sum(r.parte * r.taxa_ibs) over w as ac_ibs,
           sum(r.parte * r.taxa_cbs) over w as ac_cbs
      from rateio r
    window w as (order by r.tipo, r.ordem, r.id)
  ), linha as (
    select a.tipo, a.id, a.codigo, a.valor_total,
           round(coalesce(a.ac_base, 0), 2) - lag(round(coalesce(a.ac_base, 0), 2), 1, 0::numeric) over v as base,
           round(coalesce(a.ac_ibs, 0), 2)  - lag(round(coalesce(a.ac_ibs, 0), 2), 1, 0::numeric) over v as ibs,
           round(coalesce(a.ac_cbs, 0), 2)  - lag(round(coalesce(a.ac_cbs, 0), 2), 1, 0::numeric) over v as cbs
      from acumulado a
    window v as (order by a.tipo, a.ordem, a.id)
  ), grava_produtos as (
    update public.os_produtos i
       set base_fiscal = l.base, valor_ibs = l.ibs, valor_cbs = l.cbs, classificacao_tributaria = l.codigo
      from linha l where l.tipo = 1 and l.id = i.id
       and (i.base_fiscal, i.valor_ibs, i.valor_cbs, i.classificacao_tributaria)
           is distinct from (l.base, l.ibs, l.cbs, l.codigo)
  ), grava_servicos as (
    update public.os_servicos i
       set base_fiscal = l.base, valor_ibs = l.ibs, valor_cbs = l.cbs, classificacao_tributaria = l.codigo
      from linha l where l.tipo = 2 and l.id = i.id
       and (i.base_fiscal, i.valor_ibs, i.valor_cbs, i.classificacao_tributaria)
           is distinct from (l.base, l.ibs, l.cbs, l.codigo)
  )
  select coalesce(sum(l.valor_total), 0), count(*) filter (where l.codigo is null),
         sum(l.base), sum(l.ibs), sum(l.cbs)
    into v_soma, v_sem, v_base, v_ibs, v_cbs
    from linha l;

  -- OS só com acréscimo, sem item de valor: não há em quem ratear, e a regra
  -- geral é a alíquota cheia sobre o total.
  if v_soma = 0 then
    v_base := v_total;
    v_ibs  := round(v_total * v_tributos.ibs / 100, 2);
    v_cbs  := round(v_total * v_tributos.cbs / 100, 2);
  end if;

  update public.ordens_servico
     set base_fiscal          = v_base,
         valor_ibs            = v_ibs,
         valor_cbs            = v_cbs,
         valor_com_tributos   = v_total + v_ibs + v_cbs,
         tributos_apurados_em = now(),
         tributos_situacao    = 'apurado',
         tributos_itens_sem_classificacao = v_sem
   where id = p_os;
end;
$$;

revoke execute on function public.calcular_tributos_os(uuid) from public, anon, authenticated;

/* ═══════════════════════════════════════════════ 5. quando recalcular */

-- Trocar a peça ou o serviço do item troca a classificação.
drop trigger if exists os_produtos_tributos on public.os_produtos;
create trigger os_produtos_tributos
  after insert or delete
     or update of quantidade, valor_unitario, desconto, situacao, aprovacao, produto_id
  on public.os_produtos
  for each row execute function public.tg_os_item_tributos();

drop trigger if exists os_servicos_tributos on public.os_servicos;
create trigger os_servicos_tributos
  after insert or delete
     or update of quantidade, valor_unitario, desconto, situacao, aprovacao, servico_id
  on public.os_servicos
  for each row execute function public.tg_os_item_tributos();

-- A data fiscal é a do encerramento, quando há. OS já paga e já apurada fica
-- como foi cobrada; a paga que nunca foi apurada entra na conta ao encerrar.
create or replace function public.tg_os_tributos_cabecalho()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.valor_total is distinct from old.valor_total
     or new.pago_em is null
     or new.tributos_apurados_em is null then
    perform public.calcular_tributos_os(new.id);
  end if;
  return new;
end;
$$;

revoke execute on function public.tg_os_tributos_cabecalho() from public, anon, authenticated;

-- O `when` é o que evita a volta sem fim: o cálculo só escreve colunas fiscais.
drop trigger if exists os_tributos_cabecalho on public.ordens_servico;
create trigger os_tributos_cabecalho
  after update on public.ordens_servico
  for each row
  when (new.valor_total is distinct from old.valor_total
        or new.encerrada_em is distinct from old.encerrada_em
        or new.aberta_em is distinct from old.aberta_em)
  execute function public.tg_os_tributos_cabecalho();

-- Mudou o regime: refaz as OS não pagas. A que já estava apurada antes de o
-- regime novo valer continua com o regime da época.
create or replace function public.tg_empresa_recalcula_os()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_os uuid;
begin
  for v_os in
    select o.id
      from public.ordens_servico o
     where o.pago_em is null
       and (new.regime_desde is null
            or o.tributos_apurados_em is null
            or (coalesce(o.encerrada_em, o.aberta_em) at time zone 'America/Sao_Paulo')::date >= new.regime_desde)
       and exists (
         select 1 from public.tributos_vigencia t
          where (coalesce(o.encerrada_em, o.aberta_em) at time zone 'America/Sao_Paulo')::date
                between t.vigencia_de and coalesce(t.vigencia_ate, 'infinity'::date))
  loop
    perform public.calcular_tributos_os(v_os);
  end loop;
  return null;
end;
$$;

revoke execute on function public.tg_empresa_recalcula_os() from public, anon, authenticated;

drop trigger if exists empresa_fiscal_recalcula_os on public.empresa_fiscal;
create trigger empresa_fiscal_recalcula_os
  after update on public.empresa_fiscal
  for each row
  when (new.regime is distinct from old.regime
        or new.regime_desde is distinct from old.regime_desde
        or new.ibs_cbs_por_fora_desde is distinct from old.ibs_cbs_por_fora_desde)
  execute function public.tg_empresa_recalcula_os();

-- Mudou a classificação no cadastro da peça ou do serviço.
create or replace function public.tg_cadastro_recalcula_os()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_os uuid;
begin
  for v_os in
    select distinct i.os_id
      from (
        select os_id from public.os_produtos where tg_table_name = 'produtos' and produto_id = new.id
        union all
        select os_id from public.os_servicos where tg_table_name = 'servicos' and servico_id = new.id
      ) i
      join public.ordens_servico o on o.id = i.os_id
     where o.pago_em is null
  loop
    perform public.calcular_tributos_os(v_os);
  end loop;
  return null;
end;
$$;

revoke execute on function public.tg_cadastro_recalcula_os() from public, anon, authenticated;

drop trigger if exists produtos_recalcula_os on public.produtos;
create trigger produtos_recalcula_os
  after update on public.produtos
  for each row
  when (new.cst is distinct from old.cst
        or new.classificacao_tributaria is distinct from old.classificacao_tributaria)
  execute function public.tg_cadastro_recalcula_os();

drop trigger if exists servicos_recalcula_os on public.servicos;
create trigger servicos_recalcula_os
  after update on public.servicos
  for each row
  when (new.cst is distinct from old.cst
        or new.classificacao_tributaria is distinct from old.classificacao_tributaria)
  execute function public.tg_cadastro_recalcula_os();

-- Mudou a regra de uma classificação.
create or replace function public.tg_classificacao_recalcula_os()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_codigos text[] := array[]::text[];
  v_os      uuid;
begin
  if tg_op <> 'INSERT' then v_codigos := v_codigos || old.codigo; end if;
  if tg_op <> 'DELETE' then v_codigos := v_codigos || new.codigo; end if;

  for v_os in
    select distinct i.os_id
      from (
        select x.os_id from public.os_produtos x join public.produtos p on p.id = x.produto_id
         where p.classificacao_tributaria = any (v_codigos)
        union all
        select x.os_id from public.os_servicos x join public.servicos s on s.id = x.servico_id
         where s.classificacao_tributaria = any (v_codigos)
      ) i
      join public.ordens_servico o on o.id = i.os_id
     where o.pago_em is null
  loop
    perform public.calcular_tributos_os(v_os);
  end loop;
  return null;
end;
$$;

revoke execute on function public.tg_classificacao_recalcula_os() from public, anon, authenticated;

drop trigger if exists classificacoes_recalcula_os on public.classificacoes_tributarias;
create trigger classificacoes_recalcula_os
  after insert or delete or update of codigo, reducao_ibs, reducao_cbs
  on public.classificacoes_tributarias
  for each row execute function public.tg_classificacao_recalcula_os();

/* ═══════════════════════════════════════════════ 6. pendências */

create or replace function public.fiscal_pendencias()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.tem_permissao('fiscal', 'visualizar') then
    raise exception 'Sem permissão para ver as pendências fiscais.' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'empresa_sem_cnpj',      (select count(*) from public.empresa_fiscal where cnpj is null),
    'empresa_sem_regime',    (select count(*) from public.empresa_fiscal where regime is null),
    'clientes_ativos',       (select count(*) from public.clientes where situacao = 'ativo'),
    'clientes_sem_regime',   (select count(*) from public.clientes where situacao = 'ativo' and regime_tributario is null),
    'produtos_ativos',       (select count(*) from public.produtos where situacao = 'ativo'),
    'produtos_sem_ncm',      (select count(*) from public.produtos where situacao = 'ativo' and nullif(trim(ncm), '') is null),
    'produtos_sem_cst',      (select count(*) from public.produtos where situacao = 'ativo' and cst is null),
    'produtos_sem_cclass',   (select count(*) from public.produtos where situacao = 'ativo' and classificacao_tributaria is null),
    'servicos_ativos',       (select count(*) from public.servicos where situacao = 'ativo'),
    'servicos_sem_codigo',   (select count(*) from public.servicos where situacao = 'ativo' and codigo_servico is null),
    'servicos_sem_cst',      (select count(*) from public.servicos where situacao = 'ativo' and cst is null),
    'servicos_sem_cclass',   (select count(*) from public.servicos where situacao = 'ativo' and classificacao_tributaria is null),
    'classificacoes_sem_regra', coalesce((
      select jsonb_agg(x.codigo order by x.codigo)
        from (
          select classificacao_tributaria as codigo from public.produtos where situacao = 'ativo'
          union
          select classificacao_tributaria from public.servicos where situacao = 'ativo'
        ) x
       where x.codigo is not null
         and not exists (select 1 from public.classificacoes_tributarias c where c.codigo = x.codigo)
    ), '[]'::jsonb)
  );
end;
$$;

revoke execute on function public.fiscal_pendencias() from public, anon;
grant execute on function public.fiscal_pendencias() to authenticated;
