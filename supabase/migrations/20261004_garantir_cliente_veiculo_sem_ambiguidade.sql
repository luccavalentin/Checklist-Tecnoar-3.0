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
