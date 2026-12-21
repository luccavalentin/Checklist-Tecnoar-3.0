// Procura, em todo o banco, a classe de bug encontrada em
// `garantir_cliente_e_veiculo`:
//
//   uma função PL/pgSQL com `returns table (x …)` cujo nome de coluna de
//   retorno também é nome de coluna de alguma tabela, e que referencia esse
//   nome SEM qualificar dentro de um comando SQL.
//
// Em PL/pgSQL, as colunas de `returns table` são variáveis no corpo. Quando o
// mesmo nome existe como coluna, o Postgres recusa a referência não
// qualificada com `column reference "x" is ambiguous` (42702) — e só no ramo
// que executa aquele comando, o que torna o defeito fácil de passar em teste
// manual.
//
// É uma varredura heurística: reporta candidatos para leitura humana, não
// reprova a build. Quem decide é quem lê o corpo da função.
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

const colunas = new Set(
  (
    await db.query(
      `select distinct column_name from information_schema.columns where table_schema = 'public'`,
    )
  ).rows.map((r) => r.column_name),
)

const fns = await db.query(`
  select p.proname,
         pg_get_function_identity_arguments(p.oid) as args,
         pg_get_function_result(p.oid) as retorno,
         p.prosrc
    from pg_proc p
    join pg_language l on l.oid = p.prolang
   where p.pronamespace = 'public'::regnamespace
     and l.lanname = 'plpgsql'
     and pg_get_function_result(p.oid) like 'TABLE(%'
   order by p.proname`)

const suspeitas = []

for (const f of fns.rows) {
  // Nomes das colunas de retorno.
  const saidas = [...f.retorno.matchAll(/(?:\(|,\s*)([a-z_][a-z0-9_]*)\s+/g)].map((m) => m[1])
  const conflitantes = saidas.filter((s) => colunas.has(s))
  if (!conflitantes.length) continue

  // Corpo sem comentários, para não acusar menção em comentário.
  const corpo = f.prosrc.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '')

  for (const nome of conflitantes) {
    // Ocorrências NÃO qualificadas: sem `algo.` antes, sem ser `:=` de
    // atribuição à própria variável, e sem ser lista de colunas de insert
    // (que o Postgres não substitui).
    const re = new RegExp(`(^|[^.\\w])${nome}\\b(?!\\s*(:=|=\\s*excluded))`, 'g')
    const linhas = corpo
      .split('\n')
      .map((l, i) => ({ n: i + 1, l }))
      .filter(({ l }) => {
        if (!re.test(l)) return false
        re.lastIndex = 0
        // lista de colunas de INSERT: `insert into t (a, b, nome)`
        if (/insert\s+into\s+\w+\s*\([^)]*$/i.test(l) || /^\s*\(?[\w\s,]+\)?\s*$/.test(l)) return false
        return true
      })
    if (linhas.length) suspeitas.push({ fn: f.proname, args: f.args, nome, linhas })
  }
}

console.log(`${fns.rows.length} funções PL/pgSQL com \`returns table\` examinadas\n`)
if (!suspeitas.length) {
  console.log('✔ nenhuma referência não qualificada a nome de coluna de retorno')
} else {
  console.log(`${suspeitas.length} candidato(s) para leitura humana:\n`)
  for (const s of suspeitas) {
    console.log(`· ${s.fn}(${s.args})`)
    console.log(`  coluna de retorno "${s.nome}" referenciada em:`)
    for (const { n, l } of s.linhas.slice(0, 4)) console.log(`    linha ${n}: ${l.trim().slice(0, 130)}`)
    if (s.linhas.length > 4) console.log(`    … e ${s.linhas.length - 4} outras`)
    console.log('')
  }
}
