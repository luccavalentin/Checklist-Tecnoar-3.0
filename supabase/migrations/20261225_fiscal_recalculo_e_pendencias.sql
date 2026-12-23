-- Checklist Tecnoar — reforma tributária, segunda parte. Idempotente.
--
-- 1. ALÍQUOTA NOVA RECALCULA AS OS EM ABERTO
--
-- O Senado fixa a CBS de cada ano depois que o ano já começou a ser vendido
-- (a de 2028 ainda não saiu). Quando a linha for preenchida, as OS daquele
-- período que ainda não foram pagas passam a ser apuradas na hora. OS paga
-- não muda: o que foi cobrado do cliente fica como foi cobrado.
--
-- 2. O QUE FALTA PREENCHER
--
-- `fiscal_pendencias()` conta o que ainda está em branco nos cadastros, para a
-- Tecnoar saber o que pedir à contabilidade. Conta tudo, não só o que a pessoa
-- enxerga nas listas: é um retrato do cadastro, liberado a quem tem
-- `fiscal:visualizar`, e devolve só números.

/* ═══════════════════════════════════════════════ 1. recálculo */

create or replace function public.tg_vigencia_recalcula_os()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_de  date;
  v_ate date;
  v_os  uuid;
begin
  -- A faixa afetada cobre a linha antiga e a nova: mudar o início de uma
  -- vigência também mexe nas OS que saíram dela.
  v_de  := least(coalesce(new.vigencia_de, old.vigencia_de), coalesce(old.vigencia_de, new.vigencia_de));
  v_ate := greatest(coalesce(new.vigencia_ate, 'infinity'::date), coalesce(old.vigencia_ate, new.vigencia_ate, 'infinity'::date));

  for v_os in
    select o.id
      from public.ordens_servico o
     where o.pago_em is null
       and (coalesce(o.encerrada_em, o.aberta_em) at time zone 'America/Sao_Paulo')::date between v_de and v_ate
  loop
    perform public.calcular_tributos_os(v_os);
  end loop;

  return null;
end;
$$;

revoke execute on function public.tg_vigencia_recalcula_os() from public, anon, authenticated;

drop trigger if exists tributos_vigencia_recalcula_os on public.tributos_vigencia;
create trigger tributos_vigencia_recalcula_os
  after insert or delete or update of vigencia_de, vigencia_ate, ibs, cbs
  on public.tributos_vigencia
  for each row execute function public.tg_vigencia_recalcula_os();

/* ═══════════════════════════════════════════════ 2. pendências */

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
    'servicos_sem_cclass',   (select count(*) from public.servicos where situacao = 'ativo' and classificacao_tributaria is null)
  );
end;
$$;

comment on function public.fiscal_pendencias() is
  'Quantos cadastros ativos ainda estão sem dado fiscal. Só números; exige fiscal:visualizar.';

revoke execute on function public.fiscal_pendencias() from public, anon;
grant execute on function public.fiscal_pendencias() to authenticated;
