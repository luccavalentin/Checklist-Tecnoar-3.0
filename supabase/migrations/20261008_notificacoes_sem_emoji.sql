-- ============================================================================
-- Tira o emoji do texto das notificações e põe a urgência numa coluna.
-- ============================================================================
--
-- O PROBLEMA
--
-- Todo aviso do SOS nascia com um emoji na frente do título — "🚨 Novo SOS
-- 2026-0042", "⚠️ Orçamento precisa de nova aprovação". Esse título vai
-- inteiro para a tela de bloqueio do motorista e do mecânico, que é onde a
-- marca da Tecnoar aparece mais exposta e menos defendida.
--
-- E não era só enfeite: o aplicativo decidia se o aviso era urgente testando
-- o emoji do começo do título (`/^(🚨|🔴|⏱|⚠️|📡|📍|⏰)/`). Ou seja, um dado
-- de comportamento viajava escondido dentro de um texto de apresentação. Quem
-- um dia reescrevesse um título "só para melhorar a redação" desligaria a
-- vibração de emergência sem perceber.
--
-- A DECISÃO: CORRIGIR NO FUNIL, NÃO NOS OITO GATILHOS
--
-- Os emojis são postos por ~20 chamadas espalhadas em oito funções de gatilho
-- grandes (`sos_chamados_antes`, `sos_vigiar`, `sos_motor_de_ondas` e
-- companhia). Reescrever essas funções só para apagar um caractere seria o
-- pior negócio possível: muito risco, nenhum ganho. Já custou caro aqui uma
-- vez — reescrever um gatilho obriga a reescrever TUDO que ele já fazia, e
-- um descuido desses reverteu a herança de contrato do `sos_chamados_antes`.
--
-- TODAS as chamadas passam por `sos_notificar`. É lá que a normalização mora:
-- uma função, um ponto de falha, zero toque nos gatilhos. Os chamadores
-- continuam podendo mandar o emoji — ele simplesmente não chega ao usuário.
--
-- COMPATIBILIDADE
--
-- A assinatura de `sos_notificar` não muda (4 argumentos), então nenhum
-- chamador precisa ser alterado nem recompilado. O aplicativo lê `urgente`
-- quando a coluna vem preenchida e cai no teste do emoji quando não vem, o
-- que mantém funcionando tanto as linhas antigas da tabela quanto um
-- ambiente onde esta migração ainda não rodou.

alter table public.notificacoes
  add column if not exists urgente boolean not null default false;

comment on column public.notificacoes.urgente is
  'Pede atenção imediata: vibra o aparelho e fica mais tempo na tela. Era '
  'deduzido do emoji no começo do título — virou dado em 08/10/2026.';

create or replace function public.sos_notificar(
  p_destinatario uuid,
  p_titulo text,
  p_mensagem text,
  p_link text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_titulo  text;
  v_urgente boolean;
begin
  if p_destinatario is null then return; end if;

  -- Tudo que vier antes da primeira letra ou dígito é marcação de urgência,
  -- não texto: o emoji, o seletor de variação invisível que acompanha o "⚠️"
  -- e o espaço depois dele. Recortar por classe em vez de listar os sete
  -- emojis conhecidos resolve também o oitavo que alguém acrescentar amanhã.
  v_titulo := btrim(regexp_replace(btrim(coalesce(p_titulo, '')), '^[^[:alnum:]]+', ''));
  v_urgente := v_titulo is distinct from btrim(coalesce(p_titulo, ''));

  -- Se o título era SÓ marcação, fica o texto original: um aviso sem título
  -- na tela de bloqueio seria pior do que um aviso feio.
  if v_titulo = '' then
    v_titulo := btrim(coalesce(p_titulo, ''));
    v_urgente := false;
  end if;

  insert into public.notificacoes (usuario_id, tipo, titulo, mensagem, link, urgente)
  values (p_destinatario, 'sistema', v_titulo, p_mensagem, p_link, v_urgente);
exception when others then
  -- Mantido do original, e de propósito: a notificação é consequência do
  -- socorro, nunca condição dele. Falhar aqui não pode derrubar o chamado.
  null;
end;
$$;
