// Inspeciona o banco reconstruído só do histórico de produção: o que existe
// lá dentro. Serve para decidir se uma migração de `migrations/` ainda está
// pendente de verdade ou já entrou em produção com outro nome de arquivo.
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm'
import { andaimeSupabase, lerSql, listarSql } from './_banco.mjs'

const db = new PGlite({ extensions: { pgcrypto, pg_trgm } })
await andaimeSupabase(db)
for (const a of listarSql('supabase/historico-producao')) {
  await db.exec(lerSql('supabase/historico-producao', a))
}

const padrao = process.argv[2] ?? ''

const tabelas = await db.query(
  `select tablename from pg_tables where schemaname = 'public' and tablename like $1 order by 1`,
  [`%${padrao}%`],
)
console.log('TABELAS:', tabelas.rows.map((r) => r.tablename).join(', ') || '(nenhuma)')

const funcoes = await db.query(
  `select proname from pg_proc where pronamespace = 'public'::regnamespace and proname like $1 order by 1`,
  [`%${padrao}%`],
)
console.log('FUNÇÕES:', funcoes.rows.map((r) => r.proname).join(', ') || '(nenhuma)')

if (process.argv[3]) {
  const cols = await db.query(
    `select column_name, data_type, is_nullable, column_default
       from information_schema.columns where table_schema = 'public' and table_name = $1 order by ordinal_position`,
    [process.argv[3]],
  )
  console.log(`\nCOLUNAS de ${process.argv[3]}:`)
  for (const c of cols.rows) console.log(`  ${c.column_name} ${c.data_type}${c.is_nullable === 'NO' ? ' not null' : ''}`)
}
