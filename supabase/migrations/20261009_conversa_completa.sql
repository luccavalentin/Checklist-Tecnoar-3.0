-- ============================================================================
-- A conversa entre motorista e mecânico, completa.
-- ============================================================================
--
-- O QUE EXISTIA
--
-- `sos_mensagens` guardava texto, um caminho de mídia que ninguém enviava
-- pela conversa, e `lida_em`. A tela era uma caixa de 46% da altura enfiada
-- no fim do acompanhamento. Funcionava como registro; não funcionava como
-- CONVERSA — que é o que duas pessoas fazem quando uma está parada no
-- acostamento e a outra está dirigindo para lá.
--
-- O QUE FALTAVA, E POR QUE CADA COISA IMPORTA AQUI
--
-- · ÁUDIO. É o canal natural das duas pontas: o motorista está com a mão
--   suja e o mecânico está ao volante. Texto exige parar o que se está
--   fazendo; voz não.
--
-- · ENTREGUE vs LIDA. Só havia `lida_em`, então um tique só dizia "saiu
--   daqui". A pergunta que angustia quem está parado no escuro não é "saiu?",
--   é "chegou nele?". Sem o estado intermediário não dá para responder.
--
-- · RESPONDER CITANDO. Numa conversa com fotos, áudios e localização
--   misturados, "esse aí" não identifica nada.
--
-- · LOCALIZAÇÃO COMO MENSAGEM. O ponto do chamado é onde o caminhão parou.
--   Durante o atendimento as duas pontas precisam mandar outros pontos — "te
--   espero no posto 300 m à frente" — e isso não cabe em texto.
--
-- · APAGAR. Mandou a foto errada, mandou o áudio pela metade. Sem apagar, o
--   erro fica para sempre na frente de quem precisa ler a conversa com
--   pressa.
--
-- O QUE DELIBERADAMENTE NÃO ESTÁ AQUI
--
-- · "DIGITANDO…" E PRESENÇA NÃO VIRAM LINHA DE TABELA. São estado efêmero:
--   valem por dois segundos e não têm valor nenhum depois. Gravar isso seria
--   uma escrita no banco por tecla digitada — amplificação de escrita absurda
--   para um dado que nasce morto, e ainda deixaria lixo acumulado. Vão por
--   broadcast e presence do Realtime, que existem exatamente para isso e não
--   tocam no disco.
--
-- · EDITAR MENSAGEM. A conversa de um socorro é registro de atendimento, e
--   entra em discussão de garantia e de cobrança. Texto que muda depois de
--   lido destrói esse valor. Apagar deixa a lápide ("Mensagem apagada"), que
--   é honesto; editar silenciosamente, não.

-- ── colunas ────────────────────────────────────────────────────────────────

alter table public.sos_mensagens
  add column if not exists responde_a   uuid references public.sos_mensagens(id) on delete set null,
  add column if not exists entregue_em  timestamptz,
  add column if not exists apagada_em   timestamptz,
  add column if not exists duracao_seg  smallint,
  add column if not exists local_lat    double precision,
  add column if not exists local_lng    double precision;

comment on column public.sos_mensagens.entregue_em is
  'Chegou ao aparelho do outro lado (ele abriu o chamado). Diferente de '
  'lida_em: entregue é o segundo tique cinza, lida é o azul.';
comment on column public.sos_mensagens.apagada_em is
  'Lápide. A linha FICA — a conversa é registro de atendimento e entra em '
  'discussão de garantia. O texto some da tela, o fato de ter existido não.';

-- Quem responde a quem é lido o tempo todo para montar a citação.
create index if not exists sos_mensagens_responde on public.sos_mensagens (responde_a)
  where responde_a is not null;

-- ── enviar ─────────────────────────────────────────────────────────────────
--
-- A assinatura antiga tinha 5 parâmetros. Acrescentar parâmetros com valor
-- padrão criaria DUAS funções visíveis ao mesmo tempo, e uma chamada com 5
-- argumentos passaria a ser ambígua ("function is not unique") — ou seja, o
-- aplicativo em produção quebraria no instante em que esta migração rodasse.
-- Por isso a antiga é derrubada e a nova nasce com todos os parâmetros: quem
-- chama com 5 continua funcionando, porque o resto tem padrão.

drop function if exists public.sos_enviar_mensagem(uuid, text, text, text, boolean);

create or replace function public.sos_enviar_mensagem(
  p_chamado uuid,
  p_texto text,
  p_midia_caminho text default null,
  p_midia_tipo text default null,
  p_rapida boolean default false,
  p_responde_a uuid default null,
  p_duracao_seg smallint default null,
  p_lat double precision default null,
  p_lng double precision default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
  v_papel public.sos_papel;
begin
  if not public.sos_pode_ver_chamado(p_chamado) then raise exception 'Sem acesso ao chamado.'; end if;

  -- Vazia continua proibida, mas agora localização também conta como conteúdo.
  if nullif(trim(coalesce(p_texto, '')), '') is null
     and p_midia_caminho is null
     and p_lat is null then
    raise exception 'Mensagem vazia.';
  end if;

  if exists (select 1 from public.sos_chamados where id = p_chamado and status in ('concluido', 'cancelado')) then
    raise exception 'Chamado encerrado: a conversa foi fechada.';
  end if;

  -- Citar mensagem de OUTRO chamado vazaria conteúdo entre atendimentos.
  if p_responde_a is not null
     and not exists (select 1 from public.sos_mensagens where id = p_responde_a and chamado_id = p_chamado) then
    raise exception 'A mensagem citada não é deste chamado.';
  end if;

  select case when c.mecanico_id = auth.uid() then 'mecanico'::public.sos_papel
              when c.conta_usuario_id = auth.uid() then 'cliente'::public.sos_papel
              else public.sos_papel_atual() end
    into v_papel from public.sos_chamados c where c.id = p_chamado;

  insert into public.sos_mensagens (
    chamado_id, autor_id, autor_papel, autor_nome, texto,
    midia_caminho, midia_tipo, rapida, responde_a, duracao_seg, local_lat, local_lng
  )
  values (
    p_chamado, auth.uid(), v_papel, public.sos_nome_conta(auth.uid()), left(p_texto, 2000),
    p_midia_caminho, p_midia_tipo, coalesce(p_rapida, false), p_responde_a,
    p_duracao_seg,
    -- Coordenada só entra em par: metade de um ponto é pior que ponto nenhum,
    -- porque desenha um pino em lugar errado.
    case when p_lat is not null and p_lng is not null then p_lat end,
    case when p_lat is not null and p_lng is not null then p_lng end
  )
  returning id into v_id;
  return v_id;
end;
$$;

-- ── entregue e lida ────────────────────────────────────────────────────────

/*
 * Dois tiques cinza: chegou ao aparelho do outro.
 *
 * Chamado pelo app assim que a conversa carrega, mesmo sem a tela da conversa
 * estar aberta — é essa a diferença entre "entregue" e "lida". Quem está
 * parado no acostamento precisa saber que a mensagem CHEGOU mesmo antes de o
 * mecânico abrir a tela.
 */
create or replace function public.sos_marcar_mensagens_entregues(p_chamado uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.sos_pode_ver_chamado(p_chamado) then return; end if;
  update public.sos_mensagens
     set entregue_em = now()
   where chamado_id = p_chamado
     and entregue_em is null
     and autor_id is distinct from auth.uid();
end;
$$;

/*
 * Tique azul. Preenche `entregue_em` junto quando ele ainda estiver vazio:
 * ler sem ter entregue é impossível, e sem isso uma mensagem lida ficaria
 * exibindo um tique só.
 */
create or replace function public.sos_marcar_mensagens_lidas(p_chamado uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.sos_pode_ver_chamado(p_chamado) then return; end if;
  update public.sos_mensagens
     set lida_em = now(),
         entregue_em = coalesce(entregue_em, now())
   where chamado_id = p_chamado
     and lida_em is null
     and autor_id is distinct from auth.uid();
end;
$$;

-- ── apagar ─────────────────────────────────────────────────────────────────

/*
 * Apagar para todos, com lápide.
 *
 * Três limites, e cada um tem motivo:
 *
 * · SÓ A PRÓPRIA MENSAGEM. Apagar a do outro seria apagar prova alheia.
 * · SÓ ATÉ UMA HORA. É tempo de sobra para corrigir foto trocada ou áudio
 *   cortado, e curto o bastante para não reescrever a história de um
 *   atendimento já encerrado.
 * · A LINHA FICA. `apagada_em` é lápide, não `delete`. A conversa de um
 *   socorro entra em discussão de garantia e de cobrança; sumir com a linha
 *   inteira destruiria o registro. A tela mostra "Mensagem apagada", que é o
 *   que o WhatsApp faz e o que as pessoas esperam.
 *
 * O texto e a mídia são zerados de verdade — lápide que guarda o conteúdo
 * não apaga nada, só esconde de quem não sabe consultar o banco.
 */
create or replace function public.sos_apagar_mensagem(p_mensagem uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_m record;
begin
  select m.id, m.chamado_id, m.autor_id, m.created_at, m.apagada_em
    into v_m
    from public.sos_mensagens m
   where m.id = p_mensagem;

  if v_m.id is null then raise exception 'Mensagem não encontrada.'; end if;
  if not public.sos_pode_ver_chamado(v_m.chamado_id) then raise exception 'Sem acesso ao chamado.'; end if;
  if v_m.apagada_em is not null then return; end if;
  if v_m.autor_id is distinct from auth.uid() then
    raise exception 'Só dá para apagar as suas próprias mensagens.';
  end if;
  if v_m.created_at < now() - interval '1 hour' then
    raise exception 'Mensagens com mais de uma hora não podem ser apagadas.';
  end if;

  update public.sos_mensagens
     set apagada_em = now(),
         texto = null,
         midia_caminho = null,
         midia_tipo = null,
         duracao_seg = null,
         local_lat = null,
         local_lng = null
   where id = p_mensagem;
end;
$$;

grant execute on function public.sos_marcar_mensagens_entregues(uuid) to authenticated;
grant execute on function public.sos_apagar_mensagem(uuid) to authenticated;
