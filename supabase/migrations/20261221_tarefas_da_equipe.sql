-- Checklist Tecnoar — Kanban de tarefas da equipe, dentro do sistema.
-- Idempotente.
--
-- O QUE É
--
-- O quadro de demandas nasceu como sistema separado (tecnoar-demandas), com
-- login e banco próprios. Passa a ser um módulo do Checklist: as pessoas são os
-- `usuarios` daqui, o acesso é o mesmo `perfil_permissoes`, e o aviso cai no
-- mesmo sino (e no mesmo push) de todo o resto.
--
-- QUEM PODE O QUÊ — recurso `tarefas`
--
--   visualizar  abre o módulo e enxerga o quadro inteiro. É o objetivo dele:
--               a equipe vê o que cada um está fazendo.
--   criar       inclui atividade própria e passa demanda para um colega.
--   aprovar     é a gestão: painel, visto, cobrança, prazo, prorrogação,
--               edição e atividades fixas de qualquer setor.
--   configurar  cria setores e diz quem é de qual setor e quem lidera.
--
-- Líder de setor tem os poderes de `aprovar` só nos setores que lidera
-- (`tarefas_equipe.lidera`).
--
-- REGRA CENTRAL DO PRAZO (pedido da gestão em 26/10/2026)
--
-- Quem incluiu a atividade ajusta o prazo sozinho. Atividade passada por outra
-- pessoa só muda de prazo com prorrogação aprovada. Tudo fica no histórico.
--
-- ESCRITA
--
-- As tabelas só têm política de leitura. Toda mudança passa pelas funções
-- `tarefas_*`, que aplicam as mesmas regras de src/paginas/tarefas/regras.ts.

/* ═══════════════════════════════════════════════ 1. recurso e concessões */

insert into public.recursos (chave, nome, grupo, acoes, ordem) values
  ('tarefas', 'Tarefas da equipe', 'Operação',
   '{visualizar,criar,aprovar,configurar}'::public.acao_permissao[], 235)
on conflict (chave) do nothing;

insert into public.perfil_permissoes (perfil_id, recurso, acao)
select p.id, 'tarefas', a.acao
from public.perfis_acesso p
cross join unnest(array['visualizar', 'criar', 'aprovar', 'configurar']::public.acao_permissao[]) as a(acao)
where p.nome in ('Administrador', 'Gestão')
on conflict do nothing;

-- Só os perfis da casa. Perfil criado à mão (parceiro do SOS, por exemplo) não
-- ganha acesso ao quadro interno sem alguém decidir.
insert into public.perfil_permissoes (perfil_id, recurso, acao)
select p.id, 'tarefas', a.acao
from public.perfis_acesso p
cross join unnest(array['visualizar', 'criar']::public.acao_permissao[]) as a(acao)
where p.nome in ('Operação Mecânica', 'Recepção', 'Financeiro')
on conflict do nothing;

/* ═══════════════════════════════════════════════════════════ 2. tabelas */

create table if not exists public.tarefas_setores (
  id         uuid primary key default gen_random_uuid(),
  nome       text not null check (length(trim(nome)) > 0),
  cor        text not null default '#00a8e8' check (cor ~ '^#[0-9a-fA-F]{6}$'),
  ordem      int not null default 0,
  ativo      boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists tarefas_setores_nome_uk on public.tarefas_setores (lower(nome));

-- Setor de cada pessoa e os setores que ela lidera. Quem não tem linha aqui
-- usa o módulo do mesmo jeito, só aparece como "sem setor".
create table if not exists public.tarefas_equipe (
  usuario_id uuid primary key references public.usuarios (id) on delete cascade,
  setor_id   uuid references public.tarefas_setores (id) on delete set null,
  lidera     uuid[] not null default '{}',
  updated_at timestamptz not null default now()
);

create table if not exists public.tarefas_rotinas (
  id             uuid primary key default gen_random_uuid(),
  titulo         text not null check (length(trim(titulo)) > 1),
  descricao      text,
  setor_id       uuid references public.tarefas_setores (id) on delete set null,
  responsavel_id uuid not null references public.usuarios (id) on delete cascade,
  criado_por     uuid references public.usuarios (id) on delete set null,
  frequencia     text not null check (frequencia in ('diaria', 'semanal', 'mensal', 'anual')),
  dias_semana    int[] not null default '{}',
  dia_mes        int check (dia_mes between 1 and 31),
  mes            int check (mes between 1 and 12),
  prioridade     text not null default 'normal' check (prioridade in ('baixa', 'normal', 'alta', 'urgente')),
  ativa          boolean not null default true,
  inicio         date not null default (now() at time zone 'America/Sao_Paulo')::date,
  created_at     timestamptz not null default now()
);

create table if not exists public.tarefas (
  id             uuid primary key default gen_random_uuid(),
  numero         bigint generated always as identity unique,
  titulo         text not null check (length(trim(titulo)) > 1),
  descricao      text,
  setor_id       uuid references public.tarefas_setores (id) on delete set null,
  responsavel_id uuid references public.usuarios (id) on delete set null,
  criado_por     uuid references public.usuarios (id) on delete set null,
  -- demanda: passada por outra pessoa · propria: a pessoa incluiu para si · rotina: fixa
  origem         text not null check (origem in ('demanda', 'propria', 'rotina')),
  rotina_id      uuid references public.tarefas_rotinas (id) on delete set null,
  status         text not null default 'a_fazer' check (status in ('a_fazer', 'fazendo', 'aguardando', 'entregue', 'concluida')),
  prioridade     text not null default 'normal' check (prioridade in ('baixa', 'normal', 'alta', 'urgente')),
  prazo          date,
  prazo_original date,
  concluida_em   timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
-- Uma ocorrência por dia por atividade fixa: a geração roda quantas vezes quiser.
create unique index if not exists tarefas_rotina_dia_uk on public.tarefas (rotina_id, prazo_original) where rotina_id is not null;
create index if not exists tarefas_responsavel_ix on public.tarefas (responsavel_id) where status <> 'concluida';
create index if not exists tarefas_criado_por_ix on public.tarefas (criado_por);
create index if not exists tarefas_setor_ix on public.tarefas (setor_id);
create index if not exists tarefas_status_ix on public.tarefas (status, concluida_em);

create table if not exists public.tarefas_eventos (
  id         uuid primary key default gen_random_uuid(),
  tarefa_id  uuid not null references public.tarefas (id) on delete cascade,
  autor_id   uuid references public.usuarios (id) on delete set null,
  tipo       text not null,
  texto      text,
  dados      jsonb,
  -- clock_timestamp, e não now(): dois eventos da mesma transação precisam
  -- aparecer no histórico na ordem em que aconteceram.
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists tarefas_eventos_tarefa_ix on public.tarefas_eventos (tarefa_id, created_at);

create table if not exists public.tarefas_vistos (
  tarefa_id  uuid not null references public.tarefas (id) on delete cascade,
  usuario_id uuid not null references public.usuarios (id) on delete cascade,
  visto_em   timestamptz not null default now(),
  primary key (tarefa_id, usuario_id)
);

create table if not exists public.tarefas_prorrogacoes (
  id             uuid primary key default gen_random_uuid(),
  tarefa_id      uuid not null references public.tarefas (id) on delete cascade,
  solicitante_id uuid references public.usuarios (id) on delete set null,
  prazo_atual    date,
  prazo_novo     date not null,
  motivo         text not null,
  status         text not null default 'pendente' check (status in ('pendente', 'aprovada', 'recusada')),
  decidido_por   uuid references public.usuarios (id) on delete set null,
  decidido_em    timestamptz,
  resposta       text,
  created_at     timestamptz not null default now()
);
create unique index if not exists tarefas_prorrogacao_pendente_uk on public.tarefas_prorrogacoes (tarefa_id) where status = 'pendente';

/* ══════════════════════════════════════════════════════════ 3. permissão */

create schema if not exists privado;

-- `tem_permissao` responde só por quem está logado. Aqui é preciso perguntar
-- por OUTRA pessoa: quem pode receber tarefa, quem precisa ser avisado. A
-- ordem é a mesma de lá: conta ativa, administrador, exceção, perfil.
create or replace function privado.usuario_tem_permissao(p_usuario uuid, p_recurso text, p_acao public.acao_permissao)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((
    select u.situacao = 'ativo' and (
      u.is_admin or coalesce(
        (select up.concedida from usuario_permissoes up
          where up.usuario_id = u.id and up.recurso = p_recurso and up.acao = p_acao),
        exists (select 1 from perfil_permissoes pp
          where pp.perfil_id = u.perfil_id and pp.recurso = p_recurso and pp.acao = p_acao)))
    from usuarios u where u.id = p_usuario), false)
$$;

/** A pessoa gere as atividades deste setor? Gestão em todos; líder nos seus. */
create or replace function privado.tarefas_gere(p_usuario uuid, p_setor uuid)
returns boolean language sql stable security definer set search_path = public, privado, pg_temp as $$
  select privado.usuario_tem_permissao(p_usuario, 'tarefas', 'aprovar')
      or (p_setor is not null
          and privado.usuario_tem_permissao(p_usuario, 'tarefas', 'visualizar')
          and exists (select 1 from tarefas_equipe e where e.usuario_id = p_usuario and p_setor = any (e.lidera)))
$$;

create or replace function privado.tarefas_exigir(p_ok boolean, p_msg text)
returns void language plpgsql immutable set search_path = pg_temp as $$
begin
  if not coalesce(p_ok, false) then raise exception '%', p_msg using errcode = 'P0001'; end if;
end $$;

/** Quem está chamando, já conferido para a ação pedida. */
create or replace function privado.tarefas_eu(p_acao public.acao_permissao default 'visualizar')
returns uuid language plpgsql stable security definer set search_path = public, privado, pg_temp as $$
begin
  perform privado.tarefas_exigir(auth.uid() is not null, 'Entre com a sua conta.');
  perform privado.tarefas_exigir(privado.usuario_tem_permissao(auth.uid(), 'tarefas', p_acao),
    'Seu perfil não permite esta ação nas tarefas.');
  return auth.uid();
end $$;

/** Lê a atividade travando a linha: duas pessoas não decidem a mesma coisa. */
create or replace function privado.tarefas_travar(p_id uuid)
returns public.tarefas language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare t public.tarefas;
begin
  select * into t from tarefas where id = p_id for update;
  perform privado.tarefas_exigir(t.id is not null, 'Atividade não encontrada.');
  return t;
end $$;

/** Conclui sem ok de ninguém: atividade própria ou fixa. */
create or replace function privado.tarefas_sem_ok(t public.tarefas)
returns boolean language sql immutable set search_path = pg_temp as $$ select t.origem in ('propria', 'rotina') $$;

/** Registra no histórico, marca a movimentação e conta como visto da gestão. */
create or replace function privado.tarefas_registrar(p_tarefa uuid, p_autor uuid, p_tipo text, p_texto text default null, p_dados jsonb default null)
returns void language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare v_agora timestamptz := clock_timestamp(); v_setor uuid;
begin
  insert into tarefas_eventos (tarefa_id, autor_id, tipo, texto, dados)
  values (p_tarefa, p_autor, p_tipo, nullif(trim(p_texto), ''), p_dados);
  update tarefas set updated_at = v_agora where id = p_tarefa returning setor_id into v_setor;
  if p_autor is not null and privado.tarefas_gere(p_autor, v_setor) then
    insert into tarefas_vistos (tarefa_id, usuario_id, visto_em) values (p_tarefa, p_autor, v_agora)
    on conflict (tarefa_id, usuario_id) do update set visto_em = excluded.visto_em;
  end if;
end $$;

/* ═════════════════════════════════════════════════════════════ 4. avisos */

-- Usa o sino do sistema. O push do aparelho já escuta `notificacoes`.
create or replace function public.tg_tarefas_avisar()
returns trigger language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare t public.tarefas; v_autor text; v_titulo text; v_para uuid[] := '{}';
begin
  select * into t from tarefas where id = new.tarefa_id;
  if t.id is null then return new; end if;
  select split_part(trim(nome_completo), ' ', 1) into v_autor from usuarios where id = new.autor_id;
  v_autor := coalesce(nullif(v_autor, ''), 'Alguém');

  case new.tipo
    when 'criada' then
      if t.origem = 'demanda' then v_para := array[t.responsavel_id]; v_titulo := v_autor || ' passou uma demanda para você'; end if;
    when 'cobranca' then v_para := array[t.responsavel_id]; v_titulo := v_autor || ' cobrou uma atividade sua';
    when 'comentario' then v_para := array[t.responsavel_id, t.criado_por]; v_titulo := v_autor || ' comentou em uma atividade';
    when 'retorno' then v_para := array[t.criado_por]; v_titulo := v_autor || ' entregou e espera o seu ok';
    when 'devolvida' then v_para := array[t.responsavel_id]; v_titulo := v_autor || ' devolveu para ajuste';
    when 'confirmada' then v_para := array[t.responsavel_id, t.criado_por]; v_titulo := v_autor || ' concluiu uma atividade';
    when 'prorrogacao_pedida' then
      v_para := array[t.criado_por] || array(select u.id from usuarios u where u.situacao = 'ativo' and privado.tarefas_gere(u.id, t.setor_id));
      v_titulo := v_autor || ' pediu mais prazo';
    when 'prorrogacao_aprovada' then v_para := array[t.responsavel_id]; v_titulo := v_autor || ' aprovou o novo prazo';
    when 'prorrogacao_recusada' then v_para := array[t.responsavel_id]; v_titulo := v_autor || ' recusou a prorrogação';
    when 'prazo' then v_para := array[t.responsavel_id]; v_titulo := v_autor || ' mudou o prazo de uma atividade sua';
    when 'responsavel' then v_para := array[t.responsavel_id]; v_titulo := v_autor || ' passou uma atividade para você';
    else return new; -- status e visto ficam no histórico, sem encher o sino
  end case;

  insert into notificacoes (usuario_id, tipo, titulo, mensagem, link)
  select distinct x, 'sistema'::tipo_notificacao, v_titulo,
         '#' || t.numero || ' ' || t.titulo || coalesce(': ' || left(new.texto, 140), ''),
         '/tarefas?tarefa=' || t.id
  from unnest(v_para) x
  where x is not null and x is distinct from new.autor_id
    and privado.usuario_tem_permissao(x, 'tarefas', 'visualizar');
  return new;
exception when others then
  -- Aviso que falha não pode desfazer o trabalho de quem moveu a atividade.
  raise warning 'aviso de tarefa não enviado: %', sqlerrm;
  return new;
end $$;

drop trigger if exists tarefas_eventos_avisar on public.tarefas_eventos;
create trigger tarefas_eventos_avisar after insert on public.tarefas_eventos
  for each row execute function public.tg_tarefas_avisar();

/* ════════════════════════════════════════════════════════ 5. atividades */

/** Pessoas do quadro. `usuarios` só é legível por quem administra contas. */
create or replace function public.tarefas_pessoas()
returns table (id uuid, nome text, funcao text, setor_id uuid, lidera uuid[], gestao boolean, ativa boolean)
language plpgsql stable security definer set search_path = public, privado, pg_temp as $$
begin
  perform privado.tarefas_eu();
  return query
    select u.id, u.nome_completo, f.nome, e.setor_id, coalesce(e.lidera, '{}'::uuid[]),
           privado.usuario_tem_permissao(u.id, 'tarefas', 'aprovar'),
           privado.usuario_tem_permissao(u.id, 'tarefas', 'visualizar')
    from usuarios u
    left join funcoes f on f.id = u.funcao_id
    left join tarefas_equipe e on e.usuario_id = u.id
    where privado.usuario_tem_permissao(u.id, 'tarefas', 'visualizar')
       -- quem perdeu o acesso continua com nome nas atividades antigas
       or exists (select 1 from tarefas t where t.responsavel_id = u.id or t.criado_por = u.id)
    order by u.nome_completo;
end $$;

create or replace function public.tarefas_criar(p_titulo text, p_descricao text, p_responsavel uuid, p_prazo date, p_prioridade text default 'normal')
returns uuid language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare v_eu uuid := privado.tarefas_eu('criar'); v_novo uuid;
begin
  perform privado.tarefas_exigir(length(trim(coalesce(p_titulo, ''))) > 1, 'Dê um título para a atividade.');
  perform privado.tarefas_exigir(privado.usuario_tem_permissao(p_responsavel, 'tarefas', 'visualizar'), 'Escolha um responsável com acesso às tarefas.');
  insert into tarefas (titulo, descricao, setor_id, responsavel_id, criado_por, origem, prioridade, prazo, prazo_original)
  values (trim(p_titulo), nullif(trim(p_descricao), ''),
          (select e.setor_id from tarefas_equipe e where e.usuario_id = p_responsavel),
          p_responsavel, v_eu, case when p_responsavel = v_eu then 'propria' else 'demanda' end,
          coalesce(p_prioridade, 'normal'), p_prazo, p_prazo)
  returning id into v_novo;
  perform privado.tarefas_registrar(v_novo, v_eu, 'criada');
  return v_novo;
end $$;

create or replace function public.tarefas_editar(p_id uuid, p_titulo text, p_descricao text, p_prioridade text, p_responsavel uuid)
returns void language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare v_eu uuid := privado.tarefas_eu(); t public.tarefas := privado.tarefas_travar(p_id);
begin
  perform privado.tarefas_exigir(t.status <> 'concluida' and (v_eu = t.criado_por or privado.tarefas_gere(v_eu, t.setor_id)),
    'Só quem pediu ou a gestão edita esta atividade.');
  perform privado.tarefas_exigir(length(trim(coalesce(p_titulo, ''))) > 1, 'Dê um título para a atividade.');
  update tarefas set titulo = trim(p_titulo), descricao = nullif(trim(p_descricao), ''),
    prioridade = coalesce(p_prioridade, prioridade), updated_at = clock_timestamp() where id = t.id;
  if p_responsavel is distinct from t.responsavel_id then
    perform privado.tarefas_exigir(privado.usuario_tem_permissao(p_responsavel, 'tarefas', 'visualizar'), 'Escolha um responsável com acesso às tarefas.');
    update tarefas set responsavel_id = p_responsavel,
      setor_id = coalesce((select e.setor_id from tarefas_equipe e where e.usuario_id = p_responsavel), setor_id),
      origem = case when origem = 'rotina' then 'rotina' when criado_por = p_responsavel then 'propria' else 'demanda' end,
      -- entrega feita por outra pessoa não vale para quem acabou de receber
      status = case when status = 'entregue' then 'a_fazer' else status end
    where id = t.id;
    -- o pedido de prazo era de quem saiu
    update tarefas_prorrogacoes set status = 'recusada', decidido_por = v_eu, decidido_em = now(), resposta = 'Atividade passada para outra pessoa.'
    where tarefa_id = t.id and status = 'pendente';
    perform privado.tarefas_registrar(t.id, v_eu, 'responsavel', null, jsonb_build_object('de', t.responsavel_id, 'para', p_responsavel));
  end if;
end $$;

create or replace function public.tarefas_mover(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare v_eu uuid := privado.tarefas_eu(); t public.tarefas := privado.tarefas_travar(p_id);
begin
  perform privado.tarefas_exigir(p_status in ('a_fazer', 'fazendo', 'aguardando'), 'Use Entregar ou Concluir para encerrar.');
  perform privado.tarefas_exigir(t.status <> 'concluida' and (v_eu = t.responsavel_id or privado.tarefas_gere(v_eu, t.setor_id)),
    'Só o responsável ou a gestão move esta atividade.');
  if t.status = p_status then return; end if;
  update tarefas set status = p_status where id = t.id;
  perform privado.tarefas_registrar(t.id, v_eu, 'status', null, jsonb_build_object('de', t.status, 'para', p_status));
end $$;

/** O responsável por uma demanda conta o que fez; quem pediu dá o ok depois. */
create or replace function public.tarefas_entregar(p_id uuid, p_retorno text)
returns void language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare v_eu uuid := privado.tarefas_eu(); t public.tarefas := privado.tarefas_travar(p_id);
begin
  perform privado.tarefas_exigir(t.status not in ('concluida', 'entregue') and v_eu = t.responsavel_id and not privado.tarefas_sem_ok(t),
    'Só o responsável entrega esta atividade.');
  perform privado.tarefas_exigir(length(trim(coalesce(p_retorno, ''))) > 1, 'Conte o que foi feito.');
  update tarefas set status = 'entregue' where id = t.id;
  perform privado.tarefas_registrar(t.id, v_eu, 'retorno', p_retorno);
end $$;

/**
 * Encerra. Própria e fixa: o responsável ou a gestão. Demanda: só quem pediu ou
 * a gestão. Dar o ok numa entrega é este mesmo caminho.
 */
create or replace function public.tarefas_concluir(p_id uuid, p_texto text default null)
returns void language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare v_eu uuid := privado.tarefas_eu(); t public.tarefas := privado.tarefas_travar(p_id);
begin
  perform privado.tarefas_exigir(t.status <> 'concluida', 'Esta atividade já foi concluída.');
  perform privado.tarefas_exigir(
    privado.tarefas_gere(v_eu, t.setor_id)
    or (privado.tarefas_sem_ok(t) and v_eu = t.responsavel_id)
    or (not privado.tarefas_sem_ok(t) and v_eu = t.criado_por),
    'Esta atividade precisa do ok de quem pediu.');
  update tarefas set status = 'concluida', concluida_em = now() where id = t.id;
  perform privado.tarefas_registrar(t.id, v_eu, 'confirmada', p_texto);
end $$;

create or replace function public.tarefas_devolver(p_id uuid, p_motivo text)
returns void language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare v_eu uuid := privado.tarefas_eu(); t public.tarefas := privado.tarefas_travar(p_id);
begin
  perform privado.tarefas_exigir(t.status = 'entregue' and (v_eu = t.criado_por or privado.tarefas_gere(v_eu, t.setor_id)),
    'Só quem pediu ou a gestão devolve.');
  perform privado.tarefas_exigir(length(trim(coalesce(p_motivo, ''))) > 1, 'Diga o que falta.');
  update tarefas set status = 'fazendo' where id = t.id;
  perform privado.tarefas_registrar(t.id, v_eu, 'devolvida', p_motivo);
end $$;

create or replace function public.tarefas_comentar(p_id uuid, p_texto text, p_cobranca boolean default false)
returns void language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare v_eu uuid := privado.tarefas_eu(); t public.tarefas := privado.tarefas_travar(p_id);
begin
  perform privado.tarefas_exigir(length(trim(coalesce(p_texto, ''))) > 0, 'Escreva a mensagem.');
  if p_cobranca then
    perform privado.tarefas_exigir(t.status <> 'concluida' and v_eu is distinct from t.responsavel_id
      and (v_eu = t.criado_por or privado.tarefas_gere(v_eu, t.setor_id)), 'Só quem pediu ou a gestão cobra.');
  end if;
  perform privado.tarefas_registrar(t.id, v_eu, case when p_cobranca then 'cobranca' else 'comentario' end, p_texto);
end $$;

/* ─────────────────────────────────────────────────────────────── prazo */

create or replace function public.tarefas_alterar_prazo(p_id uuid, p_prazo date, p_motivo text default null)
returns void language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare v_eu uuid := privado.tarefas_eu(); t public.tarefas := privado.tarefas_travar(p_id);
begin
  perform privado.tarefas_exigir(t.status <> 'concluida' and (v_eu = t.criado_por or privado.tarefas_gere(v_eu, t.setor_id)),
    'Esta atividade foi passada por outra pessoa: peça prorrogação.');
  if p_prazo is not distinct from t.prazo then return; end if;
  update tarefas set prazo = p_prazo where id = t.id;
  -- quem decide o prazo respondeu, na prática, ao pedido que estava aberto
  update tarefas_prorrogacoes set status = case when p_prazo is null or p_prazo >= prazo_novo then 'aprovada' else 'recusada' end,
    decidido_por = v_eu, decidido_em = now(), resposta = 'Prazo definido direto na atividade.'
  where tarefa_id = t.id and status = 'pendente';
  perform privado.tarefas_registrar(t.id, v_eu, 'prazo', p_motivo, jsonb_build_object('de', t.prazo, 'para', p_prazo));
end $$;

create or replace function public.tarefas_pedir_prorrogacao(p_id uuid, p_prazo date, p_motivo text)
returns void language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare v_eu uuid := privado.tarefas_eu(); t public.tarefas := privado.tarefas_travar(p_id);
begin
  perform privado.tarefas_exigir(t.status <> 'concluida' and v_eu = t.responsavel_id and v_eu is distinct from t.criado_por
    and not privado.tarefas_gere(v_eu, t.setor_id), 'Não é possível pedir prorrogação agora.');
  perform privado.tarefas_exigir(not exists (select 1 from tarefas_prorrogacoes where tarefa_id = t.id and status = 'pendente'),
    'Já existe um pedido de prorrogação aguardando resposta.');
  perform privado.tarefas_exigir(p_prazo is not null and (t.prazo is null or p_prazo > t.prazo), 'O novo prazo precisa ser depois do atual.');
  perform privado.tarefas_exigir(length(trim(coalesce(p_motivo, ''))) > 2, 'Explique o motivo do novo prazo.');
  insert into tarefas_prorrogacoes (tarefa_id, solicitante_id, prazo_atual, prazo_novo, motivo)
  values (t.id, v_eu, t.prazo, p_prazo, trim(p_motivo));
  perform privado.tarefas_registrar(t.id, v_eu, 'prorrogacao_pedida', p_motivo, jsonb_build_object('de', t.prazo, 'para', p_prazo));
end $$;

create or replace function public.tarefas_decidir_prorrogacao(p_id uuid, p_aprovar boolean, p_resposta text default null)
returns void language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare v_eu uuid := privado.tarefas_eu(); p public.tarefas_prorrogacoes; t public.tarefas; v_tarefa uuid;
begin
  -- A atividade é travada antes do pedido, na mesma ordem das outras funções:
  -- ordem trocada é impasse entre duas transações.
  select tarefa_id into v_tarefa from tarefas_prorrogacoes where id = p_id;
  perform privado.tarefas_exigir(v_tarefa is not null, 'Pedido não encontrado.');
  t := privado.tarefas_travar(v_tarefa);
  select * into p from tarefas_prorrogacoes where id = p_id for update;
  perform privado.tarefas_exigir(p.status = 'pendente', 'Este pedido já foi respondido.');
  perform privado.tarefas_exigir(v_eu is distinct from p.solicitante_id
    and (privado.tarefas_gere(v_eu, t.setor_id) or v_eu = t.criado_por), 'Só quem pediu a atividade ou a gestão decide.');
  update tarefas_prorrogacoes set status = case when p_aprovar then 'aprovada' else 'recusada' end,
    decidido_por = v_eu, decidido_em = now(), resposta = nullif(trim(p_resposta), '') where id = p.id;
  if p_aprovar then update tarefas set prazo = p.prazo_novo where id = t.id; end if;
  perform privado.tarefas_registrar(t.id, v_eu, case when p_aprovar then 'prorrogacao_aprovada' else 'prorrogacao_recusada' end,
    p_resposta, jsonb_build_object('de', p.prazo_atual, 'para', p.prazo_novo));
end $$;

/**
 * Visto da gestão: a pessoa vê quem olhou e quando. Não mexe em `updated_at`,
 * porque olhar não é movimentar a atividade.
 */
create or replace function public.tarefas_dar_visto(p_id uuid)
returns void language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare v_eu uuid := privado.tarefas_eu(); t public.tarefas := privado.tarefas_travar(p_id);
begin
  perform privado.tarefas_exigir(privado.tarefas_gere(v_eu, t.setor_id), 'Só a gestão dá visto.');
  insert into tarefas_vistos (tarefa_id, usuario_id, visto_em) values (t.id, v_eu, clock_timestamp())
  on conflict (tarefa_id, usuario_id) do update set visto_em = excluded.visto_em;
  insert into tarefas_eventos (tarefa_id, autor_id, tipo) values (t.id, v_eu, 'visto');
end $$;

/* ═════════════════════════════════════════════════ 6. atividades fixas */

create or replace function privado.tarefas_rotina_cai_em(r public.tarefas_rotinas, d date)
returns boolean language sql immutable set search_path = pg_temp as $$
  select d >= r.inicio and case r.frequencia
    when 'diaria' then extract(isodow from d) < 6
    when 'semanal' then extract(dow from d)::int = any (r.dias_semana)
    when 'mensal' then extract(day from d)::int = least(coalesce(r.dia_mes, 1), extract(day from (date_trunc('month', d) + interval '1 month - 1 day'))::int)
    when 'anual' then extract(month from d)::int = coalesce(r.mes, 1)
      and extract(day from d)::int = least(coalesce(r.dia_mes, 1), extract(day from (date_trunc('month', d) + interval '1 month - 1 day'))::int)
  end
$$;

/**
 * Cria as ocorrências que já devem aparecer no quadro. Antecedência: no dia
 * (diária), 2 dias (semanal), 5 (mensal) e 15 (anual). Olha 7 dias para trás
 * para cobrir o servidor parado, sem despejar um mês de atraso no quadro.
 */
create or replace function privado.tarefas_gerar_rotinas()
returns int language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare v_hoje date := (now() at time zone 'America/Sao_Paulo')::date; r public.tarefas_rotinas; v_dia date; v_criadas int := 0; v_novo uuid;
begin
  for r in select * from tarefas_rotinas where ativa and privado.usuario_tem_permissao(responsavel_id, 'tarefas', 'visualizar') loop
    for v_dia in select g::date from generate_series(greatest(r.inicio, v_hoje - 7),
        v_hoje + case r.frequencia when 'diaria' then 0 when 'semanal' then 2 when 'mensal' then 5 else 15 end, interval '1 day') g loop
      continue when not privado.tarefas_rotina_cai_em(r, v_dia);
      v_novo := null;
      insert into tarefas (titulo, descricao, setor_id, responsavel_id, criado_por, origem, rotina_id, prioridade, prazo, prazo_original)
      values (r.titulo, r.descricao, r.setor_id, r.responsavel_id, r.criado_por, 'rotina', r.id, r.prioridade, v_dia, v_dia)
      on conflict (rotina_id, prazo_original) where rotina_id is not null do nothing
      returning id into v_novo;
      if v_novo is not null then
        insert into tarefas_eventos (tarefa_id, autor_id, tipo, dados) values (v_novo, r.criado_por, 'criada', '{"rotina": true}');
        v_criadas := v_criadas + 1;
      end if;
    end loop;
  end loop;
  return v_criadas;
end $$;

create or replace function public.tarefas_salvar_rotina(p_id uuid, p_titulo text, p_descricao text, p_responsavel uuid,
  p_frequencia text, p_dias_semana int[], p_dia_mes int, p_mes int, p_prioridade text, p_ativa boolean)
returns uuid language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare v_eu uuid := privado.tarefas_eu('criar'); ex public.tarefas_rotinas; v_setor uuid; v_id uuid;
begin
  perform privado.tarefas_exigir(length(trim(coalesce(p_titulo, ''))) > 1, 'Dê um título para a atividade fixa.');
  perform privado.tarefas_exigir(p_frequencia in ('diaria', 'semanal', 'mensal', 'anual'), 'Escolha a frequência.');
  perform privado.tarefas_exigir(p_frequencia <> 'semanal' or coalesce(array_length(p_dias_semana, 1), 0) > 0, 'Escolha pelo menos um dia da semana.');
  perform privado.tarefas_exigir(privado.usuario_tem_permissao(p_responsavel, 'tarefas', 'visualizar'), 'Escolha um responsável com acesso às tarefas.');
  select e.setor_id into v_setor from tarefas_equipe e where e.usuario_id = p_responsavel;
  perform privado.tarefas_exigir(p_responsavel = v_eu or privado.tarefas_gere(v_eu, v_setor), 'Você só cria atividades fixas para você mesmo.');
  if p_id is null then
    insert into tarefas_rotinas (titulo, descricao, setor_id, responsavel_id, criado_por, frequencia, dias_semana, dia_mes, mes, prioridade, ativa)
    values (trim(p_titulo), nullif(trim(p_descricao), ''), v_setor, p_responsavel, v_eu, p_frequencia,
            coalesce(p_dias_semana, '{}'), p_dia_mes, p_mes, coalesce(p_prioridade, 'normal'), coalesce(p_ativa, true))
    returning id into v_id;
  else
    select * into ex from tarefas_rotinas where id = p_id for update;
    perform privado.tarefas_exigir(ex.id is not null, 'Atividade fixa não encontrada.');
    perform privado.tarefas_exigir(ex.criado_por = v_eu or privado.tarefas_gere(v_eu, ex.setor_id), 'Só quem criou ou a gestão altera.');
    update tarefas_rotinas set titulo = trim(p_titulo), descricao = nullif(trim(p_descricao), ''), setor_id = v_setor,
      responsavel_id = p_responsavel, frequencia = p_frequencia, dias_semana = coalesce(p_dias_semana, '{}'), dia_mes = p_dia_mes,
      mes = p_mes, prioridade = coalesce(p_prioridade, 'normal'), ativa = coalesce(p_ativa, true)
    where id = p_id;
    v_id := p_id;
  end if;
  perform privado.tarefas_gerar_rotinas();
  return v_id;
end $$;

/* ════════════════════════════════════════════════════ 7. setores e equipe */

create or replace function public.tarefas_salvar_setor(p_id uuid, p_nome text, p_cor text, p_ativo boolean default true)
returns uuid language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare v_id uuid := p_id;
begin
  perform privado.tarefas_eu('configurar');
  perform privado.tarefas_exigir(length(trim(coalesce(p_nome, ''))) > 0, 'Dê um nome ao setor.');
  perform privado.tarefas_exigir(not exists (select 1 from tarefas_setores where lower(nome) = lower(trim(p_nome)) and id is distinct from p_id),
    'Já existe um setor com este nome.');
  if p_id is null then
    insert into tarefas_setores (nome, cor, ordem)
    values (trim(p_nome), coalesce(p_cor, '#00a8e8'), (select coalesce(max(ordem), 0) + 1 from tarefas_setores)) returning id into v_id;
  else
    update tarefas_setores set nome = trim(p_nome), cor = coalesce(p_cor, cor), ativo = coalesce(p_ativo, ativo) where id = p_id;
    perform privado.tarefas_exigir(found, 'Setor não encontrado.');
  end if;
  return v_id;
end $$;

create or replace function public.tarefas_salvar_pessoa(p_usuario uuid, p_setor uuid, p_lidera uuid[] default '{}')
returns void language plpgsql security definer set search_path = public, privado, pg_temp as $$
begin
  perform privado.tarefas_eu('configurar');
  perform privado.tarefas_exigir(exists (select 1 from usuarios where id = p_usuario), 'Pessoa não encontrada.');
  -- Liderar dá poder de gestão no setor: quem não é da gestão não distribui.
  perform privado.tarefas_exigir(
    coalesce(p_lidera, '{}') = coalesce((select lidera from tarefas_equipe where usuario_id = p_usuario), '{}')
    or privado.usuario_tem_permissao(auth.uid(), 'tarefas', 'aprovar'), 'Só a gestão define quem lidera um setor.');
  insert into tarefas_equipe (usuario_id, setor_id, lidera, updated_at) values (p_usuario, p_setor, coalesce(p_lidera, '{}'), now())
  on conflict (usuario_id) do update set setor_id = excluded.setor_id, lidera = excluded.lidera, updated_at = now();
end $$;

/* ═══════════════════════════════════════════════════ 8. RLS e execução */

do $$
declare t text; f record;
begin
  foreach t in array array['tarefas', 'tarefas_setores', 'tarefas_equipe', 'tarefas_rotinas', 'tarefas_eventos', 'tarefas_vistos', 'tarefas_prorrogacoes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists tarefas_ler on public.%I', t);
    -- `(select …)`: avalia uma vez por consulta, não uma vez por linha.
    execute format('create policy tarefas_ler on public.%I for select to authenticated using ((select public.tem_permissao(''tarefas'', ''visualizar'')))', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
       and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;

  -- O Postgres concede EXECUTE a todos por padrão. Só usuário logado chama as
  -- públicas; as de `privado` ninguém chama de fora.
  for f in select p.oid::regprocedure as assinatura, n.nspname
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where (n.nspname = 'public' and (p.proname like 'tarefas\_%' or p.proname = 'tg_tarefas_avisar'))
              or (n.nspname = 'privado' and (p.proname like 'tarefas\_%' or p.proname = 'usuario_tem_permissao')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.assinatura);
    if f.nspname = 'public' and f.assinatura::text not like '%tg_tarefas_avisar%' then
      execute format('grant execute on function %s to authenticated', f.assinatura);
    end if;
  end loop;
end $$;

/* ════════════════════════════════════════════════════════════ 9. agenda */

-- 08:00 UTC = 05:00 em São Paulo: a equipe chega com o quadro do dia pronto.
do $$
begin
  if to_regproc('cron.schedule') is not null or exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('tecnoar-tarefas-fixas', '0 8 * * *', 'select privado.tarefas_gerar_rotinas()');
  end if;
end $$;
