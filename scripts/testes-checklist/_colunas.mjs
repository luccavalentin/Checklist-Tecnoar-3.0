// Colunas (nome, tipo, obrigatória, default) das tabelas pedidas, compacto.
//   node _colunas.mjs ordens_servico os_produtos checklists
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
    `select column_name c, udt_name u, is_nullable n, column_default d
       from information_schema.columns where table_schema = 'public' and table_name = $1 order by ordinal_position`,
    [t],
  )
  if (!r.rows.length) {
    console.log(`\n== ${t}: NÃO EXISTE`)
    continue
  }
  const obrig = r.rows.filter((x) => x.n === 'NO' && !x.d).map((x) => `${x.c}:${x.u}`)
  console.log(`\n== ${t} (${r.rows.length} col)`)
  console.log('   obrigatórias sem default:', obrig.join(', ') || '(nenhuma)')
  console.log('   todas:', r.rows.map((x) => x.c).join(', '))
  const enums = await db.query(
    `select distinct t.typname, string_agg(e.enumlabel, '|' order by e.enumsortorder) as vals
       from information_schema.columns c
       join pg_type t on t.typname = c.udt_name
       join pg_enum e on e.enumtypid = t.oid
      where c.table_schema = 'public' and c.table_name = $1
      group by t.typname`,
    [t],
  )
  for (const e of enums.rows) console.log(`   enum ${e.typname} = ${e.vals}`)
}
