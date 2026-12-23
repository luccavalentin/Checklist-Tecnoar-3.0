-- App SOS nas lojas (Play Store e App Store): o que elas exigem do banco.
--
-- 1. `push_inscricoes` aceita o aparelho com o app instalado pela loja. No
--    navegador a inscrição tem endereço e duas chaves; no app nativo é um
--    código só, do Firebase (Android) ou da Apple (iPhone). O código fica em
--    `endpoint` e `plataforma` diz por onde enviar.
-- 2. Permissão da pessoa antes de a Tecno IA mandar algo ao provedor de IA
--    (Apple, diretriz 5.1.2). Trocou o provedor, pergunta de novo.
-- 3. Denúncia de resposta da Tecno IA, dentro do app (Google, conteúdo gerado
--    por IA). A central é avisada e resolve em Configurações SOS.
--
-- Só soma: nada do que existe muda de sentido. Pode rodar duas vezes.

begin;

-- ============================================================== 1. aparelhos
alter table public.push_inscricoes
  add column if not exists plataforma text not null default 'web';
alter table public.push_inscricoes alter column p256dh drop not null;
alter table public.push_inscricoes alter column auth drop not null;

alter table public.push_inscricoes drop constraint if exists push_inscricoes_plataforma_ck;
alter table public.push_inscricoes add constraint push_inscricoes_plataforma_ck check (
  (plataforma = 'web' and p256dh is not null and auth is not null)
  or plataforma in ('android', 'ios')
);

comment on column public.push_inscricoes.plataforma is
  'web = navegador (endpoint + chaves); android = código do Firebase; ios = código da Apple.';

-- O código é do aparelho, não da pessoa: quando outra conta entra no mesmo
-- celular, ele passa para ela. Pela RLS um upsert comum falharia aqui, porque a
-- linha ainda é da conta anterior.
create or replace function public.push_registrar_aparelho(p_token text, p_plataforma text, p_agente text default null)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid   uuid := auth.uid();
  v_token text := btrim(coalesce(p_token, ''));
begin
  if v_uid is null then raise exception 'Entre na sua conta para receber avisos.'; end if;
  if p_plataforma is null or p_plataforma not in ('android', 'ios') then raise exception 'Plataforma inválida.'; end if;
  if length(v_token) < 32 or length(v_token) > 4096 then raise exception 'Código do aparelho inválido.'; end if;

  insert into public.push_inscricoes (usuario_id, endpoint, plataforma, agente)
  values (v_uid, v_token, p_plataforma, left(p_agente, 200))
  on conflict (endpoint) do update
    set usuario_id = excluded.usuario_id, plataforma = excluded.plataforma, agente = excluded.agente,
        p256dh = null, auth = null, updated_at = now()
    where push_inscricoes.plataforma <> 'web';
end;
$$;

-- Ao sair da conta, o celular deixa de receber os avisos dela.
create or replace function public.push_esquecer_aparelho(p_token text)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  delete from public.push_inscricoes
  where endpoint = btrim(coalesce(p_token, '')) and usuario_id = auth.uid() and plataforma <> 'web'
$$;

-- ============================================================== 2. permissão da IA
create table if not exists public.sos_ia_permissoes (
  usuario_id    uuid primary key references auth.users(id) on delete cascade,
  provedor      text not null,
  permitido_em  timestamptz not null default now()
);
alter table public.sos_ia_permissoes enable row level security;
drop policy if exists sos_ia_permissoes_ler on public.sos_ia_permissoes;
create policy sos_ia_permissoes_ler on public.sos_ia_permissoes
  for select to authenticated using (usuario_id = (select auth.uid()));

create or replace function public.sos_ia_permissao()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'provedor', c.ia_provedor,
    'permitida', coalesce(p.provedor = c.ia_provedor, false),
    'permitido_em', case when p.provedor = c.ia_provedor then p.permitido_em end)
  from public.sos_config c
  left join public.sos_ia_permissoes p on p.usuario_id = auth.uid()
  where c.singleton and auth.uid() is not null
$$;

create or replace function public.sos_ia_permitir(p_permitir boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Entre na sua conta.'; end if;
  if p_permitir then
    insert into public.sos_ia_permissoes (usuario_id, provedor)
    select v_uid, c.ia_provedor from public.sos_config c where c.singleton
    on conflict (usuario_id) do update set provedor = excluded.provedor, permitido_em = now();
  else
    delete from public.sos_ia_permissoes where usuario_id = v_uid;
  end if;
  return public.sos_ia_permissao();
end;
$$;

-- ============================================================== 3. denúncias
create table if not exists public.sos_ia_denuncias (
  id            uuid primary key default gen_random_uuid(),
  usuario_id    uuid not null references auth.users(id) on delete cascade,
  motivo        text not null check (motivo in ('errada', 'perigosa', 'ofensiva', 'outro')),
  resposta      text not null check (length(resposta) between 1 and 4000),
  detalhe       text check (length(detalhe) <= 500),
  created_at    timestamptz not null default now(),
  resolvida_em  timestamptz,
  resolvida_por uuid references auth.users(id) on delete set null
);
create index if not exists sos_ia_denuncias_abertas on public.sos_ia_denuncias (created_at desc) where resolvida_em is null;
create index if not exists sos_ia_denuncias_usuario on public.sos_ia_denuncias (usuario_id, created_at desc);
alter table public.sos_ia_denuncias enable row level security;
drop policy if exists sos_ia_denuncias_ler on public.sos_ia_denuncias;
create policy sos_ia_denuncias_ler on public.sos_ia_denuncias
  for select to authenticated using ((select public.tem_permissao('sos', 'configurar')));

create or replace function public.sos_ia_denunciar(p_resposta text, p_motivo text, p_detalhe text default null)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid      uuid := auth.uid();
  v_resposta text := left(btrim(coalesce(p_resposta, '')), 4000);
  v_central  uuid;
begin
  if v_uid is null then raise exception 'Entre na sua conta para denunciar.'; end if;
  if v_resposta = '' then raise exception 'Resposta não informada.'; end if;
  if p_motivo is null or p_motivo not in ('errada', 'perigosa', 'ofensiva', 'outro') then raise exception 'Escolha o motivo.'; end if;
  -- Trava de abuso: sem ela, um aparelho enche a central de avisos.
  if (select count(*) from public.sos_ia_denuncias where usuario_id = v_uid and created_at > now() - interval '24 hours') >= 20 then
    raise exception 'Você já enviou muitas denúncias hoje. Fale com a Tecnoar pelo telefone.';
  end if;

  insert into public.sos_ia_denuncias (usuario_id, motivo, resposta, detalhe)
  values (v_uid, p_motivo, v_resposta, nullif(left(btrim(coalesce(p_detalhe, '')), 500), ''));

  for v_central in select public.sos_usuarios_central() loop
    perform public.sos_notificar(v_central, 'Resposta da Tecno IA denunciada',
      case p_motivo when 'errada' then 'Motivo: informação errada.' when 'perigosa' then 'Motivo: orientação perigosa.'
                    when 'ofensiva' then 'Motivo: conteúdo ofensivo.' else 'Veja o que a pessoa escreveu.' end,
      '/sos/configuracoes');
  end loop;
end;
$$;

create or replace function public.sos_ia_denuncia_resolver(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.tem_permissao('sos', 'configurar') then raise exception 'Seu perfil não permite configurar o SOS.'; end if;
  update public.sos_ia_denuncias set resolvida_em = now(), resolvida_por = auth.uid() where id = p_id and resolvida_em is null;
end;
$$;

-- ============================================================== acesso
-- As tabelas novas só se escrevem pelas funções acima.
revoke all on public.sos_ia_permissoes, public.sos_ia_denuncias from anon, authenticated;
grant select on public.sos_ia_permissoes, public.sos_ia_denuncias to authenticated;
grant all on public.sos_ia_permissoes, public.sos_ia_denuncias to service_role;

revoke execute on function
  public.push_registrar_aparelho(text, text, text), public.push_esquecer_aparelho(text),
  public.sos_ia_permissao(), public.sos_ia_permitir(boolean),
  public.sos_ia_denunciar(text, text, text), public.sos_ia_denuncia_resolver(uuid)
  from public, anon;
grant execute on function
  public.push_registrar_aparelho(text, text, text), public.push_esquecer_aparelho(text),
  public.sos_ia_permissao(), public.sos_ia_permitir(boolean),
  public.sos_ia_denunciar(text, text, text), public.sos_ia_denuncia_resolver(uuid)
  to authenticated, service_role;

commit;
