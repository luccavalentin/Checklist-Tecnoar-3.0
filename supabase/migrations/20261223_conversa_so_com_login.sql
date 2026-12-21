-- As funções da conversa do SOS (20261009) nasceram com o acesso padrão, que
-- inclui quem não entrou no sistema. Todas as outras já exigem login.
do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('sos_enviar_mensagem', 'sos_apagar_mensagem', 'sos_marcar_mensagens_entregues', 'sos_marcar_mensagens_lidas')
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
