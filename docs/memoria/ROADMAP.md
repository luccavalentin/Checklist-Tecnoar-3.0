# Roadmap

Ordem herdada de `docs/AUDITORIA-2026-09-13.md` e do plano de migração.
`(P)` pequeno · `(M)` médio · `(G)` grande.

## Agora — risco de perder trabalho ou dados

1. **Commitar e dar push.** Cerca de 42 mil linhas só neste computador. Depois,
   `deploy/publicar.sh` recusa publicar com árvore suja e grava o commit
   publicado. `(P)`
2. **Aplicar `20261009_conversa_completa.sql` e
   `20261024_chat_equipe_tecnoar.sql`** em produção — antes de clonar o banco
   para a VPS. `(P)`
3. **Backup testado:** confirmar PITR do plano Supabase, agendar o `backup.sh`
   no cron da VPS, escolher o destino **fora** da VPS, copiar o Storage (fotos e
   assinaturas) e **testar uma restauração**. `(M)`
4. **Ligar no painel do Supabase Auth:** confirmação de e-mail e proteção contra
   senha vazada. `(P)`

## Migração para a VPS — na ordem do plano

5. DNS `api.tecnoarsistemas.com.br` para `179.199.140.86` (painel da
   Hostinger). `[travado]`
6. Ligar o roteamento no Traefik: `traefik.enable` para `true` em
   `docker-compose.borda.yml`. Depende do item 5.
7. SMTP SendPulse sair da moderação, com SPF e DKIM verificados. `[travado]`
8. Decidir: subdomínio da API, destino e frequência do backup, e o JWT secret
   (**recomendação registrada: reaproveitar o atual**, para não desconectar as
   quatro contas).
9. Fases 3 a 5 do plano: ensaio, virada e encerramento do vínculo. O **APK** é o
   detalhe que decide a janela. Ver `docs/MIGRACAO-SUPABASE-VPS.md` seções 5 a 7.

## Próximas semanas — qualidade que aparece

10. **Totais corretos com volume**: somas da Visão Geral, uso de tags,
    exportação de clientes e Garantias passam a vir do banco ou paginados. `(M)`
11. **Monitoramento**: Sentry (ou tabela própria) nos dois apps e nas funções,
    monitor de disponibilidade no `/healthz`, alerta se o vigia do SOS parar. `(P–M)`
12. **CI mínimo**: a cada push, `tsc`, `test:sos` e build. Depois ESLint e
    Vitest na fila offline e no mapeamento Omie. `(M)`
13. **Ambiente de teste**: segundo projeto Supabase ou branching. `(M)`
14. **Deploy com volta**: imagem marcada com o commit, manter as últimas 3,
    `curl` nos dois domínios após publicar. `(M)`
15. **Tempo real por Broadcast**: canais específicos e atualização do cache com
    o próprio evento. `(M/G)`
16. **Retenção** de `notificacoes`, `sos_eventos`, `sos_ia_mensagens` e
    `auditoria`. `(P)`
17. **Omie**: inativar em vez de apagar cliente que perdeu a tag. `(P)`

## Contínuo — manutenção e leitura

18. Camada de dados no Checklist: `src/dados/<domínio>.ts` com chaves de cache
    padronizadas, tela a tela, como já é feito em `src/sos/api.ts`. `(G)`
19. Quebrar os arquivos gigantes. `(M/G)`
20. **Um** kit de interface. `(M)`
21. Migrações imutáveis e uma função por arquivo nas funções grandes do SOS. `(M)`
22. Regenerar `src/tipos/supabase.ts` com as tabelas `sos_`. `(P)`
23. Contratar provedor de mapa e rota quando o volume crescer. `(M)`
