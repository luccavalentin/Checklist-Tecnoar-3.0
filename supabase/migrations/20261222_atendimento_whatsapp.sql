-- Checklist Tecnoar — Atendimento no WhatsApp com IA, dentro do sistema.
-- Idempotente. Depende de 20261221_tarefas_da_equipe.sql
-- (usa privado.usuario_tem_permissao e os setores da equipe).
--
-- O QUE É
--
-- O CRM de WhatsApp era um sistema à parte (tecnoar-crm), com login, banco e
-- cadastro de cliente próprios. Passa a ser um módulo daqui: o contato do
-- WhatsApp se liga ao cadastro de `clientes`, a IA enxerga veículo e OS, quem
-- atende é `usuarios` e as chaves dos provedores são as de `integracoes`.
--
-- QUEM PODE O QUÊ — recurso `atendimento`
--
--   visualizar  lê as conversas
--   criar       assume, responde, etiqueta, conclui
--   aprovar     gestão: transfere conversa de outra pessoa, aprova as respostas
--               que a IA pode usar, mexe em mensagem de colega
--   configurar  IA, base de conhecimento, plantão e conexão do WhatsApp
--
-- NÚMEROS — quantos a oficina quiser, cada um fechado em si
--
--   equipe      todo mundo que tem acesso ao atendimento
--   setor       só os setores e as pessoas escolhidos, para ver ou para atender
--               (setores são os mesmos das Tarefas da equipe)
--   particular  o WhatsApp da própria pessoa: só ela lê, nem a gestão. A IA não
--               responde, não entra nos indicadores e não se transfere.
--
-- Contato, conversa, mensagem e arquivo pertencem a UM número. O mesmo cliente
-- falando com o Financeiro e com a Recepção são dois contatos ligados ao mesmo
-- cadastro. Quem não alcança o número não lê nada dele: é o banco que decide,
-- a tela só esconde. A gestão (`aprovar`) alcança equipe e setor.
--
-- ESCRITA
--
-- Conversa e mensagem só mudam por função. O que é cadastro simples (etiqueta,
-- resposta aprovada, plantão, configuração) tem política de escrita própria.
-- Segredo do canal não tem política nenhuma: só a chave de serviço lê.

/* ═══════════════════════════════════════════════ 1. recurso e concessões */

insert into public.recursos (chave, nome, grupo, acoes, ordem) values
  ('atendimento', 'Atendimento WhatsApp', 'Relacionamento',
   '{visualizar,criar,aprovar,configurar}'::public.acao_permissao[], 405)
on conflict (chave) do nothing;

insert into public.perfil_permissoes (perfil_id, recurso, acao)
select p.id, 'atendimento', a.acao
from public.perfis_acesso p
cross join unnest(array['visualizar', 'criar', 'aprovar', 'configurar']::public.acao_permissao[]) as a(acao)
where p.nome in ('Administrador', 'Gestão')
on conflict do nothing;

insert into public.perfil_permissoes (perfil_id, recurso, acao)
select p.id, 'atendimento', a.acao
from public.perfis_acesso p
cross join unnest(array['visualizar', 'criar']::public.acao_permissao[]) as a(acao)
where p.nome = 'Recepção'
on conflict do nothing;

/* ═══════════════════════════════════════════════════════════ 2. telefone */

create schema if not exists privado;

/**
 * Forma única de um telefone, para comparar cadastro com WhatsApp.
 *
 * O cadastro tem "(11) 98888-7777"; o WhatsApp manda 5511988887777, e em
 * número antigo 551188887777, sem o nono dígito. DDD + oito últimos dígitos
 * é o que as três formas têm em comum.
 */
create or replace function privado.telefone_chave(p text)
returns text language sql immutable set search_path = pg_temp as $$
  with n as (select ltrim(regexp_replace(coalesce(p, ''), '\D', '', 'g'), '0') as d),
       s as (select case when d like '55%' and length(d) in (12, 13) then substr(d, 3) else d end as d from n)
  select case when length(d) in (10, 11) then left(d, 2) || right(d, 8) else nullif(d, '') end from s
$$;

/* ═══════════════════════════════════════════════════════════ 3. tabelas */

-- Um servidor Evolution atende todos os números. A chave fica aqui e não em cada
-- número: quem liga o próprio WhatsApp só lê o QR Code.
create table if not exists public.atendimento_servidor (
  id              int primary key default 1 check (id = 1),
  url             text,
  api_key         text,
  webhook_segredo text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  updated_at      timestamptz not null default now()
);
insert into public.atendimento_servidor (id) values (1) on conflict do nothing;

create table if not exists public.atendimento_canais (
  id              uuid primary key default gen_random_uuid(),
  nome            text not null check (length(trim(nome)) > 0),
  tipo            text not null check (tipo in ('equipe', 'setor', 'particular')),
  provedor        text not null default 'evolution' check (provedor in ('evolution', 'meta')),
  dono_id         uuid references public.usuarios (id) on delete cascade,
  cor             text not null default '#00a8e8' check (cor ~ '^#[0-9a-fA-F]{6}$'),
  ia_ativa        boolean not null default true,
  -- o que a IA precisa saber sobre ESTE número ("aqui é o Financeiro…")
  orientacao      text,
  instancia       text not null unique default 'tecnoar-' || left(replace(gen_random_uuid()::text, '-', ''), 16),
  status          text not null default 'desconectado' check (status in ('desconectado', 'conectando', 'conectado', 'erro')),
  telefone        text,
  nome_perfil     text,
  -- só da API oficial: { numero_id, versao } e { access_token, app_secret, verify_token }
  ajustes         jsonb not null default '{}',
  segredos        jsonb not null default '{}',
  webhook_token   text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  conferido_em    timestamptz,
  ultima_entrada  timestamptz,
  ultima_saida    timestamptz,
  ultimo_erro     text,
  arquivado_em    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check ((tipo = 'particular') = (dono_id is not null)),
  check (tipo <> 'particular' or provedor = 'evolution')
);
create unique index if not exists atendimento_canais_dono_uk on public.atendimento_canais (dono_id) where arquivado_em is null;
-- O mesmo WhatsApp ligado duas vezes duplicaria cada conversa.
create unique index if not exists atendimento_canais_telefone_uk on public.atendimento_canais (telefone) where telefone is not null and arquivado_em is null;

create table if not exists public.atendimento_canal_acessos (
  id         uuid primary key default gen_random_uuid(),
  canal_id   uuid not null references public.atendimento_canais (id) on delete cascade,
  setor_id   uuid references public.tarefas_setores (id) on delete cascade,
  usuario_id uuid references public.usuarios (id) on delete cascade,
  nivel      text not null default 'atender' check (nivel in ('ver', 'atender')),
  check (num_nonnulls(setor_id, usuario_id) = 1),
  unique (canal_id, setor_id),
  unique (canal_id, usuario_id)
);

create table if not exists public.atendimento_contatos (
  id                   uuid primary key default gen_random_uuid(),
  telefone             text not null check (telefone ~ '^\d{8,20}$'),
  telefone_chave       text not null,
  canal_id             uuid not null references public.atendimento_canais (id) on delete cascade,
  -- `nome` é o que a pessoa disse ou a equipe digitou. O do perfil fica à
  -- parte porque a IA não pode chamar ninguém por ele.
  nome                 text,
  nome_whatsapp        text,
  foto_url             text,
  foto_conferida_em    timestamptz,
  cliente_id           uuid references public.clientes (id) on delete set null,
  ultima_interacao_em  timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (canal_id, telefone_chave)
);
create index if not exists atendimento_contatos_cliente_ix on public.atendimento_contatos (cliente_id);

create table if not exists public.atendimento_contato_dados (
  contato_id uuid not null references public.atendimento_contatos (id) on delete cascade,
  chave      text not null,
  rotulo     text not null,
  valor      text not null,
  -- dado digitado por gente nunca é sobrescrito pela IA
  origem     text not null default 'ia' check (origem in ('ia', 'equipe')),
  confianca  numeric,
  updated_at timestamptz not null default now(),
  primary key (contato_id, chave)
);

create table if not exists public.atendimento_conversas (
  id                 uuid primary key default gen_random_uuid(),
  numero             bigint generated always as identity unique,
  canal_id           uuid not null references public.atendimento_canais (id) on delete cascade,
  contato_id         uuid not null references public.atendimento_contatos (id) on delete cascade,
  -- setor que recebeu a conversa por transferência
  setor_id           uuid references public.tarefas_setores (id) on delete set null,
  status             text not null default 'novo' check (status in ('novo', 'ia', 'aguardando_humano', 'em_atendimento', 'concluido')),
  prioridade         text not null default 'normal' check (prioridade in ('baixa', 'normal', 'alta', 'emergencia')),
  responsavel_id     uuid references public.usuarios (id) on delete set null,
  ia_ligada          boolean not null default false,
  etapa              text not null default 'novo_contato' check (etapa in ('novo_contato', 'qualificando', 'precisa_socorro',
                       'quer_orcamento', 'aguardando_dados', 'aguardando_humano', 'agendamento_pendente', 'os_em_andamento',
                       'pos_venda', 'perdido', 'fora_do_perfil')),
  temperatura        text check (temperatura in ('quente', 'morno', 'frio', 'fora_do_contexto')),
  -- o que a IA apurou
  resumo             text,
  intencao           text,
  confianca          numeric,
  sistema            text,
  componentes        text[] not null default '{}',
  sintoma            text,
  veiculo_parado     boolean,
  risco_seguranca    boolean not null default false,
  nao_lidas          int not null default 0,
  ultima_mensagem_em timestamptz,
  ultima_mensagem    text,
  ultimo_autor       text,
  primeira_resposta_em timestamptz,
  concluida_em       timestamptz,
  concluida_por      uuid references public.usuarios (id) on delete set null,
  -- trava do motor: uma execução por conversa; vence sozinha em 2 minutos
  ia_trava_em        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
-- Um contato tem no máximo uma conversa aberta: duas mensagens que chegam
-- juntas não podem abrir duas.
create unique index if not exists atendimento_conversa_aberta_uk on public.atendimento_conversas (contato_id) where status <> 'concluido';
create index if not exists atendimento_conversas_lista_ix on public.atendimento_conversas (status, ultima_mensagem_em desc);
create index if not exists atendimento_conversas_canal_ix on public.atendimento_conversas (canal_id, ultima_mensagem_em desc);
create index if not exists atendimento_conversas_contato_ix on public.atendimento_conversas (contato_id);
create index if not exists atendimento_conversas_responsavel_ix on public.atendimento_conversas (responsavel_id);

create table if not exists public.atendimento_mensagens (
  id             uuid primary key default gen_random_uuid(),
  sequencia      bigint generated always as identity,
  conversa_id    uuid not null references public.atendimento_conversas (id) on delete cascade,
  canal_id       uuid not null references public.atendimento_canais (id) on delete cascade,
  direcao        text not null check (direcao in ('entrada', 'saida')),
  autor          text not null check (autor in ('cliente', 'ia', 'equipe')),
  usuario_id     uuid references public.usuarios (id) on delete set null,
  tipo           text not null default 'texto' check (tipo in ('texto', 'imagem', 'audio', 'video', 'documento', 'figurinha', 'localizacao', 'contato')),
  texto          text,
  texto_original text,
  transcricao    text,
  arquivo        text,
  arquivo_mime   text,
  arquivo_nome   text,
  local          jsonb,
  responde_a     uuid references public.atendimento_mensagens (id) on delete set null,
  status         text not null default 'enviando' check (status in ('enviando', 'enviada', 'entregue', 'lida', 'falhou')),
  erro           text,
  provedor       text,
  provedor_id    text,
  provedor_chat  text,
  -- gerado pela tela: clique duplo ou rede ruim não manda a mensagem duas vezes
  chave_envio    text unique,
  reacao_cliente text,
  reacao_equipe  text,
  editada_em     timestamptz,
  apagada_em     timestamptz,
  apagada_por    uuid references public.usuarios (id) on delete set null,
  created_at     timestamptz not null default clock_timestamp(),
  -- Reentrega do provedor para aqui. Por número: entre dois números nossos, o
  -- WhatsApp usa o mesmo id nos dois lados.
  unique (canal_id, provedor_id)
);
create index if not exists atendimento_mensagens_conversa_ix on public.atendimento_mensagens (conversa_id, sequencia desc);

create table if not exists public.atendimento_eventos (
  id          uuid primary key default gen_random_uuid(),
  conversa_id uuid not null references public.atendimento_conversas (id) on delete cascade,
  tipo        text not null,
  texto       text not null,
  autor_id    uuid references public.usuarios (id) on delete set null,
  created_at  timestamptz not null default clock_timestamp()
);
create index if not exists atendimento_eventos_conversa_ix on public.atendimento_eventos (conversa_id, created_at);

create table if not exists public.atendimento_etiquetas (
  id        uuid primary key default gen_random_uuid(),
  nome      text not null check (length(trim(nome)) > 0),
  cor       text not null default '#00a8e8' check (cor ~ '^#[0-9a-fA-F]{6}$'),
  descricao text,
  ia_usa    boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists atendimento_etiquetas_nome_uk on public.atendimento_etiquetas (lower(nome));

create table if not exists public.atendimento_conversa_etiquetas (
  conversa_id uuid not null references public.atendimento_conversas (id) on delete cascade,
  etiqueta_id uuid not null references public.atendimento_etiquetas (id) on delete cascade,
  por_ia      boolean not null default false,
  primary key (conversa_id, etiqueta_id)
);
create index if not exists atendimento_conversa_etiquetas_ix on public.atendimento_conversa_etiquetas (etiqueta_id);

create table if not exists public.atendimento_config (
  id                 int primary key default 1 check (id = 1),
  -- nasce desligada: ninguém responde cliente antes de a gestão revisar a base
  ia_ativa           boolean not null default false,
  responde_sozinha   boolean not null default true,
  nome_assistente    text not null default 'Atendimento Tecnoar',
  provedor           text check (provedor in ('anthropic', 'openai', 'gemini')),
  modelo             text,
  provedor_reserva   text check (provedor_reserva in ('anthropic', 'openai', 'gemini')),
  modelo_reserva     text,
  contexto           text,
  tom                text,
  confianca_minima   numeric not null default 0.6 check (confianca_minima between 0 and 1),
  max_caracteres     int not null default 600 check (max_caracteres between 100 and 4000),
  -- zero desliga o freio
  max_respostas_hora int not null default 12 check (max_respostas_hora >= 0),
  max_tokens_dia     bigint not null default 2000000 check (max_tokens_dia >= 0),
  -- cada pessoa pode ligar o próprio WhatsApp
  permite_particular boolean not null default true,
  -- o que a IA pode afirmar; campo vazio vira "vou confirmar com a equipe"
  base               jsonb not null default '{}',
  atualizado_por     uuid references public.usuarios (id) on delete set null,
  updated_at         timestamptz not null default now()
);
insert into public.atendimento_config (id) values (1) on conflict do nothing;

create table if not exists public.atendimento_respostas (
  id           uuid primary key default gen_random_uuid(),
  pergunta     text not null check (length(trim(pergunta)) > 2),
  resposta     text not null check (length(trim(resposta)) > 0),
  ativa        boolean not null default true,
  aprovada_por uuid references public.usuarios (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- O que a IA não soube responder. Só vira resposta quando alguém escreve e
-- aprova: ela não aprende com o que ela mesma disse.
create table if not exists public.atendimento_duvidas (
  id           uuid primary key default gen_random_uuid(),
  conversa_id  uuid references public.atendimento_conversas (id) on delete set null,
  pergunta     text not null,
  contexto     text,
  status       text not null default 'pendente' check (status in ('pendente', 'respondida', 'descartada')),
  resposta_id  uuid references public.atendimento_respostas (id) on delete set null,
  revisada_por uuid references public.usuarios (id) on delete set null,
  revisada_em  timestamptz,
  created_at   timestamptz not null default now()
);

create table if not exists public.atendimento_plantao (
  id         uuid primary key default gen_random_uuid(),
  nome       text not null check (length(trim(nome)) > 0),
  telefone   text not null check (length(regexp_replace(telefone, '\D', '', 'g')) >= 10),
  funcao     text,
  ativo      boolean not null default true,
  ordem      int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.atendimento_acionamentos (
  id          uuid primary key default gen_random_uuid(),
  conversa_id uuid not null references public.atendimento_conversas (id) on delete cascade,
  nome        text not null,
  telefone    text not null,
  ok          boolean not null,
  erro        text,
  created_at  timestamptz not null default now()
);
create index if not exists atendimento_acionamentos_ix on public.atendimento_acionamentos (conversa_id);

create table if not exists public.atendimento_execucoes (
  id             uuid primary key default gen_random_uuid(),
  -- nula = simulador
  conversa_id    uuid references public.atendimento_conversas (id) on delete cascade,
  tipo           text not null default 'resposta' check (tipo in ('resposta', 'simulacao')),
  provedor       text,
  modelo         text,
  usou_reserva   boolean not null default false,
  ok             boolean not null,
  erro           text,
  intencao       text,
  sistema        text,
  prioridade     text,
  confianca      numeric,
  resposta       text,
  encaminhou     boolean not null default false,
  motivo         text,
  duracao_ms     int,
  tokens_entrada int,
  tokens_saida   int,
  created_at     timestamptz not null default now()
);
create index if not exists atendimento_execucoes_conversa_ix on public.atendimento_execucoes (conversa_id, created_at desc);
create index if not exists atendimento_execucoes_dia_ix on public.atendimento_execucoes (created_at);

/* ═══════════════════════════════════════════════════════════ 4. apoio */

create or replace function privado.atendimento_eu(p_acao public.acao_permissao default 'criar')
returns uuid language plpgsql stable security definer set search_path = public, privado, pg_temp as $$
begin
  if auth.uid() is null or not privado.usuario_tem_permissao(auth.uid(), 'atendimento', p_acao) then
    raise exception 'Seu perfil não permite esta ação no atendimento.' using errcode = 'P0001';
  end if;
  return auth.uid();
end $$;

/** Setores da pessoa: o dela e os que lidera. */
create or replace function privado.atendimento_setores_de(p_usuario uuid)
returns uuid[] language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select array_remove(e.lidera || e.setor_id, null) from tarefas_equipe e where e.usuario_id = p_usuario), '{}')
$$;

/** Está na lista do número de setor, em pessoa ou pelo setor. */
create or replace function privado.atendimento_na_lista(p_usuario uuid, p_canal uuid, p_nivel text)
returns boolean language sql stable security definer set search_path = public, privado, pg_temp as $$
  select exists (select 1 from atendimento_canal_acessos a where a.canal_id = p_canal and (p_nivel = 'ver' or a.nivel = 'atender')
                   and (a.usuario_id = p_usuario or a.setor_id = any (privado.atendimento_setores_de(p_usuario))))
$$;

/** Números que a pessoa alcança, para `ver` ou para `atender`. É a regra de isolamento. */
create or replace function privado.atendimento_canais_de(p_usuario uuid, p_nivel text default 'ver')
returns uuid[] language sql stable security definer set search_path = public, privado, pg_temp as $$
  select coalesce(array_agg(k.id), '{}') from atendimento_canais k
  where privado.usuario_tem_permissao(p_usuario, 'atendimento', (case p_nivel when 'ver' then 'visualizar' else 'criar' end)::acao_permissao)
    and (p_nivel = 'ver' or k.arquivado_em is null)
    and case k.tipo
      when 'particular' then k.dono_id = p_usuario
      when 'equipe' then true
      else privado.usuario_tem_permissao(p_usuario, 'atendimento', 'aprovar') or privado.atendimento_na_lista(p_usuario, k.id, p_nivel)
    end
$$;

/** A conversa está ao alcance da pessoa: pelo número, por estar com ela ou por ter ido ao setor dela. */
create or replace function privado.atendimento_alcanca(p_usuario uuid, c public.atendimento_conversas, p_nivel text default 'atender')
returns boolean language sql stable security definer set search_path = public, privado, pg_temp as $$
  -- sem responsável a conta dá nulo, e nulo passaria batido no `if not`: vira falso
  select coalesce(c.canal_id = any (privado.atendimento_canais_de(p_usuario, p_nivel))
      or (privado.usuario_tem_permissao(p_usuario, 'atendimento', (case p_nivel when 'ver' then 'visualizar' else 'criar' end)::acao_permissao)
          and (c.responsavel_id = p_usuario or c.setor_id = any (privado.atendimento_setores_de(p_usuario)))
          and exists (select 1 from atendimento_canais k where k.id = c.canal_id and k.tipo <> 'particular')), false)
$$;

/**
 * Quem ouve o sino de uma conversa sem responsável: o setor que a recebeu, a
 * lista do número de setor ou, no da equipe, quem atende. A gestão enxerga
 * todas, mas o sino dela não toca pelo movimento de cada setor.
 */
create or replace function privado.atendimento_ouve(p_usuario uuid, c public.atendimento_conversas)
returns boolean language sql stable security definer set search_path = public, privado, pg_temp as $$
  select case when c.setor_id is not null then c.setor_id = any (privado.atendimento_setores_de(p_usuario))
              when k.tipo = 'setor' then privado.atendimento_na_lista(p_usuario, k.id, 'atender')
              else k.tipo = 'equipe' or k.dono_id = p_usuario end
  from atendimento_canais k where k.id = c.canal_id
$$;

-- As políticas de leitura perguntam isto uma vez por consulta, não por linha.
create or replace function public.atendimento_meus_canais(p_nivel text default 'ver')
returns uuid[] language sql stable security definer set search_path = public, privado, pg_temp as $$
  select privado.atendimento_canais_de(auth.uid(), p_nivel)
$$;
create or replace function public.atendimento_meus_setores()
returns uuid[] language sql stable security definer set search_path = public, privado, pg_temp as $$
  select privado.atendimento_setores_de(auth.uid())
$$;

/** Para as funções de servidor, que gravam com a chave de serviço, perguntarem antes. */
create or replace function public.atendimento_pode_atender(p_id uuid)
returns boolean language sql stable security definer set search_path = public, privado, pg_temp as $$
  select coalesce((select privado.atendimento_alcanca(auth.uid(), c) from atendimento_conversas c where c.id = p_id), false)
$$;

/** Trava a conversa. Fora do alcance responde "não encontrada": não confirma que existe. */
create or replace function privado.atendimento_travar(p_id uuid, p_nivel text default 'atender')
returns public.atendimento_conversas language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare c public.atendimento_conversas;
begin
  select * into c from atendimento_conversas where id = p_id for update;
  if c.id is null or not privado.atendimento_alcanca(auth.uid(), c, p_nivel) then raise exception 'Conversa não encontrada.' using errcode = 'P0001'; end if;
  return c;
end $$;

/** O contato está ao alcance: pelo número ou por uma conversa dele. */
create or replace function privado.atendimento_exigir_contato(p_contato uuid, p_nivel text default 'atender')
returns void language plpgsql stable security definer set search_path = public, privado, pg_temp as $$
begin
  if not exists (select 1 from atendimento_contatos where id = p_contato and canal_id = any (privado.atendimento_canais_de(auth.uid(), p_nivel)))
     and not exists (select 1 from atendimento_conversas c where c.contato_id = p_contato and privado.atendimento_alcanca(auth.uid(), c, p_nivel)) then
    raise exception 'Contato não encontrado.' using errcode = 'P0001';
  end if;
end $$;

create or replace function privado.atendimento_evento(p_conversa uuid, p_tipo text, p_texto text, p_autor uuid default auth.uid())
returns void language sql security definer set search_path = public, pg_temp as $$
  insert into atendimento_eventos (conversa_id, tipo, texto, autor_id) values (p_conversa, p_tipo, p_texto, p_autor)
$$;

/** Aviso no sino (e no push) de uma pessoa ou, sem `p_usuario`, de quem atende aquela conversa. */
create or replace function public.atendimento_avisar(p_conversa uuid, p_titulo text, p_mensagem text, p_usuario uuid default null, p_acao public.acao_permissao default 'criar')
returns void language plpgsql security definer set search_path = public, privado, pg_temp as $$
begin
  insert into notificacoes (usuario_id, tipo, titulo, mensagem, link)
  select u.id, 'sistema'::tipo_notificacao, p_titulo, left(p_mensagem, 240),
         '/atendimento' || coalesce('?conversa=' || p_conversa, '')
  from usuarios u
  where u.situacao = 'ativo' and u.id is distinct from auth.uid()
    and (u.id = p_usuario or (p_usuario is null and privado.usuario_tem_permissao(u.id, 'atendimento', p_acao)
         and (p_conversa is null or exists (select 1 from atendimento_conversas c where c.id = p_conversa and privado.atendimento_ouve(u.id, c)))))
    -- o mesmo aviso ainda não lido não se repete a cada mensagem
    and not exists (select 1 from notificacoes n where n.usuario_id = u.id and n.lida_em is null and n.titulo = p_titulo
                      and n.link = '/atendimento' || coalesce('?conversa=' || p_conversa, '') and n.created_at > now() - interval '1 hour');
exception when others then
  raise warning 'aviso do atendimento não enviado: %', sqlerrm;
end $$;

/** Acha ou cria o contato e liga ao cadastro quando o telefone é de um cliente só. */
create or replace function privado.atendimento_contato(p_canal uuid, p_telefone text, p_nome_whatsapp text default null, p_nome text default null, p_cliente uuid default null)
returns uuid language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare v_id uuid; v_fone text := ltrim(regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g'), '0'); v_cliente uuid := p_cliente; v_chave text;
begin
  -- Digitado por gente é número brasileiro sem o 55; o do WhatsApp já vem com o
  -- código do país, e onze dígitos podem ser de fora.
  if p_nome_whatsapp is null and length(v_fone) in (10, 11) then v_fone := '55' || v_fone; end if;
  if length(v_fone) < (case when p_nome_whatsapp is null then 12 else 8 end) then
    raise exception 'Informe o telefone com DDD.' using errcode = 'P0001';
  end if;
  v_chave := case when v_fone ~ '^55\d{10,11}$' then privado.telefone_chave(v_fone) else v_fone end;
  if v_cliente is null and v_chave <> v_fone then
    -- Telefone repetido em dois cadastros não diz quem é: fica para a equipe.
    select case when count(*) = 1 then (array_agg(id))[1] end into v_cliente from clientes
    where situacao = 'ativo' and v_chave in (privado.telefone_chave(celular), privado.telefone_chave(telefone));
  end if;
  insert into atendimento_contatos (canal_id, telefone, telefone_chave, nome, nome_whatsapp, cliente_id)
  values (p_canal, v_fone, v_chave, nullif(trim(p_nome), ''), nullif(trim(p_nome_whatsapp), ''), v_cliente)
  on conflict (canal_id, telefone_chave) do update set
    telefone = case when p_nome_whatsapp is not null then excluded.telefone else atendimento_contatos.telefone end,
    nome = coalesce(atendimento_contatos.nome, excluded.nome),
    nome_whatsapp = coalesce(excluded.nome_whatsapp, atendimento_contatos.nome_whatsapp),
    cliente_id = coalesce(atendimento_contatos.cliente_id, excluded.cliente_id),
    updated_at = now()
  returning id into v_id;
  return v_id;
end $$;

/** A mensagem é do número da conversa: quem grava não precisa (nem pode) escolher. */
create or replace function public.tg_atendimento_mensagem_canal()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  select canal_id into new.canal_id from atendimento_conversas where id = new.conversa_id;
  return new;
end $$;
drop trigger if exists atendimento_mensagens_canal on public.atendimento_mensagens;
create trigger atendimento_mensagens_canal before insert on public.atendimento_mensagens
  for each row execute function public.tg_atendimento_mensagem_canal();

/** Mantém a linha da conversa em dia com a última mensagem. */
create or replace function public.tg_atendimento_mensagem()
returns trigger language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare c public.atendimento_conversas; v_nome text; v_resumo text;
begin
  v_resumo := coalesce(nullif(left(trim(new.texto), 160), ''),
    case new.tipo when 'imagem' then 'Foto' when 'audio' then 'Áudio' when 'video' then 'Vídeo' when 'documento' then 'Documento'
      when 'figurinha' then 'Figurinha' when 'localizacao' then 'Localização' when 'contato' then 'Contato' else 'Mensagem' end);
  update atendimento_conversas set
    ultima_mensagem = v_resumo, ultima_mensagem_em = new.created_at, ultimo_autor = new.autor,
    nao_lidas = case when new.direcao = 'entrada' then nao_lidas + 1 else nao_lidas end,
    primeira_resposta_em = case when new.direcao = 'saida' then coalesce(primeira_resposta_em, new.created_at) else primeira_resposta_em end,
    updated_at = now()
  where id = new.conversa_id returning * into c;
  update atendimento_contatos set ultima_interacao_em = new.created_at where id = c.contato_id
    returning coalesce(nome, nome_whatsapp, telefone) into v_nome;
  -- Conversa que a IA está conduzindo não precisa tocar o sino de ninguém.
  if new.direcao = 'entrada' and (c.responsavel_id is not null or not c.ia_ligada or c.status = 'aguardando_humano') then
    perform public.atendimento_avisar(c.id, v_nome || ' mandou mensagem', v_resumo, c.responsavel_id);
  end if;
  return new;
end $$;
drop trigger if exists atendimento_mensagens_resumir on public.atendimento_mensagens;
create trigger atendimento_mensagens_resumir after insert on public.atendimento_mensagens
  for each row execute function public.tg_atendimento_mensagem();

/* ════════════════════════════════════════════ 5. ações de quem atende */

create or replace function public.atendimento_iniciar(p_telefone text, p_nome text default null, p_cliente uuid default null, p_canal uuid default null)
returns uuid language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare v_eu uuid := privado.atendimento_eu(); v_meus uuid[] := privado.atendimento_canais_de(v_eu, 'atender'); v_canal uuid := p_canal; v_contato uuid; v_id uuid;
begin
  if cardinality(v_meus) = 0 then raise exception 'Nenhum número de WhatsApp liberado para você.' using errcode = 'P0001'; end if;
  if v_canal is null and cardinality(v_meus) = 1 then v_canal := v_meus[1]; end if;
  if v_canal is null then raise exception 'Escolha por qual número falar.' using errcode = 'P0001'; end if;
  if v_canal <> all (v_meus) then raise exception 'Este número não está liberado para você.' using errcode = 'P0001'; end if;
  v_contato := privado.atendimento_contato(v_canal, p_telefone, null, p_nome, p_cliente);
  select id into v_id from atendimento_conversas where contato_id = v_contato and status <> 'concluido';
  if v_id is null then
    insert into atendimento_conversas (canal_id, contato_id, status, responsavel_id) values (v_canal, v_contato, 'em_atendimento', v_eu) returning id into v_id;
    perform privado.atendimento_evento(v_id, 'aberta', 'abriu a conversa');
  end if;
  return v_id;
end $$;

/** Assumir pausa a IA: duas vozes na mesma conversa confundem o cliente. */
create or replace function public.atendimento_assumir(p_id uuid)
returns void language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare v_eu uuid := privado.atendimento_eu(); c public.atendimento_conversas := privado.atendimento_travar(p_id);
begin
  if c.responsavel_id = v_eu and c.status = 'em_atendimento' then return; end if;
  if c.responsavel_id is not null and c.responsavel_id <> v_eu and not privado.usuario_tem_permissao(v_eu, 'atendimento', 'aprovar') then
    raise exception 'Esta conversa já está com outra pessoa.' using errcode = 'P0001';
  end if;
  update atendimento_conversas set status = 'em_atendimento', responsavel_id = v_eu, ia_ligada = false, concluida_em = null, concluida_por = null, updated_at = now() where id = p_id;
  perform privado.atendimento_evento(p_id, 'assumida', 'assumiu a conversa');
end $$;

create or replace function public.atendimento_transferir(p_id uuid, p_usuario uuid, p_nota text default null)
returns void language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare v_eu uuid := privado.atendimento_eu(); c public.atendimento_conversas := privado.atendimento_travar(p_id); v_nome text;
begin
  if c.responsavel_id is not null and c.responsavel_id <> v_eu and not privado.usuario_tem_permissao(v_eu, 'atendimento', 'aprovar') then
    raise exception 'Só quem está atendendo ou a gestão transfere esta conversa.' using errcode = 'P0001';
  end if;
  if (select tipo from atendimento_canais where id = c.canal_id) = 'particular' then
    raise exception 'Conversa de número particular não é transferida.' using errcode = 'P0001';
  end if;
  if not privado.usuario_tem_permissao(p_usuario, 'atendimento', 'criar') then
    raise exception 'Escolha alguém com acesso ao atendimento.' using errcode = 'P0001';
  end if;
  update atendimento_conversas set status = 'em_atendimento', responsavel_id = p_usuario, ia_ligada = false, updated_at = now() where id = p_id;
  select nome_completo into v_nome from usuarios where id = p_usuario;
  perform privado.atendimento_evento(p_id, 'transferida', 'passou para ' || v_nome || coalesce(': ' || nullif(trim(p_nota), ''), ''));
  perform public.atendimento_avisar(p_id, 'Conversa de ' || (select coalesce(nome, nome_whatsapp, telefone) from atendimento_contatos where id = c.contato_id) || ' foi passada para você', coalesce(nullif(trim(p_nota), ''), c.ultima_mensagem, ''), p_usuario);
end $$;

/** Entra na fila do setor, sem responsável. Setor nulo devolve à fila do próprio número. */
create or replace function public.atendimento_transferir_setor(p_id uuid, p_setor uuid, p_nota text default null)
returns void language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare v_eu uuid := privado.atendimento_eu(); c public.atendimento_conversas := privado.atendimento_travar(p_id); v_nome text;
begin
  if c.responsavel_id is not null and c.responsavel_id <> v_eu and not privado.usuario_tem_permissao(v_eu, 'atendimento', 'aprovar') then
    raise exception 'Só quem está atendendo ou a gestão transfere esta conversa.' using errcode = 'P0001';
  end if;
  if (select tipo from atendimento_canais where id = c.canal_id) = 'particular' then
    raise exception 'Conversa de número particular não é transferida.' using errcode = 'P0001';
  end if;
  if p_setor is not null then
    select nome into v_nome from tarefas_setores where id = p_setor and ativo;
    if v_nome is null then raise exception 'Escolha o setor.' using errcode = 'P0001'; end if;
    if not exists (select 1 from tarefas_equipe e where p_setor = any (e.lidera || e.setor_id) and privado.usuario_tem_permissao(e.usuario_id, 'atendimento', 'criar')) then
      raise exception 'Ninguém do setor % tem acesso ao atendimento.', v_nome using errcode = 'P0001';
    end if;
  end if;
  update atendimento_conversas set status = 'aguardando_humano', setor_id = p_setor, responsavel_id = null, ia_ligada = false, updated_at = now() where id = p_id;
  perform privado.atendimento_evento(p_id, 'transferida', 'passou para ' || coalesce('o setor ' || v_nome, 'a fila do número') || coalesce(': ' || nullif(trim(p_nota), ''), ''));
  perform public.atendimento_avisar(p_id, 'Conversa na fila' || coalesce(' do setor ' || v_nome, ''), coalesce(nullif(trim(p_nota), ''), c.ultima_mensagem, ''));
end $$;

/** Devolver para a IA solta o responsável; pausar deixa a conversa na fila. */
create or replace function public.atendimento_ligar_ia(p_id uuid, p_ligada boolean)
returns void language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare c public.atendimento_conversas;
begin
  perform privado.atendimento_eu();
  c := privado.atendimento_travar(p_id);
  if c.status = 'concluido' then raise exception 'Reabra a conversa antes.' using errcode = 'P0001'; end if;
  if p_ligada and not (select ia_ativa from atendimento_config) then
    raise exception 'A IA está desligada nas configurações do atendimento.' using errcode = 'P0001';
  end if;
  if p_ligada and not exists (select 1 from atendimento_canais where id = c.canal_id and ia_ativa and tipo <> 'particular') then
    raise exception 'Este número não usa a IA.' using errcode = 'P0001';
  end if;
  update atendimento_conversas set ia_ligada = p_ligada,
    responsavel_id = case when p_ligada then null else responsavel_id end,
    status = case when p_ligada then 'ia' when status in ('ia', 'novo') then 'aguardando_humano' else status end,
    updated_at = now() where id = p_id;
  perform privado.atendimento_evento(p_id, 'ia', case when p_ligada then 'devolveu a conversa para a IA' else 'pausou a IA' end);
end $$;

create or replace function public.atendimento_marcar_lida(p_id uuid)
returns void language plpgsql security definer set search_path = public, privado, pg_temp as $$
begin
  perform privado.atendimento_eu('visualizar');
  perform privado.atendimento_travar(p_id, 'ver');
  update atendimento_conversas set nao_lidas = 0 where id = p_id and nao_lidas > 0;
end $$;

create or replace function public.atendimento_concluir(p_id uuid)
returns void language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare v_eu uuid := privado.atendimento_eu(); c public.atendimento_conversas := privado.atendimento_travar(p_id);
begin
  if c.status = 'concluido' then return; end if;
  update atendimento_conversas set status = 'concluido', concluida_em = now(), concluida_por = v_eu, ia_ligada = false, nao_lidas = 0, updated_at = now() where id = p_id;
  perform privado.atendimento_evento(p_id, 'concluida', 'concluiu a conversa');
end $$;

create or replace function public.atendimento_reabrir(p_id uuid)
returns void language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare v_eu uuid := privado.atendimento_eu(); c public.atendimento_conversas := privado.atendimento_travar(p_id);
begin
  if c.status <> 'concluido' then return; end if;
  if exists (select 1 from atendimento_conversas where contato_id = c.contato_id and status <> 'concluido') then
    raise exception 'Este contato já tem outra conversa aberta.' using errcode = 'P0001';
  end if;
  update atendimento_conversas set status = 'em_atendimento', responsavel_id = v_eu, concluida_em = null, concluida_por = null, updated_at = now() where id = p_id;
  perform privado.atendimento_evento(p_id, 'reaberta', 'reabriu a conversa');
end $$;

/** Prioridade e etapa do funil. Nulo não mexe. */
create or replace function public.atendimento_classificar(p_id uuid, p_prioridade text default null, p_etapa text default null)
returns void language plpgsql security definer set search_path = public, privado, pg_temp as $$
begin
  perform privado.atendimento_eu();
  perform privado.atendimento_travar(p_id);
  update atendimento_conversas set prioridade = coalesce(p_prioridade, prioridade), etapa = coalesce(p_etapa, etapa), updated_at = now() where id = p_id;
end $$;

create or replace function public.atendimento_etiquetar(p_id uuid, p_etiqueta uuid, p_ligada boolean)
returns void language plpgsql security definer set search_path = public, privado, pg_temp as $$
begin
  perform privado.atendimento_eu();
  perform privado.atendimento_travar(p_id);
  if p_ligada then
    insert into atendimento_conversa_etiquetas (conversa_id, etiqueta_id) values (p_id, p_etiqueta)
    on conflict (conversa_id, etiqueta_id) do update set por_ia = false;
  else
    delete from atendimento_conversa_etiquetas where conversa_id = p_id and etiqueta_id = p_etiqueta;
  end if;
  update atendimento_conversas set updated_at = now() where id = p_id;
end $$;

create or replace function public.atendimento_anotar(p_id uuid, p_texto text)
returns void language plpgsql security definer set search_path = public, privado, pg_temp as $$
begin
  perform privado.atendimento_eu();
  perform privado.atendimento_travar(p_id);
  if length(trim(coalesce(p_texto, ''))) = 0 then raise exception 'Escreva a anotação.' using errcode = 'P0001'; end if;
  perform privado.atendimento_evento(p_id, 'nota', trim(p_texto));
end $$;

/** Nome e vínculo com o cadastro. `p_cliente` nulo desfaz o vínculo. */
create or replace function public.atendimento_salvar_contato(p_contato uuid, p_nome text, p_cliente uuid)
returns void language plpgsql security definer set search_path = public, privado, pg_temp as $$
begin
  perform privado.atendimento_eu();
  perform privado.atendimento_exigir_contato(p_contato);
  update atendimento_contatos set nome = nullif(trim(p_nome), ''), cliente_id = p_cliente, updated_at = now() where id = p_contato;
end $$;

/** Dado corrigido pela equipe; valor vazio apaga. */
create or replace function public.atendimento_salvar_dado(p_contato uuid, p_chave text, p_rotulo text, p_valor text)
returns void language plpgsql security definer set search_path = public, privado, pg_temp as $$
begin
  perform privado.atendimento_eu();
  perform privado.atendimento_exigir_contato(p_contato);
  if length(trim(coalesce(p_valor, ''))) = 0 then
    delete from atendimento_contato_dados where contato_id = p_contato and chave = p_chave;
  else
    insert into atendimento_contato_dados (contato_id, chave, rotulo, valor, origem) values (p_contato, p_chave, p_rotulo, trim(p_valor), 'equipe')
    on conflict (contato_id, chave) do update set valor = excluded.valor, rotulo = excluded.rotulo, origem = 'equipe', confianca = null, updated_at = now();
  end if;
end $$;

/** Quem pode atender: `usuarios` só é legível por quem administra contas. */
create or replace function public.atendimento_pessoas()
returns table (id uuid, nome text, atende boolean)
language plpgsql stable security definer set search_path = public, privado, pg_temp as $$
begin
  perform privado.atendimento_eu('visualizar');
  return query select u.id, u.nome_completo, privado.usuario_tem_permissao(u.id, 'atendimento', 'criar') from usuarios u
    where privado.usuario_tem_permissao(u.id, 'atendimento', 'criar')
       or exists (select 1 from atendimento_mensagens m where m.usuario_id = u.id)
    order by u.nome_completo;
end $$;

/** Setores para transferir e para dar acesso a um número, com quantos deles atendem. */
create or replace function public.atendimento_setores()
returns table (id uuid, nome text, cor text, atendentes int)
language plpgsql stable security definer set search_path = public, privado, pg_temp as $$
begin
  perform privado.atendimento_eu('visualizar');
  return query select s.id, s.nome, s.cor, (select count(*)::int from tarefas_equipe e
      where s.id = any (e.lidera || e.setor_id) and privado.usuario_tem_permissao(e.usuario_id, 'atendimento', 'criar'))
    from tarefas_setores s where s.ativo order by s.ordem, s.nome;
end $$;

/** O cadastro por trás do contato: veículos e OS, sem valores. */
create or replace function public.atendimento_cadastro(p_contato uuid)
returns jsonb language plpgsql stable security definer set search_path = public, privado, pg_temp as $$
declare v_cliente uuid;
begin
  -- Também chamada pelo motor da IA, com a chave de serviço (sem auth.uid()).
  if auth.uid() is not null then
    perform privado.atendimento_eu('visualizar');
    perform privado.atendimento_exigir_contato(p_contato, 'ver');
  end if;
  select cliente_id into v_cliente from atendimento_contatos where id = p_contato;
  if v_cliente is null then return null; end if;
  return (select jsonb_build_object(
    'id', c.id, 'nome', c.nome_razao, 'fantasia', c.nome_fantasia,
    'total_os', (select count(*) from ordens_servico o where o.cliente_id = c.id),
    'veiculos', coalesce((select jsonb_agg(jsonb_build_object('placa', v.placa, 'descricao', concat_ws(' ', v.marca, v.modelo, v.ano)) order by v.placa)
                          from (select * from veiculos where cliente_id = c.id and situacao = 'ativo' limit 30) v), '[]'),
    'ordens', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'numero', o.numero, 'placa', o.placa, 'status', o.status, 'final', o.final, 'aberta_em', o.aberta_em))
                        from (select o.id, o.numero, v.placa, s.nome status, s.is_final "final", o.aberta_em
                              from ordens_servico o join status_os s on s.id = o.status_id left join veiculos v on v.id = o.veiculo_id
                              where o.cliente_id = c.id order by s.is_final, o.aberta_em desc limit 6) o), '[]'))
    from clientes c where c.id = v_cliente);
end $$;

/* ═════════════════════════════════════════ 6. gestão e configuração */

create or replace function public.atendimento_responder_duvida(p_id uuid, p_resposta text, p_pergunta text default null)
returns void language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare v_eu uuid := privado.atendimento_eu('aprovar'); d public.atendimento_duvidas; v_resposta uuid;
begin
  select * into d from atendimento_duvidas where id = p_id for update;
  if d.id is null or d.status <> 'pendente' then raise exception 'Esta dúvida já foi revisada.' using errcode = 'P0001'; end if;
  if length(trim(coalesce(p_resposta, ''))) > 0 then
    insert into atendimento_respostas (pergunta, resposta, aprovada_por)
    values (coalesce(nullif(trim(p_pergunta), ''), d.pergunta), trim(p_resposta), v_eu) returning id into v_resposta;
  end if;
  update atendimento_duvidas set status = case when v_resposta is null then 'descartada' else 'respondida' end,
    resposta_id = v_resposta, revisada_por = v_eu, revisada_em = now() where id = p_id;
end $$;

/**
 * Números, servidor e provedores, sem devolver segredo nenhum. O particular de
 * outra pessoa aparece para a gestão só como existência (de quem é e se está
 * ligado): é o que ela precisa para desligar o de quem saiu.
 */
create or replace function public.atendimento_situacao()
returns jsonb language plpgsql stable security definer set search_path = public, privado, pg_temp as $$
declare v_eu uuid := privado.atendimento_eu('visualizar'); v_gere boolean := privado.usuario_tem_permissao(v_eu, 'atendimento', 'configurar');
  v_ver uuid[] := privado.atendimento_canais_de(v_eu, 'ver'); v_atender uuid[] := privado.atendimento_canais_de(v_eu, 'atender');
begin
  return jsonb_build_object(
    'canais', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'nome', k.nome, 'tipo', k.tipo, 'provedor', k.provedor, 'cor', k.cor, 'status', k.status,
        'meu', k.dono_id is not distinct from v_eu, 'dono', (select u.nome_completo from usuarios u where u.id = k.dono_id),
        'vejo', k.id = any (v_ver), 'atendo', k.id = any (v_atender), 'arquivado', k.arquivado_em is not null, 'ia_ativa', k.ia_ativa and k.tipo <> 'particular')
        || case when k.tipo <> 'particular' or k.dono_id = v_eu then jsonb_build_object('telefone', k.telefone, 'nome_perfil', k.nome_perfil, 'conferido_em', k.conferido_em,
             'ultima_entrada', k.ultima_entrada, 'ultima_saida', k.ultima_saida, 'ultimo_erro', k.ultimo_erro) else '{}' end
        || case when v_gere and k.tipo <> 'particular' then jsonb_build_object('orientacao', k.orientacao, 'ajustes', k.ajustes, 'webhook_token', k.webhook_token,
             'segredos_salvos', (select coalesce(jsonb_agg(x.key), '[]') from jsonb_each_text(k.segredos) x where x.value <> ''),
             'acessos', (select coalesce(jsonb_agg(jsonb_build_object('setor', a.setor_id, 'usuario', a.usuario_id, 'nivel', a.nivel)), '[]')
                         from atendimento_canal_acessos a where a.canal_id = k.id)) else '{}' end
        order by k.tipo = 'particular', k.created_at)
      from atendimento_canais k where v_gere or k.id = any (v_ver)), '[]'),
    'servidor', (select jsonb_build_object('pronto', url is not null and api_key is not null) || case when v_gere then jsonb_build_object('url', url, 'tem_chave', api_key is not null) else '{}' end
                 from atendimento_servidor),
    'permite_particular', (select permite_particular from atendimento_config),
    'provedores', coalesce((select jsonb_agg(jsonb_build_object('provedor', provedor, 'modelo', ambiente, 'tem_chave', app_key is not null) order by provedor)
      from integracoes where provedor in ('anthropic', 'openai', 'gemini')), '[]'),
    'tokens_hoje', public.atendimento_tokens_hoje());
end $$;

/** Endereço e chave da Evolution. Chave em branco mantém a que já estava. */
create or replace function public.atendimento_salvar_servidor(p_url text, p_chave text default null)
returns void language plpgsql security definer set search_path = public, privado, pg_temp as $$
begin
  perform privado.atendimento_eu('configurar');
  if coalesce(p_url, '') !~ '^https?://[^/\s]+' then raise exception 'Informe o endereço da Evolution com https://' using errcode = 'P0001'; end if;
  update atendimento_servidor set url = rtrim(trim(p_url), '/'), api_key = coalesce(nullif(trim(p_chave), ''), api_key), updated_at = now() where id = 1;
end $$;

/**
 * Cria (`p_id` nulo) ou altera um número da oficina. `p_acessos` é a lista
 * inteira: [{"setor": id, "nivel": "atender"}, {"usuario": id, "nivel": "ver"}].
 * Segredo em branco mantém o que já estava salvo.
 */
create or replace function public.atendimento_salvar_canal(
  p_id uuid, p_nome text, p_tipo text, p_acessos jsonb default '[]', p_cor text default null, p_ia boolean default true,
  p_orientacao text default null, p_provedor text default 'evolution', p_ajustes jsonb default '{}', p_segredos jsonb default '{}')
returns uuid language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare v_id uuid := p_id; v_novos jsonb;
begin
  perform privado.atendimento_eu('configurar');
  if p_tipo not in ('equipe', 'setor') then raise exception 'O número particular é ligado pela própria pessoa.' using errcode = 'P0001'; end if;
  if length(trim(coalesce(p_nome, ''))) = 0 then raise exception 'Dê um nome ao número.' using errcode = 'P0001'; end if;
  if p_tipo = 'setor' and jsonb_array_length(coalesce(p_acessos, '[]')) = 0 then
    raise exception 'Escolha pelo menos um setor ou uma pessoa.' using errcode = 'P0001';
  end if;
  if p_provedor = 'meta' and coalesce(p_ajustes->>'numero_id', '') = '' then
    raise exception 'Informe o identificador do número na Meta.' using errcode = 'P0001';
  end if;
  select coalesce(jsonb_object_agg(x.key, x.value), '{}') into v_novos from jsonb_each_text(coalesce(p_segredos, '{}')) x where trim(x.value) <> '';
  if v_id is null then
    insert into atendimento_canais (nome, tipo, provedor) values (trim(p_nome), p_tipo, p_provedor) returning id into v_id;
  end if;
  update atendimento_canais set nome = trim(p_nome), tipo = p_tipo, cor = coalesce(p_cor, cor), ia_ativa = coalesce(p_ia, true),
    orientacao = nullif(trim(p_orientacao), ''), ajustes = coalesce(p_ajustes, '{}'), segredos = segredos || v_novos,
    status = case when provedor = p_provedor then status else 'desconectado' end, provedor = p_provedor, updated_at = now()
  where id = v_id and tipo <> 'particular' and arquivado_em is null;
  if not found then raise exception 'Número não encontrado.' using errcode = 'P0001'; end if;
  delete from atendimento_canal_acessos where canal_id = v_id;
  if p_tipo = 'setor' then
    insert into atendimento_canal_acessos (canal_id, setor_id, usuario_id, nivel)
    select v_id, nullif(x->>'setor', '')::uuid, nullif(x->>'usuario', '')::uuid, coalesce(x->>'nivel', 'atender') from jsonb_array_elements(p_acessos) x;
  end if;
  return v_id;
end $$;

/** O número particular de quem chama: um por pessoa, criado na primeira vez. */
create or replace function public.atendimento_meu_numero()
returns uuid language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare v_eu uuid := privado.atendimento_eu(); v_id uuid;
begin
  select id into v_id from atendimento_canais where dono_id = v_eu and arquivado_em is null;
  if v_id is not null then return v_id; end if;
  if not (select permite_particular from atendimento_config) then
    raise exception 'A gestão não liberou número particular.' using errcode = 'P0001';
  end if;
  insert into atendimento_canais (nome, tipo, dono_id, ia_ativa) values ('Meu WhatsApp', 'particular', v_eu, false)
  on conflict (dono_id) where arquivado_em is null do update set updated_at = now() returning id into v_id;
  return v_id;
end $$;

/**
 * Tira o número do sistema. Particular some com as conversas: são da pessoa.
 * O da oficina com histórico é arquivado, porque o histórico é dela.
 */
create or replace function public.atendimento_remover_canal(p_id uuid)
returns text language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare v_eu uuid := privado.atendimento_eu(); k public.atendimento_canais;
begin
  select * into k from atendimento_canais where id = p_id and arquivado_em is null for update;
  if k.id is null or (k.dono_id is distinct from v_eu and not privado.usuario_tem_permissao(v_eu, 'atendimento', 'configurar')) then
    raise exception 'Número não encontrado.' using errcode = 'P0001';
  end if;
  if k.tipo = 'particular' or not exists (select 1 from atendimento_conversas where canal_id = p_id) then
    delete from atendimento_canais where id = p_id;
    return 'removido';
  end if;
  update atendimento_conversas set status = 'concluido', concluida_em = now(), concluida_por = v_eu, ia_ligada = false where canal_id = p_id and status <> 'concluido';
  update atendimento_canais set arquivado_em = now(), status = 'desconectado', segredos = '{}', updated_at = now() where id = p_id;
  return 'arquivado';
end $$;

create or replace function public.atendimento_tokens_hoje()
returns bigint language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(sum(coalesce(tokens_entrada, 0) + coalesce(tokens_saida, 0)), 0)::bigint from atendimento_execucoes
  where created_at >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'
$$;

/** Números do período, sem os particulares. Tudo que não tem base para calcular volta nulo. */
create or replace function public.atendimento_indicadores(p_de date, p_ate date, p_canal uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public, privado, pg_temp as $$
declare v_de timestamptz := p_de::timestamp at time zone 'America/Sao_Paulo'; v_ate timestamptz := (p_ate + 1)::timestamp at time zone 'America/Sao_Paulo';
begin
  perform privado.atendimento_eu('aprovar');
  return (
    with k as (select id, nome, cor from atendimento_canais where tipo <> 'particular' and (p_canal is null or id = p_canal)),
         c as (select * from atendimento_conversas where created_at >= v_de and created_at < v_ate and canal_id in (select id from k)),
         e as (select x.* from atendimento_execucoes x join atendimento_conversas y on y.id = x.conversa_id
               where x.tipo = 'resposta' and x.created_at >= v_de and x.created_at < v_ate and y.canal_id in (select id from k)),
         -- conversa que terminou sem ninguém da equipe escrever nela
         sozinhas as (select c.id from c where c.status = 'concluido' and exists (select 1 from e where e.conversa_id = c.id and e.ok)
                        and not exists (select 1 from atendimento_mensagens m where m.conversa_id = c.id and m.autor = 'equipe'))
    select jsonb_build_object(
      'conversas', (select count(*) from c),
      'concluidas', (select count(*) from c where status = 'concluido'),
      'emergencias', (select count(*) from c where prioridade = 'emergencia'),
      'contatos_novos', (select count(*) from atendimento_contatos where created_at >= v_de and created_at < v_ate and canal_id in (select id from k)),
      'primeira_resposta_seg', (select round(percentile_cont(0.5) within group (order by extract(epoch from primeira_resposta_em - created_at))) from c where primeira_resposta_em is not null),
      'so_ia', (select count(*) from sozinhas),
      'ia_respostas', (select count(*) from e where ok),
      'ia_falhas', (select count(*) from e where not ok),
      'ia_encaminhou', (select count(*) from e where ok and encaminhou),
      'ia_duracao_ms', (select round(avg(duracao_ms)) from e where ok),
      'tokens', (select coalesce(sum(coalesce(tokens_entrada, 0) + coalesce(tokens_saida, 0)), 0) from e),
      'por_dia', (select coalesce(jsonb_agg(jsonb_build_object('dia', d::date, 'conversas', (select count(*) from c where (c.created_at at time zone 'America/Sao_Paulo')::date = d::date)) order by d), '[]')
                  from generate_series(p_de::timestamp, p_ate::timestamp, interval '1 day') d),
      'por_canal', (select coalesce(jsonb_agg(jsonb_build_object('nome', k.nome, 'cor', k.cor, 'conversas', (select count(*) from c where c.canal_id = k.id)) order by k.nome), '[]') from k),
      'por_intencao', (select coalesce(jsonb_agg(jsonb_build_object('chave', intencao, 'total', n) order by n desc), '[]') from (select intencao, count(*) n from c where intencao is not null group by 1) x),
      'por_sistema', (select coalesce(jsonb_agg(jsonb_build_object('chave', sistema, 'total', n) order by n desc), '[]') from (select sistema, count(*) n from c where sistema is not null and sistema <> 'nao_identificado' group by 1) x),
      'por_pessoa', (select coalesce(jsonb_agg(jsonb_build_object('nome', u.nome_completo, 'mensagens', n, 'conversas', k) order by n desc), '[]')
                     from (select usuario_id, count(*) n, count(distinct conversa_id) k from atendimento_mensagens
                           where autor = 'equipe' and usuario_id is not null and created_at >= v_de and created_at < v_ate and canal_id in (select id from k) group by 1) x join usuarios u on u.id = x.usuario_id)));
end $$;

/* ═══════════════════════════════════════════ 7. só para o servidor */

/**
 * Contato e conversa aberta de quem acabou de escrever, sem corrida. `p_nossa`
 * é resposta dada pelo próprio celular: gente falando, a IA para. Nulo quando o
 * número é de alguém que não está mais na oficina: não se guarda nada.
 */
create or replace function public.atendimento_receber(p_canal uuid, p_telefone text, p_nome text, p_nossa boolean default false)
returns jsonb language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare k public.atendimento_canais; v_contato uuid; c public.atendimento_conversas;
begin
  select * into k from atendimento_canais where id = p_canal and arquivado_em is null;
  if k.id is null or (k.dono_id is not null and not privado.usuario_tem_permissao(k.dono_id, 'atendimento', 'criar')) then return null; end if;
  v_contato := privado.atendimento_contato(p_canal, p_telefone, coalesce(p_nome, ''));
  perform 1 from atendimento_contatos where id = v_contato for update;
  select * into c from atendimento_conversas where contato_id = v_contato and status <> 'concluido';
  if c.id is null then
    insert into atendimento_conversas (canal_id, contato_id, ia_ligada, status, responsavel_id)
    values (p_canal, v_contato, not p_nossa and k.tipo <> 'particular' and k.ia_ativa and (select ia_ativa from atendimento_config),
            case when p_nossa or k.dono_id is not null then 'em_atendimento' else 'novo' end, k.dono_id) returning * into c;
  elsif p_nossa and c.status <> 'em_atendimento' then
    if c.ia_ligada then perform privado.atendimento_evento(c.id, 'ia', 'Alguém respondeu pelo celular e a IA parou', null); end if;
    update atendimento_conversas set ia_ligada = false, status = 'em_atendimento', updated_at = now() where id = c.id returning * into c;
  end if;
  return jsonb_build_object('conversa_id', c.id, 'contato_id', v_contato, 'ia_ligada', c.ia_ligada);
end $$;

/** O aparelho entrou. Falso quando o mesmo WhatsApp já está ligado em outro número daqui. */
create or replace function public.atendimento_canal_conectou(p_id uuid, p_telefone text, p_nome text)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update atendimento_canais set status = 'conectado', telefone = coalesce(nullif(p_telefone, ''), telefone), nome_perfil = coalesce(p_nome, nome_perfil),
    conferido_em = now(), ultimo_erro = null where id = p_id;
  return true;
exception when unique_violation then
  update atendimento_canais set status = 'erro', conferido_em = now(), ultimo_erro = 'Este WhatsApp já está ligado em outro número do sistema.' where id = p_id;
  return false;
end $$;

create or replace function public.atendimento_travar_ia(p_id uuid)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update atendimento_conversas set ia_trava_em = clock_timestamp()
  where id = p_id and (ia_trava_em is null or ia_trava_em < clock_timestamp() - interval '2 minutes');
  return found;
end $$;

/** Tira da IA e põe na fila de gente, com aviso. */
create or replace function public.atendimento_encaminhar(p_id uuid, p_motivo text)
returns void language plpgsql security definer set search_path = public, privado, pg_temp as $$
declare c public.atendimento_conversas; v_nome text;
begin
  select * into c from atendimento_conversas where id = p_id for update;
  if c.id is null or c.status in ('em_atendimento', 'concluido') then return; end if;
  if c.status <> 'aguardando_humano' then
    update atendimento_conversas set status = 'aguardando_humano', updated_at = now() where id = p_id;
    perform privado.atendimento_evento(p_id, 'encaminhada', p_motivo, null);
  end if;
  select coalesce(nome, nome_whatsapp, telefone) into v_nome from atendimento_contatos where id = c.contato_id;
  perform public.atendimento_avisar(p_id, v_nome || ' espera atendimento', p_motivo);
end $$;

/* ════════════════════════════════════════════════════════ 8. arquivos */

-- `<conversa>/<arquivo>`: lê o arquivo quem lê a conversa (a RLS dela vale aqui). 64 MB é o teto do WhatsApp para vídeo e documento.
insert into storage.buckets (id, name, public, file_size_limit)
values ('atendimento', 'atendimento', false, 67108864)
on conflict (id) do nothing;

drop policy if exists atendimento_storage_ler on storage.objects;
create policy atendimento_storage_ler on storage.objects for select to authenticated
  using (bucket_id = 'atendimento' and exists (select 1 from public.atendimento_conversas c where c.id::text = split_part(name, '/', 1)));
drop policy if exists atendimento_storage_enviar on storage.objects;
create policy atendimento_storage_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'atendimento' and (select public.tem_permissao('atendimento', 'criar'))
    and exists (select 1 from public.atendimento_conversas c where c.id::text = split_part(name, '/', 1)));

/* ═══════════════════════════════════════════════════ 9. RLS e execução */

do $$
declare t text; f record;
  c_servico text[] := array['atendimento_receber', 'atendimento_canal_conectou', 'atendimento_travar_ia', 'atendimento_encaminhar', 'atendimento_avisar'];
  v_ler text;
begin
  foreach t in array array['contatos', 'contato_dados', 'canais', 'conversas', 'mensagens', 'eventos', 'etiquetas', 'conversa_etiquetas',
                           'config', 'respostas', 'duvidas', 'plantao', 'acionamentos', 'execucoes', 'servidor', 'canal_acessos'] loop
    t := 'atendimento_' || t;
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop policy if exists atendimento_ler on public.%I', t);
    execute format('drop policy if exists atendimento_escrever on public.%I', t);
    -- segredo e acesso não se leem pela API: a tela usa atendimento_situacao()
    continue when t in ('atendimento_canais', 'atendimento_servidor', 'atendimento_canal_acessos');
    -- O que é de conversa segue a conversa, e a conversa segue o número.
    v_ler := case
      when t = 'atendimento_conversas' then ' and (canal_id = any ((select public.atendimento_meus_canais())::uuid[]) or responsavel_id = (select auth.uid()) or setor_id = any ((select public.atendimento_meus_setores())::uuid[]))'
      when t = 'atendimento_contatos' then ' and (canal_id = any ((select public.atendimento_meus_canais())::uuid[]) or exists (select 1 from public.atendimento_conversas c where c.contato_id = atendimento_contatos.id))'
      when t = 'atendimento_contato_dados' then ' and exists (select 1 from public.atendimento_contatos c where c.id = contato_id)'
      when t in ('atendimento_mensagens', 'atendimento_eventos', 'atendimento_conversa_etiquetas', 'atendimento_acionamentos') then ' and exists (select 1 from public.atendimento_conversas c where c.id = conversa_id)'
      when t in ('atendimento_duvidas', 'atendimento_execucoes') then ' and case when conversa_id is null then (select public.tem_permissao(''atendimento'', ''aprovar'')) else exists (select 1 from public.atendimento_conversas c where c.id = conversa_id) end'
      else '' end;
    execute format('create policy atendimento_ler on public.%I for select to authenticated using ((select public.tem_permissao(''atendimento'', ''visualizar''))', t) || v_ler || ')';
    execute format('grant select on public.%I to authenticated', t);
    if t in ('atendimento_etiquetas', 'atendimento_config', 'atendimento_plantao', 'atendimento_respostas') then
      execute format('create policy atendimento_escrever on public.%I for all to authenticated using ((select public.tem_permissao(''atendimento'', ''%s''))) with check ((select public.tem_permissao(''atendimento'', ''%2$s'')))',
        t, case when t = 'atendimento_respostas' then 'aprovar' else 'configurar' end);
      execute format('grant insert, update, delete on public.%I to authenticated', t);
    end if;
    if t in ('atendimento_conversas', 'atendimento_mensagens', 'atendimento_eventos', 'atendimento_duvidas')
       and exists (select 1 from pg_publication where pubname = 'supabase_realtime')
       and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;

  for f in select p.oid::regprocedure as assinatura, n.nspname, p.proname
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where (n.nspname = 'public' and (p.proname like 'atendimento\_%' or p.proname like 'tg\_atendimento\_%'))
              or (n.nspname = 'privado' and (p.proname like 'atendimento\_%' or p.proname = 'telefone_chave')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.assinatura);
    if f.nspname = 'public' then
      execute format('grant execute on function %s to service_role', f.assinatura);
      if f.proname <> all (c_servico) and f.proname not like 'tg\_%' then execute format('grant execute on function %s to authenticated', f.assinatura); end if;
    end if;
  end loop;
end $$;
