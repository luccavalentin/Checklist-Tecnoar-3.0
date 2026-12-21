// Aplica cada migração pendente sobre o banco de produção reconstruído e
// relata TODAS as que falham, em vez de parar na primeira. É o retrato de
// "o que acontece se eu colar isso no SQL Editor hoje".
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm'
import { andaimeSupabase, lerSql, listarSql } from './_banco.mjs'
import { instrucoes, resumo } from './_statements.mjs'

const db = new PGlite({ extensions: { pgcrypto, pg_trgm } })
await andaimeSupabase(db)

const historico = listarSql('supabase/historico-producao')
for (const a of historico) await db.exec(lerSql('supabase/historico-producao', a))
console.log(`banco de produção reconstruído: ${historico.length} arquivos\n`)

const emProducao = new Set(historico.map((a) => a.replace(/^\d+_/, '')))
const pendentes = listarSql('supabase/migrations', (n) => !emProducao.has(n.replace(/^\d+_/, '')))

const falhas = []
for (const a of pendentes) {
  const sql = lerSql('supabase/migrations', a)
  // Instrução por instrução: uma falha não impede ver as demais, e o relatório
  // aponta a linha. `exec` do arquivo inteiro só diria "algo quebrou".
  const partes = instrucoes(sql)
  const erros = []
  for (const p of partes) {
    try {
      await db.exec(p)
    } catch (e) {
      erros.push({ msg: e.message, sql: resumo(p, 200) })
    }
  }
  if (erros.length) {
    falhas.push({ arquivo: a, erros })
    console.log(`✘ ${a} — ${erros.length} de ${partes.length} instruções falharam`)
    for (const e of erros.slice(0, 6)) console.log(`    ${e.msg}\n      ${e.sql}`)
    if (erros.length > 6) console.log(`    … e ${erros.length - 6} outras`)
  } else {
    console.log(`✔ ${a} — ${partes.length} instruções`)
  }
}

console.log(
  `\n${pendentes.length} pendentes · ${falhas.length} com falha: ${falhas.map((f) => f.arquivo).join(', ') || 'nenhuma'}`,
)
