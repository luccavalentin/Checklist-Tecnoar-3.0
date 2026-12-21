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
