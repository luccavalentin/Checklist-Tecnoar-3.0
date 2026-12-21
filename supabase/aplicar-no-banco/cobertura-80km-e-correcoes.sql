-- ============================================================================
-- SOS Tecnoar — 6 migrações para colar no Supabase
-- ============================================================================
--    1. 20261002_sos_cobertura_80km.sql
--    2. 20261003_financeiro_recurso_de_permissao.sql
--    3. 20261004_garantir_cliente_veiculo_sem_ambiguidade.sql
--    4. 20261005_saida_patio_sem_ambiguidade.sql
--    5. 20261006_sos_reserva_atomica.sql
--    6. 20261007_sos_orcamento_versionado.sql
--
-- COMO USAR
--   1. Supabase → SQL Editor → New query.
--   2. Cole este arquivo inteiro e clique em Run.
--   3. Depois de aplicado, copie os arquivos para
--      supabase/historico-producao/ com o carimbo de data da aplicação.
--
-- É SEGURO RODAR?
--   Sim, e mais de uma vez: tudo é idempotente (create ... if not exists,
--   create or replace, insert ... where not exists). A suíte de testes aplica
--   as migrações duas vezes seguidas a cada execução para garantir isso.
--
-- NÃO EDITE AQUI. A fonte são as migrações; este arquivo é gerado por
--   node scripts/banco/gerar-arquivo-unico.mjs cobertura-80km-e-correcoes.sql 20261002
-- ============================================================================


-- ==========================================================================
-- ARQUIVO 1 de 6: 20261002_sos_cobertura_80km.sql
-- ==========================================================================

-- SOS Tecnoar — cobertura de 80 km, bases/filiais e política versionada.
-- Roda depois de 20261001_sos_motor_de_ondas.sql. Idempotente.
--
-- O QUE ESTAVA ERRADO
--
-- O despacho em ondas resolveu o "chamado gritado para todo mundo", mas
-- misturou em um único número três coisas que a operação precisa separar:
--
--   1. COBERTURA COMERCIAL  base/filial da oficina → caminhão parado.
--      Diz se o chamado PERTENCE à área prioritária da Tecnoar. É a regra de
--      negócio dos 80 km. Não depende de onde o mecânico está agora.
--   2. PROXIMIDADE OPERACIONAL  posição recente da equipe → caminhão.
--      Diz QUAL equipe é apta. É o que seleciona o candidato da onda.
--   3. PERCURSO E PREVISÃO  origem efetiva da saída → caminhão.
--      Diz QUANTO TEMPO leva: preparação + viagem.
--
-- Até aqui existia só a nº 2 (com a base do prestador como substituta quando
-- o GPS estava velho) e ela carregava, sozinha, o papel de regra comercial.
-- Consequências concretas:
--
--   * A oficina tinha UMA base (`sos_prestadores.base_*`). Filial não existia,
--     então "área da oficina" não tinha como ser medida de onde a oficina
--     realmente opera.
--   * `sos_config.raio_busca_km` nasceu com 80 na primeira migração, nunca foi
--     usado pelo despacho, e as ondas foram semeadas com 60. Dois raios, um
--     deles mentindo.
--   * A onda 6 alcançava 3000 km com `espera_seg = 0`: oferta final ilimitada,
--     herdada do comportamento antigo. Não havia limite total de busca.
--   * Editar a política mudava o despacho de chamados JÁ EM ANDAMENTO: não
--     havia versão.
--
-- O QUE ESTA MIGRAÇÃO FAZ
--
--   * `sos_bases`: filiais com coordenada e raio de cobertura próprio (80 km
--     de padrão). A oficina deixa de ter um ponto só.
--   * O chamado nasce sabendo sua cobertura: `cobertura_km`, qual base,
--     `dentro_cobertura`. A triagem e o app podem dizer a verdade antes de
--     prometer equipe.
--   * A oferta registra as três medidas separadas, mais o motivo da seleção.
--   * Política versionada (`sos_politica_versoes`): o chamado guarda a versão
--     com que foi despachado e a mantém até o fim. Editar publica uma versão
--     nova, que vale para os despachos seguintes.
--   * Versão 2, a desta especificação: Tecnoar na cobertura → reforço próprio
--     → parceiro autorizado → exceção da central. Sem onda ilimitada: a
--     expansão é uma onda DESLIGADA, que alguém precisa habilitar.
--   * Limite total de busca automática (`busca_limite_min`): estourado, a
--     central assume, com o motivo registrado.
--
-- A versão 1 (as ondas de 60 km) não é apagada: fica como histórico e continua
-- valendo para qualquer chamado que já tenha sido despachado com ela.
--
-- COMO VOLTAR ATRÁS
--   update public.sos_politica_versoes set vigente = (versao = 1);
-- Os chamados em andamento não mudam de versão — é o ponto do versionamento.

-- ======================================================= folga de cálculo
-- A comparação final de distância é feita em `numeric` (exata, não ponto
-- flutuante) e é INCLUSIVA: 80,00 km está dentro de um raio de 80 km.
-- `sos_distancia_km` arredonda em 2 casas, ou seja, 10 m.
--
-- Esta tolerância NÃO afrouxa a regra: ela existe para a caixa retangular que
-- pré-filtra candidatos antes do cálculo exato. A caixa usa 111,045 km por
-- grau de latitude, que é a média — o valor real varia de 110,57 a 111,69.
-- Sem folga, um candidato exatamente no limite pode ser descartado pela
-- aproximação, antes de a fórmula exata opinar. A caixa erra para mais; quem
-- decide é sempre o cálculo exato.
create or replace function public.sos_tolerancia_km()
returns numeric language sql immutable parallel safe as $$ select 0.01::numeric $$;

comment on function public.sos_tolerancia_km() is
  'Folga de 10 m (uma casa de arredondamento de sos_distancia_km). Usada para alargar a caixa de pré-filtro, nunca para afrouxar o limite do raio.';

-- Margem relativa da caixa de pré-filtro: 2% cobre a variação do grau de
-- latitude e a diferença entre a caixa equirretangular e a haversine.
create or replace function public.sos_caixa_folga()
returns numeric language sql immutable parallel safe as $$ select 1.02::numeric $$;

-- ============================================================== bases
-- Onde a oficina opera. A cobertura comercial é medida daqui, não da posição
-- do mecânico. Cada base tem seu raio: a matriz cobre 80 km, uma filial nova
-- pode cobrir menos enquanto não tem equipe.
create table if not exists public.sos_bases (
  id                uuid primary key default gen_random_uuid(),
  prestador_id      uuid not null references public.sos_prestadores(id) on delete cascade,
  nome              text not null,
  latitude          double precision,
  longitude         double precision,
  municipio         text,
  uf                text,
  -- O raio de cobertura DESTA base. Padrão da especificação: 80 km.
  raio_cobertura_km numeric not null default 80 check (raio_cobertura_km > 0),
  -- A base de referência do prestador (uma por prestador).
  principal         boolean not null default false,
  ativo             boolean not null default true,
  observacoes       text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create unique index if not exists sos_bases_principal_uk
  on public.sos_bases (prestador_id) where principal and ativo;
create index if not exists sos_bases_prestador_ix
  on public.sos_bases (prestador_id) where ativo;
-- A busca de cobertura varre por coordenada.
create index if not exists sos_bases_coord_ix
  on public.sos_bases (latitude, longitude) where ativo;

create or replace function public.sos_bases_antes()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  new.nome := nullif(trim(new.nome), '');
  if new.nome is null then raise exception 'Dê um nome à base.'; end if;
  new.uf := upper(nullif(trim(new.uf), ''));
  -- Base sem coordenada não mede cobertura: é cadastro administrativo.
  if (new.latitude is null) <> (new.longitude is null) then
    raise exception 'Informe latitude e longitude juntas.';
  end if;
  return new;
end;
$$;

drop trigger if exists sos_bases_antes on public.sos_bases;
create trigger sos_bases_antes
  before insert or update on public.sos_bases
  for each row execute function public.sos_bases_antes();

-- A base que cada prestador já tinha vira a primeira linha de `sos_bases`.
-- Só para quem ainda não tem base cadastrada: reexecução não duplica.
insert into public.sos_bases
  (prestador_id, nome, latitude, longitude, municipio, uf, raio_cobertura_km, principal, observacoes)
select
  p.id,
  case when p.tipo = 'proprio' then 'Matriz' else 'Base' end
    || coalesce(' — ' || p.base_municipio, ''),
  p.base_latitude, p.base_longitude, p.base_municipio, p.base_uf,
  -- O raio da oficina vem de `sos_config.raio_busca_km` (nasceu 80). O do
  -- parceiro é o compromisso que ele já tinha assinado.
  case when p.tipo = 'proprio'
       then coalesce((select greatest(raio_busca_km, 1) from public.sos_config where singleton), 80)
       else greatest(p.raio_atuacao_km, 1) end,
  true,
  'Criada de sos_prestadores.base_* pela migração 20261002.'
from public.sos_prestadores p
where not exists (select 1 from public.sos_bases b where b.prestador_id = p.id);

-- ======================================================= cobertura comercial
-- Distância da base/filial mais próxima do prestador até o caminhão parado, e
-- se isso cai dentro do raio de cobertura DAQUELA base.
--
-- Prestador sem base com coordenada devolve linha nenhuma: cobertura
-- desconhecida é diferente de cobertura zero, e quem chama trata isso.
create or replace function public.sos_cobertura(
  p_lat double precision, p_lng double precision, p_prestador uuid default null
)
returns table (base_id uuid, base_nome text, km numeric, raio_km numeric, dentro boolean)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select b.id, b.nome, d.km, b.raio_cobertura_km,
         d.km <= b.raio_cobertura_km
  from public.sos_bases b
  cross join lateral (
    select public.sos_distancia_km(b.latitude, b.longitude, p_lat, p_lng) as km
  ) d
  where b.ativo
    and b.latitude is not null and b.longitude is not null
    and p_lat is not null and p_lng is not null
    and b.prestador_id = coalesce(p_prestador, public.sos_prestador_proprio())
  -- A base mais próxima manda. Empate pela principal.
  order by d.km, b.principal desc
  limit 1
$$;

comment on function public.sos_cobertura(double precision, double precision, uuid) is
  'Cobertura comercial: base/filial mais próxima → caminhão. Inclusiva no limite (80,00 km está dentro de 80 km).';

-- ============================================== cobertura gravada no chamado
alter table public.sos_chamados
  add column if not exists cobertura_km numeric;
alter table public.sos_chamados
  add column if not exists cobertura_base_id uuid references public.sos_bases(id) on delete set null;
-- null = desconhecida (sem coordenada no chamado, ou sem base cadastrada).
alter table public.sos_chamados
  add column if not exists dentro_cobertura boolean;
-- A versão da política com que ESTE chamado é despachado, do início ao fim.
alter table public.sos_chamados
  add column if not exists politica_versao integer;
-- Por que a busca automática parou e a central precisa assumir.
alter table public.sos_chamados
  add column if not exists excecao_motivo text;

comment on column public.sos_chamados.cobertura_km is
  'Base/filial mais próxima da Tecnoar → caminhão. Medida comercial: NÃO é a distância do mecânico.';
comment on column public.sos_chamados.politica_versao is
  'Versão de sos_politica_despacho atribuída no primeiro despacho. Não muda quando a central publica uma versão nova.';

-- O cálculo entra no gatilho que já existe, para valer em todo caminho de
-- criação (app do cliente, central, mecânico em campo) e também quando a
-- localização é corrigida — ponto ajustado no mapa muda a cobertura.
--
-- A base desta versão é a de 20260914 (contrato do frotista e trava do
-- orçamento aprovado). Reescrever um gatilho obriga a reescrever TUDO que ele
-- já fazia: o único acréscimo aqui é o bloco da cobertura, no fim.
create or replace function public.sos_chamados_antes()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_ct  public.sos_contratos;
  v_cob record;
begin
  if tg_op = 'INSERT' then
    new.protocolo := 'SOS-' || to_char(now() at time zone 'America/Sao_Paulo', 'YYYY') || '-' || lpad(new.numero::text, 6, '0');
    new.espera_desde := coalesce(new.espera_desde, now());
    -- Frotista com contrato: prazo de chegada e prioridade mínima do contrato.
    v_ct := public.sos_contrato_vigente(new.cliente_id);
    if v_ct.id is not null then
      new.contrato_id := v_ct.id;
      new.sla_chegada_min := v_ct.prazo_chegada_min;
      if new.prioridade < v_ct.prioridade then new.prioridade := v_ct.prioridade; end if;
    end if;
  else
    -- Nova espera (voltou para a fila, ou foi atribuído a outro mecânico):
    -- o prazo de aceite recomeça e os avisos do vigia zeram.
    if new.status in ('recebido', 'procurando_mecanico')
       and (new.mecanico_id is distinct from old.mecanico_id or old.status not in ('recebido', 'procurando_mecanico')) then
      new.espera_desde := now();
      new.alerta_nivel := 0;
      new.alerta_em := null;
    end if;
    -- Saída para o cliente: guarda a previsão e a distância iniciais (base do
    -- "atrasado" e da taxa de deslocamento).
    if new.status = 'a_caminho' and old.status is distinct from 'a_caminho' then
      new.eta_inicial_min := new.eta_min;
      new.distancia_inicial_km := new.distancia_km;
      new.atraso_avisado_em := null;
      new.sinal_avisado_em := null;
    elsif new.mecanico_id is distinct from old.mecanico_id then
      new.eta_inicial_min := null;
      new.distancia_inicial_km := null;
      new.atraso_avisado_em := null;
      new.sinal_avisado_em := null;
    end if;
    -- Com a regra ligada, o serviço só começa com o orçamento aprovado.
    if new.status = 'servico_iniciado' and old.status is distinct from 'servico_iniciado'
       and new.orcamento_status is distinct from 'aprovado'
       and coalesce((select exigir_aprovacao_orcamento from public.sos_config where singleton), false) then
      raise exception 'Envie o orçamento e aguarde o cliente aprovar antes de iniciar o serviço.';
    end if;
  end if;

  -- COBERTURA COMERCIAL (acréscimo de 20261002): no nascimento do chamado e a
  -- cada correção de ponto, porque mover o pino no mapa muda a área.
  if tg_op = 'INSERT'
     or new.latitude is distinct from old.latitude
     or new.longitude is distinct from old.longitude then
    new.cobertura_km := null;
    new.cobertura_base_id := null;
    new.dentro_cobertura := null;
    if new.latitude is not null and new.longitude is not null then
      select * into v_cob from public.sos_cobertura(new.latitude, new.longitude, null);
      -- Sem base com coordenada, os três campos ficam nulos: cobertura
      -- DESCONHECIDA, que o despacho trata diferente de "fora da área".
      if found then
        new.cobertura_km := v_cob.km;
        new.cobertura_base_id := v_cob.base_id;
        new.dentro_cobertura := v_cob.dentro;
      end if;
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

-- Chamados que já existem recebem a cobertura de agora, sem mexer no resto.
update public.sos_chamados c
set cobertura_km = x.km, cobertura_base_id = x.base_id, dentro_cobertura = x.dentro
from (
  select c2.id, k.km, k.base_id, k.dentro
  from public.sos_chamados c2
  cross join lateral public.sos_cobertura(c2.latitude, c2.longitude, null) k
  where c2.latitude is not null and c2.longitude is not null and c2.cobertura_km is null
) x
where c.id = x.id;

-- ================================================= limite total de busca
-- Quanto tempo a busca automática tem, no total, antes de a central assumir.
-- Sem isto, uma política com muitas ondas mantém o motorista esperando o robô
-- indefinidamente.
alter table public.sos_config
  add column if not exists busca_limite_min integer not null default 12
  check (busca_limite_min > 0);

comment on column public.sos_config.busca_limite_min is
  'Limite total da busca automática, em minutos, contado da entrada na fila. Estourado, o chamado vai para a exceção da central.';

-- ================================================= política versionada
create table if not exists public.sos_politica_versoes (
  versao      integer primary key,
  nome        text not null,
  vigente     boolean not null default false,
  observacoes text,
  criada_em   timestamptz not null default now(),
  criada_por  uuid references public.usuarios(id) on delete set null
);

-- Uma versão vigente de cada vez.
create unique index if not exists sos_politica_versoes_vigente_uk
  on public.sos_politica_versoes ((true)) where vigente;

alter table public.sos_politica_despacho
  add column if not exists versao integer not null default 1;
-- A onda só vale para chamado DENTRO da cobertura comercial. Falso = onda de
-- expansão, que também atende chamado fora da área (e por isso nasce
-- desligada: ampliar área é decisão, não herança).
alter table public.sos_politica_despacho
  add column if not exists exige_cobertura boolean not null default false;

comment on column public.sos_politica_despacho.exige_cobertura is
  'true = onda só para chamado dentro da cobertura comercial. false = onda de expansão, vale também fora da área.';

-- A ordem passa a ser única POR VERSÃO (duas versões têm, as duas, uma onda 1).
-- O índice mantém o nome de 20260930 de propósito: aquela migração o cria com
-- `if not exists`, que olha só o nome — assim, reaplicar o histórico inteiro
-- não tenta recriar a regra antiga por cima desta.
drop index if exists public.sos_politica_ordem_uk;
create unique index if not exists sos_politica_ordem_uk
  on public.sos_politica_despacho (versao, ordem) where ativo;

-- A política que já estava no banco é a versão 1.
insert into public.sos_politica_versoes (versao, nome, vigente, observacoes)
select 1, 'Ondas de 60 km (original)', false,
       'Política semeada por 20260930. Mantida como histórico: chamados despachados com ela seguem com ela.'
where not exists (select 1 from public.sos_politica_versoes where versao = 1);

-- ============================================ versão 2: a política de 80 km
-- As etapas da especificação (SOS-CLIENTE 1.0, seção 6.2):
--
--   1. Prioridade própria   equipe Tecnoar apta, dentro da cobertura
--   2. Reforço próprio      mesma cobertura, equipe sem posição recente
--   3. Reforço autorizado   parceiros permitidos pela política
--   4. Exceção da central   não é onda: é o fim da busca automática
--
-- A onda de expansão (ordem 5) existe cadastrada e DESLIGADA. Ela é o único
-- caminho automático para chamado fora dos 80 km; enquanto ninguém a habilita,
-- esse chamado vai direto para a central, com o motivo registrado.
insert into public.sos_politica_versoes (versao, nome, vigente, observacoes)
select 2, 'Cobertura de 80 km (SOS-CLIENTE 1.0)', true,
       'Prioridade própria na cobertura, reforço próprio, parceiro autorizado e exceção da central. Sem oferta final ilimitada.'
where not exists (select 1 from public.sos_politica_versoes where versao = 2);

-- Enquanto a versão 2 entra, a 1 deixa de ser a vigente.
update public.sos_politica_versoes set vigente = false
where versao <> 2 and vigente
  and exists (select 1 from public.sos_politica_versoes where versao = 2 and vigente);

insert into public.sos_politica_despacho
  (versao, ordem, nome, tipo_prestador, niveis, raio_min_km, raio_max_km, situacoes,
   espera_seg, max_ofertas, aceita_sem_posicao, exige_cobertura, ativo, observacoes)
select * from (values
  (2, 1, 'Tecnoar na cobertura', 'proprio'::public.sos_tipo_prestador, '{}'::public.sos_nivel_prestador[],
      0::numeric, 80::numeric, '{disponivel}'::public.sos_situacao_mecanico[], 90, 0, false, true, true,
      'A janela exclusiva da Tecnoar: equipe própria disponível, com posição conhecida, a até 80 km do caminhão.'),
  (2, 2, 'Tecnoar — reforço', 'proprio', '{}',
      0, 80, '{disponivel,pausa,em_atendimento}', 90, 0, true, true, true,
      'Ninguém com posição recente na cobertura: chama a equipe própria inclusive em pausa, terminando, ou com o app fechado. A base do prestador entra como estimativa identificada, nunca como posição ao vivo.'),
  (2, 3, 'Parceiro autorizado', 'parceiro', '{}',
      0, 80, '{disponivel,pausa}', 120, 0, false, true, true,
      'Só depois de a Tecnoar não produzir aceite: parceiro credenciado, dentro da cobertura e do raio que ele assinou.'),
  (2, 5, 'Expansão autorizada', null, '{}',
      0, 250, '{disponivel,pausa}', 120, 0, true, false, false,
      'DESLIGADA de propósito. É o único caminho automático para chamado fora dos 80 km. Habilitar é decisão da gestão, e fica na auditoria.')
) as v(versao, ordem, nome, tipo_prestador, niveis, raio_min_km, raio_max_km, situacoes,
       espera_seg, max_ofertas, aceita_sem_posicao, exige_cobertura, ativo, observacoes)
where not exists (select 1 from public.sos_politica_despacho where versao = 2);

create or replace function public.sos_politica_vigente()
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    (select versao from public.sos_politica_versoes where vigente limit 1),
    (select max(versao) from public.sos_politica_despacho),
    1)
$$;

-- ===================================================== oferta: as 3 medidas
do $$ begin
  create type public.sos_origem_distancia as enum ('posicao', 'base', 'sem');
exception when duplicate_object then null; end $$;

alter table public.sos_ofertas
  add column if not exists distancia_origem public.sos_origem_distancia not null default 'posicao';
-- Posição recente da equipe → caminhão. null = sem posição válida.
alter table public.sos_ofertas
  add column if not exists proximidade_km numeric;
-- Base/filial do prestador → caminhão.
alter table public.sos_ofertas
  add column if not exists cobertura_km numeric;
alter table public.sos_ofertas
  add column if not exists politica_versao integer;
-- Em texto, por que esta pessoa foi escolhida (seção 11 da especificação).
alter table public.sos_ofertas
  add column if not exists motivo_selecao text;

comment on column public.sos_ofertas.distancia_origem is
  'De onde saiu distancia_km: posicao = GPS recente da equipe; base = estimativa pela base do prestador; sem = sem distância conhecida.';

-- Ofertas antigas: `por_base` já dizia a origem.
update public.sos_ofertas
set distancia_origem = case when por_base then 'base' else 'posicao' end::public.sos_origem_distancia
where distancia_origem = 'posicao' and por_base;

-- ============================================================ candidatos
-- Reescrita de 20261001 com as três medidas separadas e a caixa com folga.
--
-- O raio da onda (`raio_min_km`/`raio_max_km`) é sobre a PROXIMIDADE
-- OPERACIONAL: quem está perto do caminhão agora. A cobertura comercial do
-- chamado é decidida antes, em `sos_despachar`, por `exige_cobertura` — são
-- gates independentes, e é isso que impede trocar "raio" por outra medida
-- sem ninguém notar.
--
-- Por que um nome novo: `sos_candidatos` é criada por 20261001 com um conjunto
-- de colunas menor. Trocar o tipo de retorno de uma função existente faria
-- `create or replace` daquela migração falhar se o histórico fosse reaplicado
-- inteiro. Então a função rica é esta, e `sos_candidatos` passa a delegar
-- nela, mantendo exatamente a assinatura antiga — um só lugar decide quem é
-- candidato.
create or replace function public.sos_candidatos_medidos(p_chamado uuid, p_politica uuid)
returns table (
  mecanico_id uuid, prestador_id uuid, nome text, prestador text,
  tipo public.sos_tipo_prestador, nivel public.sos_nivel_prestador,
  situacao public.sos_situacao_mecanico, distancia_km numeric, eta_min integer,
  por_base boolean, afinidade boolean, atendimentos_hoje integer, nota_media numeric,
  pontuacao numeric,
  distancia_origem public.sos_origem_distancia, proximidade_km numeric, cobertura_km numeric,
  motivo_selecao text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with c as (select * from public.sos_chamados where id = p_chamado),
  pol as (select * from public.sos_politica_despacho where id = p_politica),
  cfg as (select velocidade_media_kmh, posicao_valida_min from public.sos_config where singleton),
  -- Retângulo em volta do veículo parado, com folga: ele só PRÉ-filtra, e
  -- errar para mais é de graça (o cálculo exato vem depois). Errar para menos
  -- descartaria silenciosamente quem está na fronteira dos 80 km.
  caixa as (
    select
      pol.raio_max_km * public.sos_caixa_folga() + public.sos_tolerancia_km() as alcance,
      c.latitude, c.longitude
    from c cross join pol
  ),
  limites as (
    select
      caixa.latitude  - caixa.alcance / 111.045 as lat_min,
      caixa.latitude  + caixa.alcance / 111.045 as lat_max,
      caixa.longitude - caixa.alcance / (111.045 * greatest(cos(radians(caixa.latitude)), 0.01)) as lng_min,
      caixa.longitude + caixa.alcance / (111.045 * greatest(cos(radians(caixa.latitude)), 0.01)) as lng_max
    from caixa
  ),
  -- Palavras que ligam o problema relatado às especialidades cadastradas.
  chave as (
    select case c.tipo_ocorrencia::text
      when 'freios' then '(frei|pneum|ar compr)'
      when 'pane_eletrica' then '(el[eé]tr|bateria)'
      when 'nao_liga' then '(el[eé]tr|bateria|partida|motor)'
      when 'roda_pneu' then '(pneu|roda|borrach)'
      when 'mecanico' then '(mec[aâ]n|motor|suspens|transmiss)'
      when 'vazamento' then '(vazam|hidr|pneum|arrefec)'
      when 'parado' then '(mec[aâ]n|motor|frei|el[eé]tr)'
      else null end as rx
    from c
  ),
  base as (
    select
      m.usuario_id, m.prestador_id, u.nome_completo, p.nome as prestador_nome,
      p.tipo, p.nivel, m.situacao,
      (m.posicao_em > now() - make_interval(mins => cfg.posicao_valida_min)) as posicao_boa,
      -- MEDIDA 2: proximidade operacional. Só com GPS recente.
      case when m.posicao_em > now() - make_interval(mins => cfg.posicao_valida_min)
           then public.sos_distancia_km(m.latitude, m.longitude, c.latitude, c.longitude)
      end as prox,
      -- MEDIDA 1: cobertura do prestador deste candidato (base/filial mais
      -- próxima; cai para o ponto antigo do prestador se ele não tem base).
      coalesce(
        (select k.km from public.sos_cobertura(c.latitude, c.longitude, p.id) k),
        public.sos_distancia_km(p.base_latitude, p.base_longitude, c.latitude, c.longitude)
      ) as cob,
      p.raio_atuacao_km, pol.raio_min_km, pol.raio_max_km, pol.aceita_sem_posicao,
      cfg.velocidade_media_kmh,
      (select string_agg(e.nome, ', ') from public.usuario_especialidades ue
         join public.especialidades e on e.id = ue.especialidade_id where ue.usuario_id = u.id) as especialidades,
      chave.rx,
      (select count(*)::int from public.sos_chamados x where x.mecanico_id = u.id
         and x.recebido_em > date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo') as hoje,
      (select round(avg(x.avaliacao_nota), 1) from public.sos_chamados x
         where x.mecanico_id = u.id and x.avaliacao_nota is not null) as nota
    from public.sos_mecanicos m
    join public.usuarios u on u.id = m.usuario_id and u.situacao = 'ativo'
    join public.sos_prestadores p on p.id = m.prestador_id
    cross join c cross join pol cross join cfg cross join limites cross join chave
    where m.aceita_sos
      and m.situacao = any (pol.situacoes)
      and p.situacao = 'ativo'
      and (pol.tipo_prestador is null or p.tipo = pol.tipo_prestador)
      and (cardinality(pol.niveis) = 0 or p.nivel = any (pol.niveis))
      -- Parceiro de borracharia não recebe pane elétrica.
      and (cardinality(p.atende_tipos) = 0 or c.tipo_ocorrencia = any (p.atende_tipos))
      -- Quem já está com um socorro em andamento não recebe outro.
      and not exists (select 1 from public.sos_chamados x
                      where x.mecanico_id = m.usuario_id
                        and x.status in ('a_caminho', 'no_local', 'servico_iniciado'))
      and not exists (select 1 from public.sos_recusas r
                      where r.chamado_id = p_chamado and r.mecanico_id = m.usuario_id)
      -- Já recebeu oferta deste chamado numa onda anterior: não repete.
      and not exists (select 1 from public.sos_ofertas o
                      where o.chamado_id = p_chamado and o.mecanico_id = m.usuario_id)
      -- PRÉ-FILTRO pela caixa com folga.
      and (
        (m.posicao_em > now() - make_interval(mins => cfg.posicao_valida_min)
         and m.latitude between limites.lat_min and limites.lat_max
         and m.longitude between limites.lng_min and limites.lng_max)
        or (coalesce(m.posicao_em, '-infinity'::timestamptz) <= now() - make_interval(mins => cfg.posicao_valida_min)
            and p.base_latitude between limites.lat_min and limites.lat_max
            and p.base_longitude between limites.lng_min and limites.lng_max)
        or (pol.aceita_sem_posicao
            and coalesce(m.posicao_em, '-infinity'::timestamptz) <= now() - make_interval(mins => cfg.posicao_valida_min)
            and (p.base_latitude is null or p.base_longitude is null))
      )
  ),
  medido as (
    select b.*,
      -- A distância que SELECIONA. Com GPS recente é a proximidade; sem ela, a
      -- base entra como estimativa — e isso fica marcado na oferta, porque
      -- base não é posição ao vivo (critério A03).
      coalesce(b.prox, b.cob) as dist,
      case when b.prox is not null then 'posicao'
           when b.cob is not null then 'base'
           else 'sem' end::public.sos_origem_distancia as origem
    from base b
  ),
  elegivel as (
    select m.*,
      case when m.dist is not null then greatest(1, ceil(m.dist / m.velocidade_media_kmh * 60))::int end as eta,
      coalesce(m.rx is not null and m.especialidades ~* m.rx, false) as afin
    from medido m
    where
      -- Com distância conhecida, tem de estar na faixa da onda. Comparação
      -- inclusiva em numeric: 80,00 km entra num raio de 80 km.
      (m.dist is not null and m.dist >= m.raio_min_km and m.dist <= m.raio_max_km
       -- `raio_atuacao_km` é o compromisso do PARCEIRO. A Tecnoar vai onde a
       -- central mandar: quem limita a própria equipe é a onda, não o cadastro.
       and (m.tipo = 'proprio' or m.dist <= m.raio_atuacao_km))
      -- Sem distância nenhuma, só nas ondas que aceitam.
      or (m.dist is null and m.aceita_sem_posicao)
  )
  select
    e.usuario_id, e.prestador_id, e.nome_completo, e.prestador_nome,
    e.tipo, e.nivel, e.situacao, e.dist, e.eta,
    e.origem = 'base', e.afin, e.hoje, e.nota,
    -- Quanto maior, melhor. Distância pesa mais; prestador próprio e
    -- especialidade desempatam forte. Sem distância, perde para quem tem.
    round((
      case e.situacao when 'disponivel' then 100 when 'pausa' then 20 when 'em_atendimento' then 10 else 0 end
      + case when e.dist is null then -20 else greatest(0, 80 - e.dist) end
      + case when e.tipo = 'proprio' then 40 else 0 end
      + case e.nivel when 'ouro' then 15 when 'prata' then 8 else 0 end
      + case when e.afin then 25 else 0 end
      - e.hoje * 4
      + coalesce(e.nota, 3) * 2
    )::numeric, 1),
    e.origem, e.prox, e.cob,
    -- O motivo, em português, para a linha do tempo e o relatório.
    concat_ws(' · ',
      case e.origem
        when 'posicao' then 'a ' || trim(to_char(e.dist, 'FM999990.0')) || ' km (posição recente)'
        when 'base' then 'a ' || trim(to_char(e.dist, 'FM999990.0')) || ' km (estimativa pela base)'
        else 'sem posição conhecida' end,
      case when e.afin then 'especialidade compatível' end,
      case e.situacao when 'disponivel' then null else 'situação: ' || e.situacao::text end,
      case when e.tipo = 'proprio' then 'equipe própria' else 'parceiro ' || e.nivel::text end
    )
  from elegivel e
  order by 14 desc, e.dist asc nulls last, e.nome_completo
$$;

-- A assinatura que a central e o despacho já conheciam, agora servida pela
-- função acima. Mesmas colunas, mesma ordem: nada a mudar em quem chamava.
create or replace function public.sos_candidatos(p_chamado uuid, p_politica uuid)
returns table (
  mecanico_id uuid, prestador_id uuid, nome text, prestador text,
  tipo public.sos_tipo_prestador, nivel public.sos_nivel_prestador,
  situacao public.sos_situacao_mecanico, distancia_km numeric, eta_min integer,
  por_base boolean, afinidade boolean, atendimentos_hoje integer, nota_media numeric,
  pontuacao numeric
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select mecanico_id, prestador_id, nome, prestador, tipo, nivel, situacao,
         distancia_km, eta_min, por_base, afinidade, atendimentos_hoje, nota_media, pontuacao
  from public.sos_candidatos_medidos(p_chamado, p_politica)
$$;

-- ============================================================== despacho
-- Reescrita de 20261001 com: versão de política fixada no chamado, gate de
-- cobertura comercial, limite total de busca e motivo da exceção.
create or replace function public.sos_despachar(p_chamado uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_c       public.sos_chamados;
  v_cfg     public.sos_config;
  v_pol     public.sos_politica_despacho;
  v_cand    record;
  v_n       integer := 0;
  v_espera  integer;
  v_cliente text;
  v_placa   text;
  v_u       uuid;
  v_onda    integer;
  v_vazias  integer := 0;
  v_voltas  integer := 0;
  v_versao  integer;
  v_motivo  text;
  v_fora    integer := 0;
  v_minutos numeric;
begin
  select * into v_c from public.sos_chamados where id = p_chamado for update;
  if not found then raise exception 'Chamado não encontrado.'; end if;
  select * into v_cfg from public.sos_config where singleton;
  if not coalesce(v_cfg.despacho_em_ondas, false) then
    return jsonb_build_object('ok', false, 'motivo', 'despacho_em_ondas_desligado');
  end if;
  -- Já tem mecânico, ou já saiu da fila: nada a oferecer.
  if v_c.mecanico_id is not null or v_c.status not in ('recebido', 'procurando_mecanico') then
    return jsonb_build_object('ok', false, 'motivo', 'fora_da_fila', 'status', v_c.status);
  end if;

  -- A versão é escolhida UMA vez, no primeiro despacho, e acompanha o chamado
  -- até o fim. A central publicando uma versão nova não muda quem já está na
  -- estrada esperando (critério A02).
  if v_c.politica_versao is null then
    v_versao := public.sos_politica_vigente();
    update public.sos_chamados set politica_versao = v_versao where id = p_chamado;
    v_c.politica_versao := v_versao;
    perform public.sos_registrar_evento(p_chamado, 'despacho', 'Política de despacho aplicada',
      (select nome from public.sos_politica_versoes where versao = v_versao),
      jsonb_build_object('politica_versao', v_versao,
                         'cobertura_km', v_c.cobertura_km,
                         'dentro_cobertura', v_c.dentro_cobertura),
      null, null, 'sistema');
  end if;

  select nome_razao into v_cliente from public.clientes where id = v_c.cliente_id;
  select placa into v_placa from public.veiculos where id = v_c.veiculo_id;
  v_onda := v_c.onda_atual;

  -- Limite total da busca automática: não é a espera de uma onda, é o teto do
  -- robô. Estourado, quem resolve é pessoa.
  v_minutos := extract(epoch from (now() - coalesce(v_c.espera_desde, v_c.recebido_em))) / 60.0;
  if v_minutos > v_cfg.busca_limite_min then
    v_motivo := 'limite_de_busca';
  end if;

  <<ondas>>
  loop
  exit ondas when v_motivo is not null;
  v_voltas := v_voltas + 1;
  -- Trava de segurança: política mal configurada não vira laço infinito.
  exit ondas when v_voltas > 20;

  -- A próxima onda da VERSÃO DESTE CHAMADO cuja regra vale para esta
  -- prioridade e para a cobertura deste chamado.
  select * into v_pol from public.sos_politica_despacho
  where ativo and versao = v_c.politica_versao and ordem > v_onda
    and (cardinality(prioridades) = 0 or v_c.prioridade = any (prioridades))
  order by ordem limit 1;

  if not found then
    v_motivo := case when v_fora > 0 then 'fora_da_cobertura' else 'sem_ondas' end;
    exit ondas;
  end if;

  -- Gate da cobertura comercial. A onda que exige cobertura recusa o chamado
  -- que foi MEDIDO e está fora da área; ampliar área é a onda de expansão,
  -- que alguém precisa habilitar.
  --
  -- Cobertura desconhecida (`null`) PASSA, e isso é deliberado: ela significa
  -- "ninguém cadastrou a coordenada da base ainda", não "o caminhão está
  -- longe". Tratar as duas como a mesma coisa mandaria todo chamado para a
  -- central no dia em que a cobertura entrasse no ar — uma regra comercial
  -- inventada por falta de dado. O chamado segue pela proximidade da equipe,
  -- como antes, e a pendência de cadastro fica registrada no evento da onda e
  -- em `sos_cobertura_pendente()`, para a gestão ver e resolver.
  if v_pol.exige_cobertura and v_c.dentro_cobertura is false then
    v_fora := v_fora + 1;
    v_onda := v_pol.ordem;
    continue ondas;
  end if;

  -- Emergência espera menos.
  v_espera := case
    when v_pol.espera_seg = 0 then 0
    when v_c.prioridade = 'emergencia'
      then greatest(20, ceil(v_pol.espera_seg * coalesce(v_cfg.onda_emergencia_pct, 50) / 100.0)::int)
    else v_pol.espera_seg end;

  v_n := 0;
  for v_cand in select * from public.sos_candidatos_medidos(p_chamado, v_pol.id) loop
    insert into public.sos_ofertas
      (chamado_id, mecanico_id, prestador_id, onda, politica_id, politica_versao,
       distancia_km, eta_min, por_base, distancia_origem, proximidade_km, cobertura_km,
       motivo_selecao, expira_em)
    values
      (p_chamado, v_cand.mecanico_id, v_cand.prestador_id, v_pol.ordem, v_pol.id, v_c.politica_versao,
       v_cand.distancia_km, v_cand.eta_min, v_cand.por_base, v_cand.distancia_origem,
       v_cand.proximidade_km, v_cand.cobertura_km, v_cand.motivo_selecao,
       case when v_espera > 0 then now() + make_interval(secs => v_espera) end)
    on conflict (chamado_id, mecanico_id, onda) do nothing;
    if found then
      v_n := v_n + 1;
      perform public.sos_notificar(v_cand.mecanico_id, '🚨 Novo SOS para aceitar',
        concat_ws(' · ', v_cliente, v_placa, public.sos_rotulo_ocorrencia(v_c.tipo_ocorrencia),
                  case when v_cand.distancia_km is not null
                       then round(v_cand.distancia_km)::text || ' km' end),
        '/app/chamado/' || p_chamado);
    end if;
    exit when v_pol.max_ofertas > 0 and v_n >= v_pol.max_ofertas;
  end loop;

  -- Ninguém elegível: não há o que esperar, vai para a onda seguinte agora.
  if v_n = 0 then
    v_vazias := v_vazias + 1;
    v_onda := v_pol.ordem;
    continue ondas;
  end if;

  update public.sos_chamados
  set onda_atual = v_pol.ordem,
      onda_em = now(),
      onda_expira_em = case when v_espera > 0 then now() + make_interval(secs => v_espera) end,
      status = case when status = 'recebido' then 'procurando_mecanico'::public.sos_status else status end,
      espera_desde = coalesce(espera_desde, now())
  where id = p_chamado;

  perform public.sos_registrar_evento(p_chamado, 'despacho',
    'Onda ' || v_pol.ordem || ' · ' || v_pol.nome,
    v_n || ' mecânico(s) avisado(s).'
      || case when v_vazias > 0 then ' ' || v_vazias || ' onda(s) anterior(es) sem ninguém elegível.' else '' end,
    jsonb_build_object('onda', v_pol.ordem, 'politica', v_pol.nome, 'politica_versao', v_c.politica_versao,
                       'ofertas', v_n,
                       'raio_km', jsonb_build_array(v_pol.raio_min_km, v_pol.raio_max_km),
                       'cobertura_km', v_c.cobertura_km,
                       'cobertura', case when v_c.dentro_cobertura is null then 'nao_medida'
                                         when v_c.dentro_cobertura then 'dentro' else 'fora' end,
                       'espera_seg', v_espera, 'ondas_vazias', v_vazias),
    null, null, 'sistema');

  return jsonb_build_object('ok', true, 'onda', v_pol.ordem, 'nome', v_pol.nome,
                            'politica_versao', v_c.politica_versao,
                            'ofertas', v_n, 'espera_seg', v_espera, 'ondas_vazias', v_vazias);
  end loop ondas;

  if v_motivo is null then v_motivo := 'voltas_demais'; end if;

  -- ====================== exceção da central (etapa 3 da especificação)
  -- O chamado NÃO é cancelado e NÃO fica em silêncio: a busca automática
  -- termina, a central é avisada uma vez com o motivo, e o motorista passa a
  -- depender de uma pessoa — que é a verdade da situação.
  if v_c.sem_prestador_em is null then
    update public.sos_chamados
    set sem_prestador_em = now(), onda_expira_em = null, onda_atual = v_onda,
        excecao_motivo = v_motivo
    where id = p_chamado;

    for v_u in select * from public.sos_usuarios_central() loop
      perform public.sos_notificar(v_u,
        '⚠️ SOS para a central · ' || v_c.protocolo,
        concat_ws(' · ', v_cliente, case v_motivo
          when 'fora_da_cobertura' then
            'Fora da área de ' || coalesce(trim(to_char(v_c.cobertura_km, 'FM999990.0')) || ' km de distância da base', 'cobertura')
            || '. Nenhuma onda atende fora da cobertura: assuma ou habilite a expansão.'
          when 'limite_de_busca' then
            'A busca automática passou de ' || v_cfg.busca_limite_min || ' min sem aceite. Assuma na mão.'
          when 'sem_ondas' then 'Nenhum mecânico aceitou em nenhuma onda. Assuma na mão.'
          else 'Despacho interrompido (' || v_motivo || '). Assuma na mão.' end),
        '/sos?chamado=' || p_chamado);
    end loop;

    perform public.sos_registrar_evento(p_chamado, 'despacho',
      case v_motivo
        when 'fora_da_cobertura' then 'Fora da cobertura — exceção da central'
        when 'limite_de_busca' then 'Limite da busca automática — exceção da central'
        else 'Sem prestador disponível — exceção da central' end,
      case v_motivo
        when 'fora_da_cobertura' then
          'O caminhão está a ' || coalesce(trim(to_char(v_c.cobertura_km, 'FM999990.0')), '?')
          || ' km da base mais próxima, fora do raio de cobertura. A expansão de área não está habilitada.'
        when 'limite_de_busca' then
          'A busca automática atingiu o limite de ' || v_cfg.busca_limite_min || ' minutos.'
        else 'As ondas de despacho terminaram sem ninguém para oferecer.' end,
      jsonb_build_object('motivo', v_motivo, 'onda', v_onda, 'ondas_vazias', v_vazias,
                         'ondas_fora_da_cobertura', v_fora,
                         'politica_versao', v_c.politica_versao,
                         'cobertura_km', v_c.cobertura_km),
      null, null, 'sistema');
  end if;

  return jsonb_build_object('ok', false, 'motivo', v_motivo, 'onda', v_onda,
                            'ondas_vazias', v_vazias, 'fora_da_cobertura', v_fora,
                            'politica_versao', v_c.politica_versao);
end;
$$;

-- =========================================================== RLS
alter table public.sos_bases enable row level security;
-- As versões da política são leitura da equipe. Sem isto a tabela nasceria
-- como a única do banco sem RLS: o Supabase expõe o schema `public` pela API,
-- então "tabela nova sem política" é tabela aberta a qualquer conta logada.
-- Escrita é só por `sos_salvar_politica` (security definer, com permissão).
alter table public.sos_politica_versoes enable row level security;

drop policy if exists sos_politica_versoes_ler on public.sos_politica_versoes;
create policy sos_politica_versoes_ler on public.sos_politica_versoes
  for select to authenticated using ((select public.sos_eh_equipe()));

drop policy if exists sos_bases_ler on public.sos_bases;
-- A equipe lê todas; o mecânico parceiro lê as do próprio prestador (precisa
-- saber de onde ele sai). Cliente não lê base nenhuma.
create policy sos_bases_ler on public.sos_bases
  for select to authenticated using (
    (select public.sos_eh_equipe())
    or prestador_id = (select public.sos_meu_prestador())
  );

-- ======================================================== bases pela central
create or replace function public.sos_listar_bases()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case when not public.sos_eh_equipe() then '[]'::jsonb else
    coalesce((
      select jsonb_agg(to_jsonb(b) || jsonb_build_object(
               'prestador_nome', p.nome,
               'prestador_tipo', p.tipo,
               'mecanicos', (select count(*)::int from public.sos_mecanicos m
                             where m.prestador_id = b.prestador_id and m.aceita_sos))
             order by p.tipo, b.principal desc, b.nome)
      from public.sos_bases b
      join public.sos_prestadores p on p.id = b.prestador_id
    ), '[]'::jsonb)
  end
$$;

-- A cobertura comercial só existe se alguém marcou no mapa onde a oficina
-- fica. Enquanto não existir, o despacho segue pela proximidade da equipe e
-- esta função é o que a gestão vê: o que falta, e quanto já está acontecendo
-- sem medição. Nenhum número é estimado — é contagem do que está no banco.
create or replace function public.sos_cobertura_pendente()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case when not public.sos_eh_equipe() then '{}'::jsonb else
    jsonb_build_object(
      'bases', (select count(*)::int from public.sos_bases where ativo),
      'bases_sem_coordenada', (select count(*)::int from public.sos_bases
                               where ativo and (latitude is null or longitude is null)),
      'propria_medida', exists (select 1 from public.sos_bases b
                                where b.ativo and b.latitude is not null and b.longitude is not null
                                  and b.prestador_id = public.sos_prestador_proprio()),
      'chamados_sem_medicao_30d', (select count(*)::int from public.sos_chamados c
                                   where c.recebido_em > now() - interval '30 days'
                                     and c.latitude is not null and c.dentro_cobertura is null),
      'chamados_fora_30d', (select count(*)::int from public.sos_chamados c
                            where c.recebido_em > now() - interval '30 days'
                              and c.dentro_cobertura is false),
      'expansao_habilitada', exists (select 1 from public.sos_politica_despacho
                                     where ativo and not exige_cobertura
                                       and versao = public.sos_politica_vigente())
    )
  end
$$;

create or replace function public.sos_salvar_base(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id    uuid := nullif(p->>'id', '')::uuid;
  v_prest uuid := coalesce(nullif(p->>'prestador_id', '')::uuid, public.sos_prestador_proprio());
  v_raio  numeric := nullif(p->>'raio_cobertura_km', '')::numeric;
  v_princ boolean := (p->>'principal')::boolean;
begin
  if not public.tem_permissao('sos', 'configurar') then raise exception 'Sem permissão.'; end if;
  if v_raio is not null and (v_raio <= 0 or v_raio > 1000) then
    raise exception 'O raio de cobertura fica entre 1 e 1000 km.';
  end if;

  -- Uma principal por prestador: a nova desliga a anterior na mesma transação.
  if coalesce(v_princ, false) then
    update public.sos_bases set principal = false
    where prestador_id = v_prest and principal and (v_id is null or id <> v_id);
  end if;

  if v_id is null then
    insert into public.sos_bases
      (prestador_id, nome, latitude, longitude, municipio, uf, raio_cobertura_km, principal, ativo, observacoes)
    values (
      v_prest, p->>'nome',
      nullif(p->>'latitude', '')::double precision, nullif(p->>'longitude', '')::double precision,
      nullif(trim(p->>'municipio'), ''), nullif(trim(p->>'uf'), ''),
      coalesce(v_raio, 80),
      coalesce(v_princ, not exists (select 1 from public.sos_bases where prestador_id = v_prest and principal and ativo)),
      coalesce((p->>'ativo')::boolean, true),
      nullif(trim(p->>'observacoes'), ''))
    returning id into v_id;
  else
    update public.sos_bases
    set nome = coalesce(nullif(trim(p->>'nome'), ''), nome),
        latitude = case when p ? 'latitude' then nullif(p->>'latitude', '')::double precision else latitude end,
        longitude = case when p ? 'longitude' then nullif(p->>'longitude', '')::double precision else longitude end,
        municipio = case when p ? 'municipio' then nullif(trim(p->>'municipio'), '') else municipio end,
        uf = case when p ? 'uf' then nullif(trim(p->>'uf'), '') else uf end,
        raio_cobertura_km = coalesce(v_raio, raio_cobertura_km),
        principal = coalesce(v_princ, principal),
        ativo = coalesce((p->>'ativo')::boolean, ativo),
        observacoes = case when p ? 'observacoes' then nullif(trim(p->>'observacoes'), '') else observacoes end
    where id = v_id;
    if not found then raise exception 'Base não encontrada.'; end if;
  end if;

  insert into public.auditoria (usuario_id, acao, entidade, entidade_id, dados)
  values (auth.uid(), 'sos.base', 'sos_bases', v_id, p);
  return (select to_jsonb(b) from public.sos_bases b where b.id = v_id);
end;
$$;

-- ================================================= política pela central
-- Listar passa a devolver as ondas da versão vigente mais as versões
-- existentes, para a central saber com o que está mexendo.
create or replace function public.sos_listar_politica()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case when not public.sos_eh_equipe() then '[]'::jsonb else
    coalesce((
      select jsonb_agg(to_jsonb(p) order by p.ordem)
      from public.sos_politica_despacho p
      where p.versao = public.sos_politica_vigente()
    ), '[]'::jsonb)
  end
$$;

create or replace function public.sos_politica_completa()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case when not public.sos_eh_equipe() then '{}'::jsonb else
    jsonb_build_object(
      'vigente', public.sos_politica_vigente(),
      'versoes', coalesce((select jsonb_agg(to_jsonb(v) || jsonb_build_object(
                             'ondas', (select count(*)::int from public.sos_politica_despacho o
                                       where o.versao = v.versao and o.ativo),
                             'chamados', (select count(*)::int from public.sos_chamados c
                                          where c.politica_versao = v.versao))
                           order by v.versao desc)
                          from public.sos_politica_versoes v), '[]'::jsonb),
      'ondas', coalesce((select jsonb_agg(to_jsonb(p) order by p.versao desc, p.ordem)
                         from public.sos_politica_despacho p), '[]'::jsonb)
    )
  end
$$;

-- Editar a política PUBLICA UMA VERSÃO NOVA: copia a vigente, aplica a
-- mudança na cópia, e passa a vigência para ela. Os chamados em andamento
-- continuam com a versão que já tinham (critério A02), e o histórico mostra
-- exatamente com que regra cada chamado foi despachado.
create or replace function public.sos_salvar_politica(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id      uuid := nullif(p->>'id', '')::uuid;
  v_atual   integer := public.sos_politica_vigente();
  v_nova    integer;
  v_novo_id uuid;
  v_ordem   integer;
begin
  if not public.tem_permissao('sos', 'configurar') then raise exception 'Sem permissão.'; end if;
  if nullif(trim(p->>'nome'), '') is null then raise exception 'Dê um nome à onda.'; end if;
  if coalesce(nullif(p->>'raio_max_km', '')::numeric, 80) <= coalesce(nullif(p->>'raio_min_km', '')::numeric, 0) then
    raise exception 'O raio final tem que ser maior que o inicial.';
  end if;
  if v_id is not null and not exists (
      select 1 from public.sos_politica_despacho where id = v_id and versao = v_atual) then
    raise exception 'Esta onda não pertence à versão vigente da política.';
  end if;

  v_nova := coalesce((select max(versao) from public.sos_politica_versoes), 0) + 1;

  insert into public.sos_politica_versoes (versao, nome, vigente, observacoes, criada_por)
  values (v_nova,
          'Versão ' || v_nova || ' · ' || to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI'),
          false,
          case when v_id is null then 'Onda acrescentada: ' else 'Onda alterada: ' end || trim(p->>'nome'),
          auth.uid());

  -- Cópia fiel da vigente.
  insert into public.sos_politica_despacho
    (versao, ordem, nome, tipo_prestador, niveis, raio_min_km, raio_max_km, situacoes, espera_seg,
     prioridades, max_ofertas, aceita_sem_posicao, exige_cobertura, ativo, observacoes)
  select v_nova, ordem, nome, tipo_prestador, niveis, raio_min_km, raio_max_km, situacoes, espera_seg,
         prioridades, max_ofertas, aceita_sem_posicao, exige_cobertura, ativo, observacoes
  from public.sos_politica_despacho where versao = v_atual;

  if v_id is null then
    v_ordem := coalesce(nullif(p->>'ordem', '')::int,
                        (select coalesce(max(ordem), 0) + 1 from public.sos_politica_despacho where versao = v_nova));
    insert into public.sos_politica_despacho
      (versao, ordem, nome, tipo_prestador, niveis, raio_min_km, raio_max_km, situacoes, espera_seg,
       prioridades, max_ofertas, ativo, observacoes, aceita_sem_posicao, exige_cobertura)
    values (
      v_nova, v_ordem, trim(p->>'nome'),
      nullif(p->>'tipo_prestador', '')::public.sos_tipo_prestador,
      coalesce((select array_agg(v::public.sos_nivel_prestador)
                from jsonb_array_elements_text(coalesce(p->'niveis', '[]'::jsonb)) v), '{}'),
      coalesce(nullif(p->>'raio_min_km', '')::numeric, 0),
      coalesce(nullif(p->>'raio_max_km', '')::numeric, 80),
      coalesce((select array_agg(v::public.sos_situacao_mecanico)
                from jsonb_array_elements_text(coalesce(p->'situacoes', '[]'::jsonb)) v), '{disponivel}'),
      coalesce(nullif(p->>'espera_seg', '')::int, 90),
      coalesce((select array_agg(v::public.sos_prioridade)
                from jsonb_array_elements_text(coalesce(p->'prioridades', '[]'::jsonb)) v), '{}'),
      coalesce(nullif(p->>'max_ofertas', '')::int, 0),
      coalesce((p->>'ativo')::boolean, true),
      nullif(trim(p->>'observacoes'), ''),
      coalesce((p->>'aceita_sem_posicao')::boolean, false),
      coalesce((p->>'exige_cobertura')::boolean, true))
    returning id into v_novo_id;
  else
    -- A onda correspondente na cópia é a de mesma ordem.
    select ordem into v_ordem from public.sos_politica_despacho where id = v_id;
    update public.sos_politica_despacho
    set ordem = coalesce(nullif(p->>'ordem', '')::int, ordem),
        nome = trim(p->>'nome'),
        tipo_prestador = nullif(p->>'tipo_prestador', '')::public.sos_tipo_prestador,
        niveis = coalesce((select array_agg(v::public.sos_nivel_prestador)
                           from jsonb_array_elements_text(p->'niveis') v), niveis),
        raio_min_km = coalesce(nullif(p->>'raio_min_km', '')::numeric, raio_min_km),
        raio_max_km = coalesce(nullif(p->>'raio_max_km', '')::numeric, raio_max_km),
        situacoes = coalesce((select array_agg(v::public.sos_situacao_mecanico)
                              from jsonb_array_elements_text(p->'situacoes') v), situacoes),
        espera_seg = coalesce(nullif(p->>'espera_seg', '')::int, espera_seg),
        prioridades = coalesce((select array_agg(v::public.sos_prioridade)
                                from jsonb_array_elements_text(p->'prioridades') v), prioridades),
        max_ofertas = coalesce(nullif(p->>'max_ofertas', '')::int, max_ofertas),
        ativo = coalesce((p->>'ativo')::boolean, ativo),
        observacoes = nullif(trim(p->>'observacoes'), ''),
        aceita_sem_posicao = coalesce((p->>'aceita_sem_posicao')::boolean, aceita_sem_posicao),
        exige_cobertura = coalesce((p->>'exige_cobertura')::boolean, exige_cobertura)
    where versao = v_nova and ordem = v_ordem
    returning id into v_novo_id;
    if v_novo_id is null then raise exception 'Onda não encontrada na versão nova.'; end if;
  end if;

  -- A vigência troca por último: até aqui, quem despacha ainda usa a antiga.
  update public.sos_politica_versoes set vigente = false where vigente;
  update public.sos_politica_versoes set vigente = true where versao = v_nova;

  insert into public.auditoria (usuario_id, acao, entidade, entidade_id, dados)
  values (auth.uid(), 'sos.politica', 'sos_politica_despacho', v_novo_id,
          p || jsonb_build_object('versao_anterior', v_atual, 'versao_nova', v_nova));

  return (select to_jsonb(x) from public.sos_politica_despacho x where x.id = v_novo_id);
end;
$$;

-- =============================================== configuração do despacho
-- 20260930 criou `despacho_em_ondas`, `onda_emergencia_pct` e
-- `posicao_valida_min`, e 20261002 criou `busca_limite_min` — mas nenhuma das
-- quatro entrou em `sos_salvar_config`. Resultado: a central não consegue
-- desligar o despacho em ondas nem ajustar a validade de posição pela tela,
-- só por SQL. Era uma chave de emergência sem maçaneta.
--
-- O corpo abaixo é o de 20260927 na íntegra, mais as quatro colunas. Substituir
-- uma função obriga a reescrever tudo que ela já fazia: o que está aqui e não
-- é das quatro colunas novas é cópia fiel.
create or replace function public.sos_salvar_config(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, privado, pg_temp
as $$
begin
  if not public.tem_permissao('sos', 'configurar') then raise exception 'Sem permissão.'; end if;
  update public.sos_config
  set modo_distribuicao = coalesce(p->>'modo_distribuicao', modo_distribuicao),
      raio_busca_km = coalesce((p->>'raio_busca_km')::numeric, raio_busca_km),
      velocidade_media_kmh = coalesce((p->>'velocidade_media_kmh')::numeric, velocidade_media_kmh),
      tempo_aceite_seg = coalesce((p->>'tempo_aceite_seg')::int, tempo_aceite_seg),
      telefone_central = case when p ? 'telefone_central' then nullif(p->>'telefone_central', '') else telefone_central end,
      whatsapp_atendimento = case when p ? 'whatsapp_atendimento' then nullif(regexp_replace(coalesce(p->>'whatsapp_atendimento', ''), '[^0-9]', '', 'g'), '') else whatsapp_atendimento end,
      whatsapp_ativo = coalesce((p->>'whatsapp_ativo')::boolean, whatsapp_ativo),
      whatsapp_url = case when p ? 'whatsapp_url' then nullif(p->>'whatsapp_url', '') else whatsapp_url end,
      whatsapp_instancia = case when p ? 'whatsapp_instancia' then nullif(p->>'whatsapp_instancia', '') else whatsapp_instancia end,
      whatsapp_destinos = case when p ? 'whatsapp_destinos' then (select coalesce(array_agg(x), '{}') from jsonb_array_elements_text(p->'whatsapp_destinos') x) else whatsapp_destinos end,
      mensagem_espera = coalesce(nullif(p->>'mensagem_espera', ''), mensagem_espera),
      lembrete_meses = coalesce((p->>'lembrete_meses')::int, lembrete_meses),
      lembrete_km = coalesce((p->>'lembrete_km')::int, lembrete_km),
      cancelamento_cliente_ate = coalesce(nullif(p->>'cancelamento_cliente_ate', '')::public.sos_status, cancelamento_cliente_ate),
      gerar_os_ao_finalizar = coalesce((p->>'gerar_os_ao_finalizar')::boolean, gerar_os_ao_finalizar),
      offline_apos_min = greatest(0, coalesce((p->>'offline_apos_min')::int, offline_apos_min)),
      concluir_apos_horas = greatest(1, coalesce((p->>'concluir_apos_horas')::int, concluir_apos_horas)),
      exigir_aprovacao_orcamento = coalesce((p->>'exigir_aprovacao_orcamento')::boolean, exigir_aprovacao_orcamento),
      deslocamento_ativo = coalesce((p->>'deslocamento_ativo')::boolean, deslocamento_ativo),
      deslocamento_valor_km = greatest(0, coalesce((p->>'deslocamento_valor_km')::numeric, deslocamento_valor_km)),
      deslocamento_taxa_minima = greatest(0, coalesce((p->>'deslocamento_taxa_minima')::numeric, deslocamento_taxa_minima)),
      deslocamento_ida_volta = coalesce((p->>'deslocamento_ida_volta')::boolean, deslocamento_ida_volta),
      deslocamento_servico_id = case when p ? 'deslocamento_servico_id' then nullif(p->>'deslocamento_servico_id', '')::uuid else deslocamento_servico_id end,
      -- ── despacho em ondas e cobertura (as quatro que faltavam) ──────────
      despacho_em_ondas = coalesce((p->>'despacho_em_ondas')::boolean, despacho_em_ondas),
      -- Emergência espera esta porcentagem do prazo da onda: 1 a 100.
      onda_emergencia_pct = least(100, greatest(1, coalesce((p->>'onda_emergencia_pct')::numeric, onda_emergencia_pct))),
      -- Posição mais velha que isto não vale distância. Mínimo de 1 min: zero
      -- invalidaria toda posição e jogaria todo mundo para a estimativa da base.
      posicao_valida_min = greatest(1, coalesce((p->>'posicao_valida_min')::int, posicao_valida_min)),
      -- Teto da busca automática. Mínimo de 1 min: zero mandaria todo chamado
      -- direto para a central, o que é desligar o despacho pela porta dos fundos.
      busca_limite_min = greatest(1, coalesce((p->>'busca_limite_min')::int, busca_limite_min)),
      ia_ativa = coalesce((p->>'ia_ativa')::boolean, ia_ativa),
      ia_provedor = coalesce(nullif(p->>'ia_provedor', ''), ia_provedor),
      ia_modelo = coalesce(nullif(trim(p->>'ia_modelo'), ''), ia_modelo),
      ia_usar_chave_tecnoar_ia = coalesce((p->>'ia_usar_chave_tecnoar_ia')::boolean, ia_usar_chave_tecnoar_ia),
      ia_instrucoes = case when p ? 'ia_instrucoes' then nullif(trim(p->>'ia_instrucoes'), '') else ia_instrucoes end,
      ia_atendimento = coalesce((p->>'ia_atendimento')::boolean, ia_atendimento),
      ia_foto = coalesce((p->>'ia_foto')::boolean, ia_foto),
      ia_kit = coalesce((p->>'ia_kit')::boolean, ia_kit),
      ia_resumo = coalesce((p->>'ia_resumo')::boolean, ia_resumo),
      ia_limite_cliente_dia = greatest(0, coalesce((p->>'ia_limite_cliente_dia')::int, ia_limite_cliente_dia)),
      atualizado_por = auth.uid(), updated_at = now()
  where singleton;
  -- Chaves nunca voltam para a tela: só entram.
  if nullif(p->>'whatsapp_apikey', '') is not null then
    insert into privado.config (chave, valor) values ('sos_whatsapp_apikey', p->>'whatsapp_apikey')
    on conflict (chave) do update set valor = excluded.valor;
  end if;
  if nullif(p->>'ia_apikey', '') is not null then
    insert into privado.config (chave, valor) values ('sos_ia_apikey', trim(p->>'ia_apikey'))
    on conflict (chave) do update set valor = excluded.valor;
  end if;
  if coalesce((p->>'ia_remover_chave')::boolean, false) then
    delete from privado.config where chave = 'sos_ia_apikey';
  end if;
  insert into public.auditoria (usuario_id, acao, entidade, entidade_id, dados)
  values (auth.uid(), 'sos.config', 'sos_config', '00000000-0000-0000-0000-000000000000'::uuid, p - 'whatsapp_apikey' - 'ia_apikey');
  return public.sos_config_atual();
end;
$$;

-- ==================================================================== grants
revoke execute on function
  public.sos_tolerancia_km(), public.sos_caixa_folga(),
  public.sos_cobertura(double precision, double precision, uuid),
  public.sos_politica_vigente(), public.sos_politica_completa(),
  public.sos_listar_bases(), public.sos_salvar_base(jsonb), public.sos_cobertura_pendente()
  from public, anon;
grant execute on function
  public.sos_tolerancia_km(), public.sos_caixa_folga(),
  public.sos_cobertura(double precision, double precision, uuid),
  public.sos_politica_vigente(), public.sos_politica_completa(),
  public.sos_listar_bases(), public.sos_salvar_base(jsonb), public.sos_cobertura_pendente()
  to authenticated, service_role;

revoke execute on function public.sos_candidatos_medidos(uuid, uuid) from public, anon;
grant execute on function public.sos_candidatos_medidos(uuid, uuid) to authenticated, service_role;

alter function public.sos_bases_antes() set search_path = public, pg_temp;


-- ==========================================================================
-- ARQUIVO 2 de 6: 20261003_financeiro_recurso_de_permissao.sql
-- ==========================================================================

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


-- ==========================================================================
-- ARQUIVO 3 de 6: 20261004_garantir_cliente_veiculo_sem_ambiguidade.sql
-- ==========================================================================

-- Checklist Tecnoar — `garantir_cliente_e_veiculo` para de quebrar com placa
-- já cadastrada. Idempotente.
--
-- O BUG
--
-- A função declara `returns table (cliente_id uuid, veiculo_id uuid, …)`. Em
-- PL/pgSQL, os nomes dessas colunas de retorno são VARIÁVEIS dentro do corpo.
-- Então, nesta instrução:
--
--     update veiculos set cliente_id = v_cliente
--      where id = v_veiculo and cliente_id is null;
--
-- o `cliente_id` do WHERE pode ser a coluna da tabela ou a variável de
-- retorno, e o Postgres recusa:
--
--     column reference "cliente_id" is ambiguous   (SQLSTATE 42702)
--
-- QUANDO APARECIA
--
-- Só nesse ramo: a placa informada JÁ existe e há um cliente conhecido. É o
-- ramo que adota o veículo para o cliente. Reproduzido com a função real:
--
--   · cliente novo + placa nova ......................... passava
--   · veículo escolhido da lista (p_veiculo_id) ......... passava
--   · placa nova sem cliente ............................ passava
--   · PLACA JÁ CADASTRADA + cliente conhecido ........... ERRO
--   · placa de veículo órfão + cliente conhecido ........ ERRO
--
-- `src/paginas/operacao/Checklists.tsx` chama a função quando falta o veículo
-- ou o cliente. Na prática: o atendente DIGITAVA uma placa já cadastrada em
-- vez de escolher da lista, e o início do checklist falhava com erro de banco
-- — justamente o caso mais comum, o caminhão que volta.
--
-- Nunca apareceu em teste manual porque quem testa escolhe o veículo da lista
-- de sugestões, e aí o ramo não é executado.
--
-- A CORREÇÃO
--
-- Apelido na tabela e referência qualificada. Trocar os nomes das colunas de
-- retorno resolveria também, mas quebraria quem lê `cliente_id`/`veiculo_id`
-- do retorno (a tela e os tipos gerados) — a ambiguidade é que tem de sair,
-- não o contrato.
--
-- O resto do corpo é cópia fiel de 20260827110131 (a última versão em
-- produção): substituir uma função obriga a reescrever tudo que ela fazia.
create or replace function garantir_cliente_e_veiculo(
  p_cliente_id uuid,
  p_cliente_nome text,
  p_cliente_documento text,
  p_veiculo_id uuid,
  p_placa text,
  p_veiculo_descricao text default null,
  p_veiculo_tipo tipo_veiculo default null
)
returns table (cliente_id uuid, veiculo_id uuid, cliente_criado boolean, veiculo_criado boolean)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_cliente uuid := p_cliente_id;
  v_veiculo uuid := p_veiculo_id;
  v_placa text := upper(regexp_replace(coalesce(p_placa, ''), '[^A-Za-z0-9]', '', 'g'));
  v_doc text := regexp_replace(coalesce(p_cliente_documento, ''), '\D', '', 'g');
  v_nome text := btrim(coalesce(p_cliente_nome, ''));
  v_descricao text := nullif(btrim(coalesce(p_veiculo_descricao, '')), '');
  v_cliente_criado boolean := false;
  v_veiculo_criado boolean := false;
begin
  if not tem_permissao('checklists', 'criar') then
    raise exception 'Sem permissão para esta ação.' using errcode = '42501';
  end if;

  if v_cliente is null and v_nome <> '' then
    if v_doc <> '' then
      select c.id into v_cliente from clientes c where c.documento_digitos = v_doc limit 1;
    end if;
    if v_cliente is null then
      select c.id into v_cliente from clientes c
       where lower(c.nome_razao) = lower(v_nome) and c.situacao = 'ativo' limit 1;
    end if;
    if v_cliente is null then
      if not tem_permissao('clientes', 'criar') then
        raise exception 'Este cliente ainda não existe e seu perfil não permite cadastrar clientes.'
          using errcode = '42501';
      end if;
      insert into clientes (nome_razao, documento, tipo_pessoa, origem)
      values (
        v_nome,
        nullif(v_doc, ''),
        (case when length(v_doc) = 14 then 'juridica' else 'fisica' end)::tipo_pessoa,
        'manual'::origem_registro
      )
      returning id into v_cliente;
      v_cliente_criado := true;
    end if;
  end if;

  if v_veiculo is null and v_placa <> '' then
    select v.id into v_veiculo from veiculos v where v.placa_normalizada = v_placa limit 1;
    if v_veiculo is null then
      if not tem_permissao('veiculos', 'criar') then
        raise exception 'Esta placa ainda não existe e seu perfil não permite cadastrar veículos.'
          using errcode = '42501';
      end if;
      insert into veiculos (placa, descricao, tipo, cliente_id)
      values (
        upper(btrim(p_placa)),
        coalesce(v_descricao, 'Veículo ' || upper(btrim(p_placa))),
        coalesce(p_veiculo_tipo, 'outro'::tipo_veiculo),
        v_cliente
      )
      returning id into v_veiculo;
      v_veiculo_criado := true;
    elsif v_cliente is not null then
      -- AQUI ESTAVA O BUG: `cliente_id is null` sem apelido batia com a
      -- coluna de retorno de mesmo nome. Com o apelido `v`, a coluna da
      -- tabela é inequívoca.
      update veiculos v set cliente_id = v_cliente
       where v.id = v_veiculo and v.cliente_id is null;
    end if;
  end if;

  return query select v_cliente, v_veiculo, v_cliente_criado, v_veiculo_criado;
end;
$$;


-- ==========================================================================
-- ARQUIVO 4 de 6: 20261005_saida_patio_sem_ambiguidade.sql
-- ==========================================================================

-- Checklist Tecnoar — `registrar_saida_patio` para de quebrar no fluxo normal
-- da recepção. Idempotente.
--
-- DOIS BUGS, um escondido atrás do outro, no mesmo trecho: o fechamento da
-- entrada do pátio.
--
-- BUG 1 — referência ambígua
--
-- A função declara `returns table (recibo integer, fatura_id uuid,
-- garantias_criadas integer, saida_em timestamptz)`. Em PL/pgSQL os nomes
-- dessas colunas de retorno são VARIÁVEIS dentro do corpo. No fechamento da
-- entrada do pátio havia:
--
--     update entradas_patio
--        set saida_em = v_saida, situacao = 'concluida'
--      where id = v_os.entrada_id and saida_em is null;
--
-- O `saida_em` do WHERE pode ser a coluna de `entradas_patio` ou a variável de
-- retorno, e o Postgres recusa:
--
--     column reference "saida_em" is ambiguous   (SQLSTATE 42702)
--
-- QUANDO APARECIA
--
-- Só quando `ordens_servico.entrada_id` não é nulo — isto é, quando a OS veio
-- de uma entrada no pátio. Reproduzido com a função real:
--
--   · OS avulsa, sem entrada de pátio ............ passava
--   · OS LIGADA A UMA ENTRADA DO PÁTIO ........... ERRO
--
-- O segundo caso é o fluxo normal: o veículo é recebido na Recepção, a OS
-- nasce daquela entrada, e a saída é o ato que fecha tudo. Ou seja, dar saída
-- no veículo falhava — e com ela o encerramento da OS, o faturamento das
-- parcelas e a abertura das garantias, porque a função é uma transação só.
--
-- BUG 2 — valor fora do enum
--
-- Com a ambiguidade resolvida, a mesma instrução falhava em seguida:
--
--     invalid input value for enum situacao_entrada: "concluida"
--
-- `situacao_entrada` é ('no_patio', 'encerrada', 'cancelada'). O valor certo é
-- 'encerrada', que é o que a tela de Histórico de Entradas filtra. O fato de o
-- segundo erro só aparecer depois de corrigir o primeiro mostra que este ramo
-- nunca chegou ao fim em produção.
--
-- A gravidade vem do alcance: era o caminho principal da operação, não um
-- canto. Passou em teste manual provavelmente porque OS de teste nasce sem
-- entrada de pátio.
--
-- A CORREÇÃO
--
-- Apelido na tabela e referência qualificada. O resto do corpo é cópia fiel de
-- 20260827155057 (a versão em produção), gerada do próprio arquivo do
-- histórico para não haver erro de transcrição: substituir uma função obriga a
-- reescrever tudo que ela fazia.

create or replace function registrar_saida_patio(
  p_os uuid,
  p_forma forma_pagamento default null,
  p_valor_pago numeric default null,
  p_faturar boolean default false,
  p_parcelas integer default null,
  p_primeiro_vencimento date default null,
  p_intervalo_dias integer default 30,
  p_condicao text default null,
  p_observacao text default null
)
returns table (recibo integer, fatura_id uuid, garantias_criadas integer, saida_em timestamptz)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_os ordens_servico%rowtype;
  v_pendentes integer;
  v_saida timestamptz := now();
  v_pago numeric;
  v_saldo numeric;
  v_fatura uuid;
  v_recibo integer;
  v_garantias integer := 0;
  v_chk checklists%rowtype;
  v_parcela integer;
  v_valor_parcela numeric;
  v_resto numeric;
  v_item record;
begin
  if not tem_permissao('ordens_servico', 'editar') then
    raise exception 'Sem permissão para dar saída em ordens de serviço.' using errcode = '42501';
  end if;

  select * into v_os from ordens_servico where id = p_os for update;
  if not found then
    raise exception 'Ordem de serviço não encontrada.' using errcode = 'P0002';
  end if;
  if v_os.saida_em is not null then
    raise exception 'Esta OS já teve a saída registrada em %.', to_char(v_os.saida_em, 'DD/MM/YYYY HH24:MI')
      using errcode = '22023';
  end if;

  select count(*) into v_pendentes from (
    select 1 from os_servicos where os_id = p_os and aprovacao = 'pendente' and situacao = 'ativo'
    union all
    select 1 from os_produtos where os_id = p_os and aprovacao = 'pendente' and situacao = 'ativo'
  ) x;
  if v_pendentes > 0 then
    raise exception 'Há % item(ns) aguardando aprovação do cliente. Resolva antes da saída.', v_pendentes
      using errcode = '22023';
  end if;

  v_pago := greatest(coalesce(p_valor_pago, v_os.valor_pago), 0);
  if v_pago > v_os.valor_total then
    raise exception 'O valor recebido passa do total da OS.' using errcode = '22023';
  end if;
  v_saldo := v_os.valor_total - v_pago;

  if v_saldo > 0.005 and not p_faturar then
    raise exception 'Saldo de % em aberto. Receba o valor ou gere a fatura.', to_char(v_saldo, 'FM999G999D00')
      using errcode = '22023';
  end if;

  /* --------------------------------------------------------- faturamento */
  if p_faturar and v_saldo > 0.005 then
    if coalesce(p_parcelas, 0) < 1 then
      raise exception 'Informe em quantas parcelas o saldo será faturado.' using errcode = '22023';
    end if;

    insert into faturas (os_id, cliente_id, valor_total, condicao, emitida_por, observacoes)
    values (
      p_os,
      v_os.cliente_id,
      v_saldo,
      coalesce(nullif(btrim(p_condicao), ''), p_parcelas || 'x de ' || coalesce(p_intervalo_dias, 30) || ' dias'),
      auth.uid(),
      p_observacao
    )
    returning id into v_fatura;

    /* A divisão sobra centavos: o resto vai na primeira parcela, que é como
       o financeiro faz no papel. */
    v_valor_parcela := trunc(v_saldo / p_parcelas, 2);
    v_resto := v_saldo - (v_valor_parcela * p_parcelas);

    for v_parcela in 1..p_parcelas loop
      insert into fatura_parcelas (fatura_id, numero, vencimento, valor)
      values (
        v_fatura,
        v_parcela,
        coalesce(p_primeiro_vencimento, current_date + coalesce(p_intervalo_dias, 30))
          + ((v_parcela - 1) * coalesce(p_intervalo_dias, 30)),
        v_valor_parcela + (case when v_parcela = 1 then v_resto else 0 end)
      );
    end loop;
  end if;

  /* ------------------------------------------------------------ garantia */
  select * into v_chk from checklists
   where os_id = p_os and tipo = 'final_os' and situacao = 'concluido'
   order by concluido_em desc limit 1;

  if found and coalesce(v_chk.garantia_dias, 0) > 0 then
    for v_item in
      select 'servico'::text tipo, s.id item_id, s.servico_id ref, s.descricao
        from os_servicos s
       where s.os_id = p_os and s.situacao = 'ativo' and s.aprovacao <> 'recusado'
      union all
      select 'produto', p.id, p.produto_id, p.descricao
        from os_produtos p
       where p.os_id = p_os and p.situacao = 'ativo' and p.aprovacao <> 'recusado'
    loop
      insert into garantias (
        cliente_id, veiculo_id, os_id, tipo_item,
        os_servico_id, os_produto_id, servico_id, produto_id,
        descricao_item, inicio, fim, km_inicial, km_limite, politica, criada_por
      ) values (
        v_os.cliente_id, v_os.veiculo_id, p_os,
        (case when v_item.tipo = 'servico' then 'servico' else 'produto' end)::tipo_item_garantia,
        (case when v_item.tipo = 'servico' then v_item.item_id end),
        (case when v_item.tipo = 'produto' then v_item.item_id end),
        (case when v_item.tipo = 'servico' then v_item.ref end),
        (case when v_item.tipo = 'produto' then v_item.ref end),
        v_item.descricao,
        v_saida::date,
        v_saida::date + v_chk.garantia_dias,
        v_os.km,
        (case when v_chk.garantia_km is not null and v_os.km is not null
              then v_os.km + v_chk.garantia_km end),
        concat_ws(' · ',
          v_chk.garantia_dias || ' dias',
          nullif(v_chk.garantia_km, 0) || ' km',
          nullif(btrim(coalesce(v_chk.garantia_observacao, '')), '')
        ),
        auth.uid()
      );
      v_garantias := v_garantias + 1;
    end loop;
  end if;

  /* ------------------------------------------------------------- fechamento */
  select coalesce(max(recibo_numero), 0) + 1 into v_recibo from ordens_servico;

  update ordens_servico
     set valor_pago = v_pago,
         forma_pagamento = coalesce(p_forma, forma_pagamento),
         pago_em = case when v_saldo <= 0.005 then coalesce(pago_em, v_saida) else null end,
         condicao_pagamento = coalesce(nullif(btrim(p_condicao), ''), condicao_pagamento),
         observacao_pagamento = coalesce(nullif(btrim(p_observacao), ''), observacao_pagamento),
         saida_em = v_saida,
         saida_por = auth.uid(),
         recibo_numero = v_recibo,
         encerrada_em = coalesce(encerrada_em, v_saida),
         encerrada_por = coalesce(encerrada_por, auth.uid())
   where id = p_os;

  if v_os.entrada_id is not null then
    -- AQUI ESTAVAM DOIS BUGS, um escondido atrás do outro:
    --
    -- 1. `saida_em is null` sem apelido batia com a coluna de retorno
    --    homônima da própria função; o Postgres recusava a instrução com
    --    `column reference "saida_em" is ambiguous`. O apelido `e` resolve.
    -- 2. `situacao = 'concluida'` não é valor do enum `situacao_entrada`, que
    --    é ('no_patio', 'encerrada', 'cancelada'). O valor certo é
    --    'encerrada' — o mesmo que a tela de Histórico de Entradas filtra.
    --
    -- O segundo só aparecia depois de resolver o primeiro, o que mostra que
    -- este ramo nunca rodou até o fim em produção.
    update entradas_patio e
       set saida_em = v_saida, situacao = 'encerrada'
     where e.id = v_os.entrada_id and e.saida_em is null;
  end if;

  insert into os_eventos (os_id, tipo, titulo, descricao, usuario_id)
  values (
    p_os, 'saida', 'Veículo liberado do pátio',
    concat_ws(' · ',
      'Recibo ' || lpad(v_recibo::text, 5, '0'),
      case when v_fatura is not null then 'faturado em ' || p_parcelas || 'x' else 'quitado' end,
      case when v_garantias > 0 then v_garantias || ' garantia(s) aberta(s)' end
    ),
    auth.uid()
  );

  return query select v_recibo, v_fatura, v_garantias, v_saida;
end;
$$;

-- `create or replace` preserva as concessões, mas repeti-las deixa o arquivo
-- aplicável sozinho num banco novo, sem depender da ordem.
revoke all on function registrar_saida_patio(uuid, forma_pagamento, numeric, boolean, integer, date, integer, text, text)
  from public, anon;
grant execute on function registrar_saida_patio(uuid, forma_pagamento, numeric, boolean, integer, date, integer, text, text)
  to authenticated, service_role;


-- ==========================================================================
-- ARQUIVO 5 de 6: 20261006_sos_reserva_atomica.sql
-- ==========================================================================

-- SOS Tecnoar — a peça é reservada atomicamente, e a reserva não muda de ideia.
-- Roda depois de 20261005. Idempotente.
--
-- DOIS PROBLEMAS, O MESMO ASSUNTO
--
-- 1. A DECISÃO NÃO ERA ATÔMICA (critério A07)
--
--    `sos_adicionar_item` lia a disponibilidade com `sos_estoque_disponivel`,
--    que é `stable` e não trava nada, e só depois inseria a linha:
--
--        v_disp := sos_estoque_disponivel(produto);   -- leitura solta
--        insert into sos_itens ...                    -- escrita depois
--        if quantidade > v_disp then avisar_falta()   -- decisão no ar
--
--    Dois mecânicos lançando a última pastilha ao mesmo tempo liam, os dois,
--    "disponível 1", e os dois inseriam. Os dois recebiam "reservado", a peça
--    era uma só, e ninguém era avisado. Em campo isso vira o mecânico
--    chegando na estrada com a peça que o outro levou.
--
--    A correção é travar a linha do produto antes de decidir:
--    `select ... from produtos where id = ... for update`. É a MESMA trava que
--    `movimentar_estoque` já usa, de propósito: assim venda, ajuste e reserva
--    do SOS disputam o mesmo objeto e se enfileiram, em vez de cada um ter a
--    sua própria ideia do saldo.
--
-- 2. A RESERVA MUDAVA DE IDEIA NO CAMINHO (critério A09)
--
--    `sos_sincronizar_itens_os` RECALCULAVA o estado da peça na hora de virar
--    item de OS. Então a peça lançada como "reservado" podia chegar à OS como
--    "necessário" porque, no meio do caminho, outro chamado consumiu o saldo —
--    e vice-versa. A especificação é explícita: "a reserva que vira item de OS
--    permanece o mesmo compromisso". Agora a decisão é tomada UMA vez, fica
--    gravada em `sos_itens.estado`, e a sincronização só a carrega. A única
--    transição que a sincronização ainda faz é para `utilizado`, quando o
--    serviço terminou — essa é um fato novo, não uma reavaliação.

-- ============================================================ sobra com sinal
-- `sos_estoque_disponivel` corta em zero (`greatest(…, 0)`), o que serve para
-- mostrar na tela mas esconde o quanto falta. Para decidir se um item coube é
-- preciso o valor COM SINAL: negativo quer dizer que os compromissos já
-- passaram do saldo.
create or replace function public.sos_estoque_sobra(p_produto uuid)
returns numeric
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(p.saldo, 0) - coalesce(p.reservado, 0) - public.sos_estoque_comprometido(p.id)
  from public.produtos p where p.id = p_produto
$$;

comment on function public.sos_estoque_sobra(uuid) is
  'Saldo − reservado − comprometido, COM SINAL. Negativo = compromissos passaram do saldo. Use sos_estoque_disponivel para exibir.';

revoke execute on function public.sos_estoque_sobra(uuid) from public, anon;
grant execute on function public.sos_estoque_sobra(uuid) to authenticated, service_role;

-- ======================================================= estado gravado
-- O mesmo enum dos itens de OS: o estado atravessa do chamado para a OS sem
-- tradução. `null` nos serviços, que não têm estoque.
alter table public.sos_itens
  add column if not exists estado public.estado_produto_os;

comment on column public.sos_itens.estado is
  'Decidido no lançamento, sob trava da linha do produto. reservado = havia saldo; necessario = faltou. Não é recalculado depois.';

-- Itens que já existem recebem o estado de agora, uma vez só. Sem isto eles
-- iriam para a OS como "necessário" por falta de valor, e não por falta de
-- peça.
update public.sos_itens i
set estado = case
      when public.sos_estoque_sobra(i.produto_id) >= 0 then 'reservado'
      else 'necessario' end::public.estado_produto_os
where i.tipo = 'produto' and i.produto_id is not null and i.estado is null;

-- ============================================================ lançar item
create or replace function public.sos_adicionar_item(p_chamado uuid, p_tipo text, p_ref uuid, p_quantidade numeric default 1)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_c      public.sos_chamados;
  v_id     uuid;
  v_p      public.produtos;
  v_s      public.servicos;
  v_antes  numeric;
  v_sobra  numeric;
  v_estado public.estado_produto_os;
begin
  if not public.sos_pode_atender(p_chamado) then raise exception 'Sem permissão.'; end if;
  select * into v_c from public.sos_chamados where id = p_chamado;
  if v_c.status in ('concluido', 'cancelado') then raise exception 'Chamado encerrado.'; end if;
  if coalesce(p_quantidade, 0) <= 0 then raise exception 'Quantidade inválida.'; end if;

  if p_tipo = 'produto' then
    -- TRAVA ANTES DE DECIDIR. Daqui até o fim da transação, mais ninguém
    -- reserva, vende ou ajusta este produto — nem o SOS, nem a oficina.
    select * into v_p from public.produtos where id = p_ref and situacao = 'ativo' for update;
    if not found then raise exception 'Produto não encontrado no catálogo.'; end if;

    -- Disponível ANTES deste lançamento, só para informar quem lançou.
    v_antes := public.sos_estoque_disponivel(v_p.id);

    insert into public.sos_itens (chamado_id, tipo, produto_id, codigo, descricao, unidade, quantidade, valor_unitario, adicionado_por)
    values (p_chamado, 'produto', v_p.id, v_p.codigo, v_p.descricao, v_p.unidade, p_quantidade, coalesce(v_p.preco_venda, 0), auth.uid())
    returning id into v_id;

    -- Com a linha já inserida, o comprometido JÁ CONTA este item: sobra ≥ 0
    -- quer dizer que ele coube dentro do saldo. É a mesma conta que a
    -- sincronização com a OS usava, agora feita uma vez só e sob trava.
    v_sobra := public.sos_estoque_sobra(v_p.id);
    v_estado := case when v_sobra >= 0 then 'reservado' else 'necessario' end;
    update public.sos_itens set estado = v_estado where id = v_id;

    if v_estado = 'necessario' then
      perform public.sos_avisar_falta_estoque(v_p.descricao, p_quantidade, greatest(v_antes, 0),
                                              'SOS ' || v_c.protocolo, '/sos?chamado=' || p_chamado);
    end if;

  elsif p_tipo = 'servico' then
    select * into v_s from public.servicos where id = p_ref and situacao = 'ativo';
    if not found then raise exception 'Serviço não encontrado no catálogo.'; end if;
    insert into public.sos_itens (chamado_id, tipo, servico_id, codigo, descricao, quantidade, valor_unitario, adicionado_por)
    values (p_chamado, 'servico', v_s.id, v_s.codigo, v_s.descricao, p_quantidade, coalesce(v_s.valor_padrao, 0), auth.uid())
    returning id into v_id;
  else
    raise exception 'Tipo de item inválido.';
  end if;

  perform public.sos_registrar_evento(p_chamado, 'item', 'Item lançado: ' || coalesce(v_p.descricao, v_s.descricao),
    case when v_estado = 'necessario' then 'Sem estoque: lançada como necessária.' end,
    jsonb_build_object('item_id', v_id, 'tipo', p_tipo, 'quantidade', p_quantidade, 'estado', v_estado),
    null, null, null);
  -- Chamado que já tem OS recebe o item lá também.
  perform public.sos_sincronizar_itens_os(p_chamado);
  return (select to_jsonb(i) from public.sos_itens i where i.id = v_id)
    || case when p_tipo = 'produto'
            then jsonb_build_object('estoque', jsonb_build_object(
                   'disponivel_antes', v_antes,
                   'estado', v_estado,
                   'faltou', v_estado = 'necessario'))
            else '{}'::jsonb end;
end;
$$;

-- =========================================================== alterar item
-- Mudar a quantidade é decidir de novo: dobrar a quantidade de uma peça que
-- cabia pode fazê-la não caber mais. A decisão segue a mesma regra e a mesma
-- trava do lançamento.
create or replace function public.sos_alterar_item(p_item uuid, p_quantidade numeric)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_i      public.sos_itens;
  v_sobra  numeric;
  v_estado public.estado_produto_os;
begin
  select * into v_i from public.sos_itens where id = p_item;
  if not found then raise exception 'Item não encontrado.'; end if;
  if not public.sos_pode_atender(v_i.chamado_id) then raise exception 'Sem permissão.'; end if;
  if coalesce(p_quantidade, 0) <= 0 then raise exception 'Quantidade inválida.'; end if;

  if v_i.tipo = 'produto' and v_i.produto_id is not null then
    perform 1 from public.produtos where id = v_i.produto_id for update;
  end if;

  -- AS DUAS QUANTIDADES PRIMEIRO, O CÁLCULO DEPOIS.
  --
  -- `sos_estoque_comprometido` conta a peça de UM lado só: pela linha do
  -- chamado enquanto `os_item_id is null`, e pela linha da OS depois que ela
  -- foi sincronizada. Calcular antes de atualizar a linha da OS media a
  -- quantidade ANTIGA — e 50 unidades de uma peça com 1 em estoque
  -- continuavam "reservado".
  update public.sos_itens set quantidade = p_quantidade where id = p_item;
  if v_i.os_item_id is not null then
    update public.os_produtos set quantidade = p_quantidade where id = v_i.os_item_id;
    update public.os_servicos set quantidade = p_quantidade where id = v_i.os_item_id;
  end if;

  if v_i.tipo = 'produto' and v_i.produto_id is not null then
    v_sobra := public.sos_estoque_sobra(v_i.produto_id);
    v_estado := case when v_sobra >= 0 then 'reservado' else 'necessario' end;
    update public.sos_itens set estado = v_estado where id = p_item;
    if v_i.os_item_id is not null then
      -- A peça já na OS acompanha a nova decisão, menos quando já foi usada:
      -- aí o consumo é fato, não compromisso.
      update public.os_produtos set estado = v_estado
       where id = v_i.os_item_id and estado <> 'utilizado';
    end if;
  end if;
end;
$$;

-- ==================================================== sincronizar com a OS
-- Agora CARREGA a decisão, não a refaz. A única transição que resta é para
-- `utilizado`, quando o serviço terminou — isso é um fato novo.
create or replace function public.sos_sincronizar_itens_os(p_chamado uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_os     uuid;
  v_status public.sos_status;
  v_it     public.sos_itens;
  v_id     uuid;
  v_ord    integer;
  v_n      integer := 0;
  v_estado public.estado_produto_os;
begin
  select os_id, status into v_os, v_status from public.sos_chamados where id = p_chamado;
  if v_os is null then return 0; end if;
  for v_it in select * from public.sos_itens where chamado_id = p_chamado and os_item_id is null order by created_at loop
    if v_it.tipo = 'produto' then
      v_estado := case
        when v_status in ('servico_finalizado', 'concluido') then 'utilizado'
        -- A decisão do lançamento, intacta. `coalesce` cobre a linha antiga
        -- que ainda não tenha estado gravado.
        else coalesce(v_it.estado, 'necessario') end;
      select coalesce(max(ordem), 0) + 1 into v_ord from public.os_produtos where os_id = v_os;
      insert into public.os_produtos (os_id, produto_id, codigo, descricao, unidade, quantidade, valor_unitario, desconto, ordem, estado)
      values (v_os, v_it.produto_id, v_it.codigo, v_it.descricao, coalesce(v_it.unidade, 'UN'), v_it.quantidade, v_it.valor_unitario, v_it.desconto, v_ord, v_estado)
      returning id into v_id;
    else
      select coalesce(max(ordem), 0) + 1 into v_ord from public.os_servicos where os_id = v_os;
      insert into public.os_servicos (os_id, servico_id, codigo, descricao, quantidade, valor_unitario, desconto, ordem)
      values (v_os, v_it.servico_id, v_it.codigo, v_it.descricao, v_it.quantidade, v_it.valor_unitario, v_it.desconto, v_ord)
      returning id into v_id;
    end if;
    update public.sos_itens set os_item_id = v_id where id = v_it.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

-- ================================================ o mesmo pela OS em campo
-- `sos_os_adicionar_item` tinha a corrida IDÊNTICA: lia
-- `sos_estoque_disponivel` solto e inseria depois. Quando a OS é de um
-- socorro ainda aberto ela delega para `sos_adicionar_item` (e aí já está
-- resolvido); o caminho direto, de OS sem chamado aberto, ficava sem trava.
create or replace function public.sos_os_adicionar_item(p_os uuid, p_tipo text, p_ref uuid, p_quantidade numeric default 1)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_acesso jsonb := public.sos_acesso_os(p_os);
  v_ch     public.sos_chamados;
  v_p      public.produtos;
  v_s      public.servicos;
  v_disp   numeric;
  v_sobra  numeric;
  v_estado public.estado_produto_os;
  v_id     uuid;
  v_ord    integer;
  v_num    bigint;
begin
  if v_acesso is null or not (v_acesso->>'editar')::boolean then raise exception 'Esta OS não pode ser alterada por você.'; end if;
  if coalesce(p_quantidade, 0) <= 0 then raise exception 'Quantidade inválida.'; end if;

  -- OS de um socorro ainda aberto: o item entra pelo SOS (os dois lados iguais).
  select * into v_ch from public.sos_chamados c
  where c.id = (v_acesso->>'chamado_id')::uuid and c.status not in ('concluido', 'cancelado');
  if found and public.sos_pode_atender(v_ch.id) then
    return public.sos_adicionar_item(v_ch.id, p_tipo, p_ref, p_quantidade);
  end if;

  select numero into v_num from public.ordens_servico where id = p_os;
  if p_tipo = 'produto' then
    -- Trava antes de decidir, como no lançamento pelo chamado.
    select * into v_p from public.produtos where id = p_ref and situacao = 'ativo' for update;
    if not found then raise exception 'Produto não encontrado no catálogo.'; end if;
    v_disp := public.sos_estoque_disponivel(v_p.id);
    select coalesce(max(ordem), 0) + 1 into v_ord from public.os_produtos where os_id = p_os;
    insert into public.os_produtos (os_id, produto_id, codigo, descricao, unidade, quantidade, valor_unitario, ordem, estado)
    values (p_os, v_p.id, v_p.codigo, v_p.descricao, coalesce(v_p.unidade, 'UN'), p_quantidade, coalesce(v_p.preco_venda, 0), v_ord, 'necessario')
    returning id into v_id;
    -- Com a linha inserida, o comprometido já conta este item.
    v_sobra := public.sos_estoque_sobra(v_p.id);
    v_estado := case when v_sobra >= 0 then 'reservado' else 'necessario' end;
    update public.os_produtos set estado = v_estado where id = v_id;
    if v_estado = 'necessario' then
      perform public.sos_avisar_falta_estoque(v_p.descricao, p_quantidade, greatest(v_disp, 0),
                                              'OS ' || v_num, '/operacao/ordens-de-servico?os=' || p_os);
    end if;
  elsif p_tipo = 'servico' then
    select * into v_s from public.servicos where id = p_ref and situacao = 'ativo';
    if not found then raise exception 'Serviço não encontrado no catálogo.'; end if;
    select coalesce(max(ordem), 0) + 1 into v_ord from public.os_servicos where os_id = p_os;
    insert into public.os_servicos (os_id, servico_id, codigo, descricao, quantidade, valor_unitario, ordem)
    values (p_os, v_s.id, v_s.codigo, v_s.descricao, p_quantidade, coalesce(v_s.valor_padrao, 0), v_ord)
    returning id into v_id;
  else
    raise exception 'Tipo de item inválido.';
  end if;

  insert into public.os_eventos (os_id, tipo, titulo, descricao, usuario_id, dados)
  values (p_os, 'item', 'Item lançado pelo app SOS', coalesce(v_p.descricao, v_s.descricao),
          (select id from public.usuarios where id = auth.uid()),
          jsonb_build_object('tipo', p_tipo, 'quantidade', p_quantidade, 'estado', v_estado));
  return jsonb_build_object('id', v_id, 'tipo', p_tipo)
    || case when p_tipo = 'produto'
            then jsonb_build_object('estoque', jsonb_build_object(
                   'disponivel_antes', v_disp, 'estado', v_estado, 'faltou', v_estado = 'necessario'))
            else '{}'::jsonb end;
end;
$$;

-- ============================================ quantidade na OS em campo
-- Antes, mudar a quantidade NÃO reavaliava o estado: uma peça reservada para
-- 1 unidade continuava "reservada" depois de virar 50, sem estoque para
-- nenhuma das 49 restantes. A promessa parava de corresponder ao estoque, e
-- nada no sistema dizia isso.
create or replace function public.sos_os_alterar_item(p_os uuid, p_item uuid, p_quantidade numeric)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_acesso  jsonb := public.sos_acesso_os(p_os);
  v_sos     public.sos_itens;
  v_produto uuid;
  v_estado  public.estado_produto_os;
begin
  if v_acesso is null or not (v_acesso->>'editar')::boolean then raise exception 'Esta OS não pode ser alterada por você.'; end if;
  if not exists (select 1 from public.os_produtos where id = p_item and os_id = p_os)
     and not exists (select 1 from public.os_servicos where id = p_item and os_id = p_os) then
    raise exception 'Item não encontrado nesta OS.';
  end if;

  select * into v_sos from public.sos_itens where os_item_id = p_item;
  if found and public.sos_pode_atender(v_sos.chamado_id)
     and exists (select 1 from public.sos_chamados where id = v_sos.chamado_id and status not in ('concluido', 'cancelado')) then
    if coalesce(p_quantidade, 0) <= 0 then perform public.sos_remover_item(v_sos.id);
    else perform public.sos_alterar_item(v_sos.id, p_quantidade); end if;
    return;
  end if;

  if coalesce(p_quantidade, 0) <= 0 then
    update public.os_produtos set situacao = 'cancelado' where id = p_item and os_id = p_os;
    update public.os_servicos set situacao = 'cancelado' where id = p_item and os_id = p_os;
    return;
  end if;

  select produto_id into v_produto from public.os_produtos where id = p_item and os_id = p_os;
  if v_produto is not null then
    perform 1 from public.produtos where id = v_produto for update;
    update public.os_produtos set quantidade = p_quantidade where id = p_item and os_id = p_os;
    v_estado := case when public.sos_estoque_sobra(v_produto) >= 0 then 'reservado' else 'necessario' end;
    -- Peça já utilizada não volta a ser compromisso: o consumo é fato.
    update public.os_produtos set estado = v_estado
     where id = p_item and os_id = p_os and estado <> 'utilizado';
  else
    update public.os_produtos set quantidade = p_quantidade where id = p_item and os_id = p_os;
  end if;
  update public.os_servicos set quantidade = p_quantidade where id = p_item and os_id = p_os;
end;
$$;


-- ==========================================================================
-- ARQUIVO 6 de 6: 20261007_sos_orcamento_versionado.sql
-- ==========================================================================

-- SOS Tecnoar — orçamento versionado: aprovação velha não autoriza escopo novo.
-- Roda depois de 20261006. Idempotente.
--
-- O BUG (critério A11)
--
-- Depois de o cliente aprovar, qualquer mudança nos itens disparava
-- `sos_itens_orcamento`, que marcava `orcamento_desatualizado = true`. Só que
-- `orcamento_status` continuava `'aprovado'` — e é esse o único campo que a
-- trava de início de serviço consulta:
--
--     if new.status = 'servico_iniciado' … and new.orcamento_status is distinct from 'aprovado'
--        and exigir_aprovacao_orcamento then raise …
--
-- Resultado: o cliente aprovava R$ 500, o mecânico acrescentava duas peças, e
-- o serviço seguia autorizado em R$ 1.500. O sinalizador existia e não
-- segurava nada. A especificação é direta: "Aprovação anterior não autoriza
-- automaticamente a nova versão".
--
-- Também faltava o que a seção 8 pede: "guardar confirmação de orçamento
-- vinculada à VERSÃO, autor e horário". Havia um orçamento só, sobrescrito a
-- cada envio: a versão aprovada e o valor aprovado se perdiam no reenvio, e
-- não dava para mostrar ao cliente o que ele aprovou.
--
-- O DESENHO
--
-- `sos_orcamentos` guarda cada versão enviada, com a FOTO dos itens no
-- momento do envio, quem respondeu, quando e como. O chamado continua com os
-- campos espelho de antes (a tela do app lê deles), mais duas colunas que
-- separam dois fatos diferentes:
--
--   · `orcamento_versao`          — a versão vigente, a última enviada
--   · `orcamento_versao_aprovada` — a versão que o cliente aprovou
--
-- Autorização passa a ser a comparação das duas, não um `status` solto:
-- `sos_escopo_autorizado()`. Assim "a versão 2 foi aprovada" continua sendo um
-- fato verdadeiro no histórico mesmo depois de o escopo mudar — o que deixa de
-- ser verdade é que ela autorize o escopo de agora.

-- ================================================================ versões
create table if not exists public.sos_orcamentos (
  id             uuid primary key default gen_random_uuid(),
  chamado_id     uuid not null references public.sos_chamados(id) on delete cascade,
  versao         integer not null,
  valor          numeric not null default 0,
  -- A foto dos itens no envio. Sem ela, "o que foi aprovado" seria uma
  -- consulta ao estado de hoje, que é justamente o que mudou.
  itens          jsonb not null default '[]'::jsonb,
  observacao     text,
  enviado_em     timestamptz not null default now(),
  -- `auth.users`, não `usuarios`: quem responde pode ser a conta do
  -- caminhoneiro no app, que não é usuário do sistema. É a mesma referência
  -- que `sos_chamados.orcamento_respondido_por` usa desde 20260914.
  enviado_por    uuid references auth.users(id) on delete set null,
  -- Mesmo formato de `sos_chamados.orcamento_status` (texto com check, não
  -- enum), mais `substituido`: a versão que deixou de valer porque veio outra
  -- não foi recusada pelo cliente, e registrar isso como recusa contaria uma
  -- história errada numa discussão de cobrança.
  status         text not null default 'pendente'
                 check (status in ('pendente', 'aprovado', 'recusado', 'substituido')),
  respondido_em  timestamptz,
  respondido_por uuid references auth.users(id) on delete set null,
  -- Quem respondeu: o cliente no app, ou a central registrando o que ele
  -- disse por telefone. São coisas diferentes numa discussão de cobrança.
  respondido_papel public.sos_papel,
  assinatura     text,
  -- Deixou de valer porque veio uma versão depois dela.
  substituido_em timestamptz,
  created_at     timestamptz not null default now()
);

create unique index if not exists sos_orcamentos_versao_uk
  on public.sos_orcamentos (chamado_id, versao);
create index if not exists sos_orcamentos_chamado_ix
  on public.sos_orcamentos (chamado_id, versao desc);

alter table public.sos_chamados
  add column if not exists orcamento_versao integer not null default 0;
alter table public.sos_chamados
  add column if not exists orcamento_versao_aprovada integer;

comment on column public.sos_chamados.orcamento_versao is
  'Versão vigente do orçamento (a última enviada). 0 = nenhum orçamento enviado.';
comment on column public.sos_chamados.orcamento_versao_aprovada is
  'Versão que o cliente aprovou. Autoriza o escopo só enquanto for igual à vigente — ver sos_escopo_autorizado.';

alter table public.sos_orcamentos enable row level security;

drop policy if exists sos_orcamentos_ler on public.sos_orcamentos;
-- Quem pode ver o chamado pode ver o que foi orçado nele: o cliente precisa
-- rever o que aprovou, e a equipe precisa do histórico.
create policy sos_orcamentos_ler on public.sos_orcamentos
  for select to authenticated using ((select public.sos_pode_ver_chamado(chamado_id)));

-- Chamados que já têm orçamento enviado ganham a versão 1, com o que se sabe.
-- Sem isto eles ficariam com `orcamento_versao = 0` e um `orcamento_status`
-- preenchido: dois campos contando histórias diferentes.
insert into public.sos_orcamentos
  (chamado_id, versao, valor, itens, observacao, enviado_em, status, respondido_em, respondido_por, assinatura)
select c.id, 1, coalesce(c.orcamento_valor, 0),
       coalesce((select jsonb_agg(jsonb_build_object(
                   'descricao', i.descricao, 'quantidade', i.quantidade,
                   'valor_unitario', i.valor_unitario, 'valor_total', i.valor_total))
                 from public.sos_itens i where i.chamado_id = c.id), '[]'::jsonb),
       c.orcamento_observacao, coalesce(c.orcamento_enviado_em, c.created_at),
       c.orcamento_status, c.orcamento_respondido_em, c.orcamento_respondido_por, c.orcamento_assinatura
from public.sos_chamados c
where c.orcamento_status is not null
  and not exists (select 1 from public.sos_orcamentos o where o.chamado_id = c.id);

update public.sos_chamados c
set orcamento_versao = 1,
    orcamento_versao_aprovada = case when c.orcamento_status = 'aprovado' then 1 end
where c.orcamento_status is not null and c.orcamento_versao = 0;

-- ========================================================= autorização
-- A pergunta que a operação faz é "posso executar ISTO?", e ela tem três
-- respostas, não duas: sim; não, porque ninguém aprovou; não, porque o que
-- foi aprovado não é mais o que está na lista.
create or replace function public.sos_escopo_autorizado(p_chamado uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((
    select c.orcamento_versao_aprovada is not null
       and c.orcamento_versao_aprovada = c.orcamento_versao
       and not coalesce(c.orcamento_desatualizado, false)
    from public.sos_chamados c where c.id = p_chamado
  ), false)
$$;

comment on function public.sos_escopo_autorizado(uuid) is
  'O cliente aprovou EXATAMENTE o escopo que está na lista agora. Mudou um item depois da aprovação, devolve falso até uma nova aprovação.';

revoke execute on function public.sos_escopo_autorizado(uuid) from public, anon;
grant execute on function public.sos_escopo_autorizado(uuid) to authenticated, service_role;

-- ===================================================== enviar orçamento
-- Cada envio é uma VERSÃO NOVA, com a foto dos itens. A anterior, se ainda
-- estava pendente, é marcada como substituída — não some, e não fica
-- eternamente "aguardando resposta" de algo que já não é o que será feito.
create or replace function public.sos_enviar_orcamento(p_chamado uuid, p_observacao text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_c      public.sos_chamados;
  v_total  numeric;
  v_n      integer;
  v_versao integer;
  v_itens  jsonb;
begin
  if not public.sos_pode_atender(p_chamado) then raise exception 'Sem permissão.'; end if;
  select * into v_c from public.sos_chamados where id = p_chamado for update;
  if v_c.status not in ('no_local', 'servico_iniciado') then
    raise exception 'O orçamento é enviado com o mecânico no local.';
  end if;
  select count(*), coalesce(sum(valor_total), 0) into v_n, v_total from public.sos_itens where chamado_id = p_chamado;
  if v_n = 0 then raise exception 'Lance as peças e serviços antes de enviar o orçamento.'; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'tipo', i.tipo, 'codigo', i.codigo, 'descricao', i.descricao, 'unidade', i.unidade,
           'quantidade', i.quantidade, 'valor_unitario', i.valor_unitario,
           'desconto', i.desconto, 'valor_total', i.valor_total) order by i.created_at), '[]'::jsonb)
    into v_itens
  from public.sos_itens i where i.chamado_id = p_chamado;

  update public.sos_orcamentos
  set status = 'substituido', substituido_em = now()
  where chamado_id = p_chamado and status = 'pendente';

  v_versao := coalesce(v_c.orcamento_versao, 0) + 1;
  insert into public.sos_orcamentos (chamado_id, versao, valor, itens, observacao, enviado_por)
  values (p_chamado, v_versao, v_total, v_itens, nullif(trim(p_observacao), ''), auth.uid());

  update public.sos_chamados
  set orcamento_versao = v_versao,
      -- A aprovação anterior deixa de autorizar: o escopo é outro.
      orcamento_versao_aprovada = null,
      orcamento_status = 'pendente', orcamento_valor = v_total, orcamento_enviado_em = now(),
      orcamento_respondido_em = null, orcamento_respondido_por = null, orcamento_assinatura = null,
      orcamento_desatualizado = false, orcamento_observacao = nullif(trim(p_observacao), '')
  where id = p_chamado;

  perform public.sos_registrar_evento(p_chamado, 'orcamento',
    'Orçamento enviado ao cliente' || case when v_versao > 1 then ' · versão ' || v_versao else '' end,
    v_n || ' ite' || case when v_n = 1 then 'm' else 'ns' end || ' · ' || public.sos_moeda(v_total),
    jsonb_build_object('valor', v_total, 'itens', v_n, 'versao', v_versao), null, null, null);
  perform public.sos_notificar(v_c.conta_usuario_id, '🧾 Orçamento para aprovar · ' || v_c.protocolo,
    case when v_versao > 1 then 'Orçamento atualizado: ' else 'Total de ' end
      || public.sos_moeda(v_total) || '. Toque para ver os itens e aprovar.',
    '/app/chamado/' || p_chamado);
  return (select to_jsonb(c) from public.sos_chamados c where c.id = p_chamado);
end;
$$;

-- ==================================================== responder orçamento
-- A resposta é gravada NA VERSÃO, com autor, horário e papel. O chamado
-- espelha o resultado para a tela, e `orcamento_versao_aprovada` é o que
-- passa a autorizar o escopo.
create or replace function public.sos_responder_orcamento(
  p_chamado uuid, p_aprovado boolean, p_assinatura text default null, p_observacao text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_c       public.sos_chamados;
  v_cliente boolean;
  v_u       uuid;
  v_orc     public.sos_orcamentos;
begin
  select * into v_c from public.sos_chamados where id = p_chamado for update;
  if not found then raise exception 'Chamado não encontrado.'; end if;
  v_cliente := v_c.conta_usuario_id = auth.uid()
               or (v_c.cliente_id = public.sos_cliente_atual() and not public.sos_eh_equipe());
  if not v_cliente and not public.tem_permissao('sos', 'editar') then
    raise exception 'Só o cliente (ou a central) responde o orçamento.';
  end if;
  if v_c.orcamento_status is distinct from 'pendente' then raise exception 'Não há orçamento aguardando resposta.'; end if;
  if p_aprovado and v_cliente and (p_assinatura is null or split_part(p_assinatura, '/', 1) <> p_chamado::text) then
    raise exception 'Assine para aprovar o orçamento.';
  end if;
  if not v_cliente and nullif(trim(coalesce(p_observacao, '')), '') is null then
    raise exception 'Informe como o cliente respondeu (ex.: aprovado por telefone com o João).';
  end if;

  select * into v_orc from public.sos_orcamentos
  where chamado_id = p_chamado and versao = v_c.orcamento_versao;
  if not found then raise exception 'Versão do orçamento não encontrada.'; end if;

  update public.sos_orcamentos
  set status = case when p_aprovado then 'aprovado' else 'recusado' end,
      respondido_em = now(), respondido_por = auth.uid(),
      respondido_papel = case when v_cliente then 'cliente' else 'central' end::public.sos_papel,
      assinatura = case when p_aprovado then p_assinatura end
  where id = v_orc.id;

  update public.sos_chamados
  set orcamento_status = case when p_aprovado then 'aprovado' else 'recusado' end,
      orcamento_versao_aprovada = case when p_aprovado then v_c.orcamento_versao end,
      orcamento_respondido_em = now(), orcamento_respondido_por = auth.uid(),
      orcamento_assinatura = case when p_aprovado then p_assinatura end,
      orcamento_observacao = coalesce(nullif(trim(p_observacao), ''), orcamento_observacao)
  where id = p_chamado;

  perform public.sos_registrar_evento(p_chamado, 'orcamento',
    case when p_aprovado then 'Orçamento aprovado' else 'Orçamento recusado' end
      || case when v_c.orcamento_versao > 1 then ' · versão ' || v_c.orcamento_versao else '' end
      || case when v_cliente then '' else ' (registrado pela central)' end,
    p_observacao,
    jsonb_build_object('aprovado', p_aprovado, 'valor', v_orc.valor, 'versao', v_c.orcamento_versao),
    null, null, null);
  perform public.sos_notificar(v_c.mecanico_id,
    case when p_aprovado then '✅ Orçamento aprovado · ' else '❌ Orçamento recusado · ' end || v_c.protocolo,
    coalesce(nullif(trim(p_observacao), ''), public.sos_moeda(v_orc.valor)), '/app/chamado/' || p_chamado);
  if not p_aprovado then
    for v_u in select * from public.sos_usuarios_central() loop
      perform public.sos_notificar(v_u, 'Orçamento recusado · ' || v_c.protocolo, coalesce(p_observacao, ''), '/sos?chamado=' || p_chamado);
    end loop;
  end if;
  return (select to_jsonb(c) from public.sos_chamados c where c.id = p_chamado);
end;
$$;

-- ============================================ item mudou depois da aprovação
-- Antes, isto só acendia um sinalizador. Agora também avisa quem precisa
-- agir: sem uma nova aprovação, o serviço não começa.
create or replace function public.sos_itens_orcamento()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_c public.sos_chamados;
begin
  select * into v_c from public.sos_chamados
  where id = coalesce(new.chamado_id, old.chamado_id);
  if not found or v_c.orcamento_status is null then return null; end if;

  if not coalesce(v_c.orcamento_desatualizado, false) then
    update public.sos_chamados set orcamento_desatualizado = true where id = v_c.id;

    if v_c.orcamento_versao_aprovada is not null then
      -- Aprovado e mudou: o escopo autorizado e o escopo real se separaram.
      -- Quem está no local precisa saber antes de continuar.
      perform public.sos_registrar_evento(v_c.id, 'orcamento',
        'Itens mudaram depois da aprovação',
        'A aprovação da versão ' || v_c.orcamento_versao_aprovada
          || ' não cobre o escopo atual. Envie o orçamento de novo para o cliente aprovar.',
        jsonb_build_object('versao_aprovada', v_c.orcamento_versao_aprovada), null, null, 'sistema');
      perform public.sos_notificar(v_c.mecanico_id, '⚠️ Orçamento precisa de nova aprovação · ' || v_c.protocolo,
        'Os itens mudaram depois do aceite do cliente. Reenvie o orçamento.', '/app/chamado/' || v_c.id);
    end if;
  end if;
  return null;
end;
$$;

-- ================================================= trava de início do serviço
-- O gatilho do chamado precisa ser reescrito por inteiro (é `create or
-- replace`), então o que está aqui é a versão de 20261002 com UMA mudança: a
-- trava passa a consultar `sos_escopo_autorizado` em vez do `orcamento_status`
-- solto, e a mensagem diz qual dos dois casos é.
create or replace function public.sos_chamados_antes()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_ct  public.sos_contratos;
  v_cob record;
begin
  if tg_op = 'INSERT' then
    new.protocolo := 'SOS-' || to_char(now() at time zone 'America/Sao_Paulo', 'YYYY') || '-' || lpad(new.numero::text, 6, '0');
    new.espera_desde := coalesce(new.espera_desde, now());
    -- Frotista com contrato: prazo de chegada e prioridade mínima do contrato.
    v_ct := public.sos_contrato_vigente(new.cliente_id);
    if v_ct.id is not null then
      new.contrato_id := v_ct.id;
      new.sla_chegada_min := v_ct.prazo_chegada_min;
      if new.prioridade < v_ct.prioridade then new.prioridade := v_ct.prioridade; end if;
    end if;
  else
    -- Nova espera (voltou para a fila, ou foi atribuído a outro mecânico):
    -- o prazo de aceite recomeça e os avisos do vigia zeram.
    if new.status in ('recebido', 'procurando_mecanico')
       and (new.mecanico_id is distinct from old.mecanico_id or old.status not in ('recebido', 'procurando_mecanico')) then
      new.espera_desde := now();
      new.alerta_nivel := 0;
      new.alerta_em := null;
    end if;
    -- Saída para o cliente: guarda a previsão e a distância iniciais (base do
    -- "atrasado" e da taxa de deslocamento).
    if new.status = 'a_caminho' and old.status is distinct from 'a_caminho' then
      new.eta_inicial_min := new.eta_min;
      new.distancia_inicial_km := new.distancia_km;
      new.atraso_avisado_em := null;
      new.sinal_avisado_em := null;
    elsif new.mecanico_id is distinct from old.mecanico_id then
      new.eta_inicial_min := null;
      new.distancia_inicial_km := null;
      new.atraso_avisado_em := null;
      new.sinal_avisado_em := null;
    end if;
    -- Com a regra ligada, o serviço só começa com o escopo ATUAL aprovado.
    if new.status = 'servico_iniciado' and old.status is distinct from 'servico_iniciado'
       and coalesce((select exigir_aprovacao_orcamento from public.sos_config where singleton), false)
       and not (new.orcamento_versao_aprovada is not null
                and new.orcamento_versao_aprovada = new.orcamento_versao
                and not coalesce(new.orcamento_desatualizado, false)) then
      if new.orcamento_versao_aprovada is not null then
        raise exception 'Os itens mudaram depois da aprovação. Envie o orçamento de novo e aguarde o cliente aprovar.';
      else
        raise exception 'Envie o orçamento e aguarde o cliente aprovar antes de iniciar o serviço.';
      end if;
    end if;
  end if;

  -- COBERTURA COMERCIAL (acréscimo de 20261002): no nascimento do chamado e a
  -- cada correção de ponto, porque mover o pino no mapa muda a área.
  if tg_op = 'INSERT'
     or new.latitude is distinct from old.latitude
     or new.longitude is distinct from old.longitude then
    new.cobertura_km := null;
    new.cobertura_base_id := null;
    new.dentro_cobertura := null;
    if new.latitude is not null and new.longitude is not null then
      select * into v_cob from public.sos_cobertura(new.latitude, new.longitude, null);
      -- Sem base com coordenada, os três campos ficam nulos: cobertura
      -- DESCONHECIDA, que o despacho trata diferente de "fora da área".
      if found then
        new.cobertura_km := v_cob.km;
        new.cobertura_base_id := v_cob.base_id;
        new.dentro_cobertura := v_cob.dentro;
      end if;
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

-- ==================================================== versões pela tela
create or replace function public.sos_orcamentos_do_chamado(p_chamado uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case when not public.sos_pode_ver_chamado(p_chamado) then '[]'::jsonb else
    coalesce((select jsonb_agg(to_jsonb(o) order by o.versao desc)
              from public.sos_orcamentos o where o.chamado_id = p_chamado), '[]'::jsonb)
  end
$$;

revoke execute on function public.sos_orcamentos_do_chamado(uuid) from public, anon;
grant execute on function public.sos_orcamentos_do_chamado(uuid) to authenticated, service_role;
