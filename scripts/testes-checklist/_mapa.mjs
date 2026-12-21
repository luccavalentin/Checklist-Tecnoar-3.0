// Mapa do que existe no banco reconstruído: funções com assinatura e tabelas
// com contagem de colunas. É o índice para escrever os backtests sem chutar
// nome nem parâmetro.
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm'
import { andaimeSupabase, lerSql, listarSql } from './_banco.mjs'

const db = new PGlite({ extensions: { pgcrypto, pg_trgm } })
await andaimeSupabase(db)
for (const a of listarSql('supabase/historico-producao')) await db.exec(lerSql('supabase/historico-producao', a))
if (!process.argv.includes('--so-producao')) {
  const emProducao = new Set(listarSql('supabase/historico-producao').map((a) => a.replace(/^\d+_/, '')))
  for (const a of listarSql('supabase/migrations', (n) => !emProducao.has(n.replace(/^\d+_/, '')))) {
    await db.exec(lerSql('supabase/migrations', a))
  }
}

const filtro = process.argv.find((a) => !a.startsWith('--') && !a.endsWith('.mjs') && !a.includes('node')) ?? ''

const f = await db.query(
  `select p.proname,
          pg_get_function_identity_arguments(p.oid) as args,
          pg_get_function_result(p.oid) as retorno,
          p.prosecdef as definer
     from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname like $1
      and p.proname not like 'sos\\_%'
    order by p.proname`,
  [`%${filtro}%`],
)
console.log(`${f.rows.length} funções (sem sos_):\n`)
for (const r of f.rows) {
  console.log(`${r.proname}(${r.args})`)
  console.log(`   → ${r.retorno}${r.definer ? ' [definer]' : ''}`)
}

if (process.argv.includes('--tabelas')) {
  const t = await db.query(`
    select c.relname, count(a.attname)::int as colunas, c.relrowsecurity as rls
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      left join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
     where n.nspname = 'public' and c.relkind = 'r'
     group by 1, 3 order by 1`)
  console.log(`\n${t.rows.length} tabelas:`)
  for (const r of t.rows) console.log(`  ${r.relname} (${r.colunas} col)${r.rls ? '' : '  ⚠ SEM RLS'}`)
}
