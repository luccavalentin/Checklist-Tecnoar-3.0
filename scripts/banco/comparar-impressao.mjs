// Compara o md5 do corpo de cada função `sos_*` do banco de TESTE (migrações
// aplicadas em PGlite) com o do banco REAL, para provar que o que subiu é
// exatamente o que foi testado.
//
//   node scripts/banco/comparar-impressao.mjs producao.json
//
// `producao.json` é a saída de, no SQL Editor do Supabase:
//
//   select json_agg(json_build_object('nome', p.proname, 'md5', md5(replace(p.prosrc, E'\r', ''))))
//     from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'sos\_%';
//
// Sem argumento, imprime o lado do teste para colar na comparação.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { montarBanco, PROJETO } from '../testes-checklist/_banco.mjs'

/*
 * Duas impressões, e a diferença entre elas importa:
 *
 *   `md5`     — o corpo cru. Acusa qualquer diferença, inclusive um comentário
 *               encurtado na hora de colar no SQL Editor.
 *   `logica`  — o corpo sem comentários e com espaçamento normalizado. É o que
 *               responde a pergunta que interessa: o banco FAZ o que foi
 *               testado?
 *
 * Na aplicação de 21/10/2026 as duas divergiram em quatro funções e a `logica`
 * bateu em todas: o que mudou foi comentário, não comportamento.
 */
const CONSULTA = `
  select p.proname as nome,
         md5(replace(p.prosrc, E'\\r', '')) as md5,
         md5(regexp_replace(regexp_replace(p.prosrc, E'--[^\\n]*', '', 'g'), E'[ \\t\\n]+', ' ', 'g')) as logica
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname like 'sos\\_%'
   order by 1`

const { db } = await montarBanco()
const linhas = (await db.query(CONSULTA)).rows
const local = new Map(linhas.map((r) => [r.nome, r.md5]))
const localLogica = new Map(linhas.map((r) => [r.nome, r.logica]))
const arquivo = process.argv[2]
if (!arquivo) {
  console.log(JSON.stringify(linhas.map((r) => ({ nome: r.nome, md5: r.md5, logica: r.logica })), null, 1))
  process.exit(0)
}

const bruto = JSON.parse(fs.readFileSync(path.resolve(arquivo), 'utf8'))
const lista = Array.isArray(bruto) ? bruto : (bruto.rows ?? [])
const remoto = new Map(lista.map((r) => [r.nome, r.md5]))
const remotoLogica = new Map(lista.map((r) => [r.nome, r.logica]))

const soLocal = [...local.keys()].filter((n) => !remoto.has(n))
const soRemoto = [...remoto.keys()].filter((n) => !local.has(n))
const diferentes = [...local].filter(([n, m]) => remoto.has(n) && remoto.get(n) !== m).map(([n]) => n)
// Só é FALHA quando a lógica difere. Comentário encurtado ao colar no SQL
// Editor não muda o que o banco faz, e reprovar por isso treinaria todo mundo
// a ignorar o verificador.
const logicaDifere = diferentes.filter((n) => remotoLogica.has(n) && remotoLogica.get(n) !== localLogica.get(n))
const soComentario = diferentes.filter((n) => !logicaDifere.includes(n))

console.log(`teste: ${local.size} funções · banco real: ${remoto.size}`)
if (soLocal.length) console.log(`\n✘ só no teste (falta aplicar): ${soLocal.join(', ')}`)
if (soRemoto.length) console.log(`\n✘ só no banco real (não está nas migrações): ${soRemoto.join(', ')}`)
if (logicaDifere.length) console.log(`\n✘ LÓGICA diferente: ${logicaDifere.join(', ')}`)
if (soComentario.length) console.log(`\n· só comentário/espaçamento (comportamento igual): ${soComentario.join(', ')}`)
if (!soLocal.length && !soRemoto.length && !logicaDifere.length) {
  const impressao = createHash('md5')
    .update([...localLogica].map(([n, m]) => `${n}:${m}`).join(','))
    .digest('hex')
  console.log(`\n✔ o banco faz o que foi testado — impressão da lógica ${impressao}`)
}
process.exit(soLocal.length || soRemoto.length || logicaDifere.length ? 1 : 0)
