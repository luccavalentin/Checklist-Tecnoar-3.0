// Sonda: o histórico de produção reconstrói o banco do zero?
import { montarBanco } from './_banco.mjs'

const { db, aplicados } = await montarBanco({
  aoAplicar: (origem, a) => {
    if (origem === 'pendente') console.log('  + pendente:', a)
  },
})

console.log(`✔ ${aplicados.historico.length} do histórico, ${aplicados.pendentes.length} pendentes`)

const r = await db.query(`select
  (select count(*)::int from pg_tables where schemaname = 'public') as tabelas,
  (select count(*)::int from pg_proc where pronamespace = 'public'::regnamespace) as funcoes,
  (select count(*)::int from pg_proc where pronamespace = 'public'::regnamespace and proname like 'sos\\_%') as funcoes_sos,
  (select count(*)::int from cron.job) as rotinas`)
console.log(r.rows[0])

const semRls = await db.query(`
  select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity order by 1`)
console.log('tabelas sem RLS:', semRls.rows.length ? semRls.rows.map((x) => x.relname).join(', ') : 'nenhuma')
