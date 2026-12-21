// Mostra as políticas de RLS de uma tabela, como o Postgres as guarda.
//   node _politicas.mjs clientes veiculos
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm'
import { andaimeSupabase, lerSql, listarSql } from './_banco.mjs'

const db = new PGlite({ extensions: { pgcrypto, pg_trgm } })
await andaimeSupabase(db)
for (const a of listarSql('supabase/historico-producao')) await db.exec(lerSql('supabase/historico-producao', a))
const emProducao = new Set(listarSql('supabase/historico-producao').map((a) => a.replace(/^\d+_/, '')))
for (const a of listarSql('supabase/migrations', (n) => !emProducao.has(n.replace(/^\d+_/, '')))) {
  await db.exec(lerSql('supabase/migrations', a))
}

for (const t of process.argv.slice(2)) {
  const r = await db.query(
    `select polname, polcmd, pg_get_expr(polqual, polrelid) as usando,
            pg_get_expr(polwithcheck, polrelid) as checando,
            (select string_agg(rolname, ',') from pg_roles where oid = any(polroles)) as papeis
       from pg_policy where polrelid = ('public.' || $1)::regclass order by polname`,
    [t],
  )
  console.log(`\n== ${t}: ${r.rows.length} política(s)`)
  for (const p of r.rows) {
    console.log(`  ${p.polname} [${p.polcmd}] papéis=${p.papeis ?? 'todos'}`)
    if (p.usando) console.log(`     using:  ${p.usando}`)
    if (p.checando) console.log(`     check:  ${p.checando}`)
  }
  const forced = await db.query(`select relforcerowsecurity f from pg_class where oid = ('public.' || $1)::regclass`, [t])
  console.log(`  force_rls=${forced.rows[0].f}`)
}
