// Depuração: aplica o histórico e, no arquivo que falhar, repete instrução por
// instrução para apontar exatamente qual quebrou.
import fs from 'node:fs'
import path from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm'
import { instrucoes, resumo } from './_statements.mjs'
import { andaimeSupabase, lerSql, listarSql, PROJETO } from './_banco.mjs'

const db = new PGlite({ extensions: { pgcrypto, pg_trgm } })
await andaimeSupabase(db)

const historico = listarSql('supabase/historico-producao')
let n = 0

for (const a of historico) {
  const sql = lerSql('supabase/historico-producao', a)
  try {
    await db.exec(sql)
    n++
  } catch (e) {
    console.log(`\n✘ ${a} — ${e.message}`)
    console.log(`  (${n} arquivos aplicados antes)\n`)
    // Repete em pedaços: o estado já ficou sujo, mas o objetivo é achar a linha.
    const partes = instrucoes(sql)
    console.log(`  ${partes.length} instruções; repetindo uma a uma:`)
    for (const [i, p] of partes.entries()) {
      try {
        await db.exec(p)
      } catch (e2) {
        console.log(`  ✘ instrução ${i + 1}/${partes.length}: ${e2.message}`)
        console.log(`     ${resumo(p, 200)}`)
      }
    }
    process.exit(1)
  }
}

console.log(`✔ histórico inteiro: ${n} arquivos`)
const r = await db.query(`select
  (select count(*)::int from pg_tables where schemaname = 'public') as tabelas,
  (select count(*)::int from pg_proc where pronamespace = 'public'::regnamespace) as funcoes`)
console.log(r.rows[0])
void path
void fs
