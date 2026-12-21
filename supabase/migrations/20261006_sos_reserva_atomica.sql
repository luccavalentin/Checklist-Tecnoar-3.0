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
