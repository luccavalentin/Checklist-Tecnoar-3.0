// Cruza as permissões que o CÓDIGO exige com as que o BANCO conhece.
//
// Por que isto pega bugs que o uso manual não pega: `perfil_permissoes.recurso`
// tem chave estrangeira para `recursos.chave`. Se a tela chama
// `pode('financeiro', 'visualizar')` e o recurso `financeiro` não está em
// `recursos`, a permissão não pode nem ser concedida — e a tela fica
// silenciosamente restrita a administradores. Ninguém vê um erro: vê uma tela
// que "não aparece para o usuário".
//
// O mesmo vale para a AÇÃO: `recursos.acoes` lista as ações válidas de cada
// recurso. Exigir uma ação que não está na lista é a mesma armadilha.
//
// Usado como etapa da suíte (`conferirPermissoes`) e como script solto:
//   node _permissoes.mjs
import fs from 'node:fs'
import path from 'node:path'
import { PROJETO } from './_banco.mjs'

/** Todo arquivo .ts/.tsx de uma pasta, recursivamente. */
function fontes(dir) {
  const raiz = path.join(PROJETO, dir)
  if (!fs.existsSync(raiz)) return []
  const saida = []
  for (const e of fs.readdirSync(raiz, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) saida.push(...fontes(p))
    else if (/\.(ts|tsx)$/.test(e.name)) saida.push(p)
  }
  return saida
}

/** `pode('recurso', 'acao')` e variantes, com o arquivo onde apareceu. */
export function exigenciasDoCodigo() {
  const achados = new Map() // `${recurso}:${acao}` → Set(arquivos)
  for (const rel of [...fontes('src'), ...fontes('app/src')]) {
    const texto = fs.readFileSync(path.join(PROJETO, rel), 'utf8')
    const re = /\b(?:pode|podeAlgum|temPermissao|exigir)\(\s*'([a-z_]+)'\s*,\s*'([a-z_]+)'/g
    let m
    while ((m = re.exec(texto))) {
      const chave = `${m[1]}:${m[2]}`
      if (!achados.has(chave)) achados.set(chave, new Set())
      achados.get(chave).add(rel.replaceAll('\\', '/'))
    }
  }
  return achados
}

/** O PGlite devolve `text[]`/enum[] como o literal do Postgres: `{a,b,c}`. */
function lista(v) {
  if (Array.isArray(v)) return v
  if (typeof v !== 'string') return []
  return v
    .replace(/^\{|\}$/g, '')
    .split(',')
    .map((x) => x.trim().replace(/^"|"$/g, ''))
    .filter(Boolean)
}

export async function conferirPermissoes(db) {
  const recursos = new Map(
    (await db.query(`select chave, acoes from public.recursos`)).rows.map((r) => [r.chave, new Set(lista(r.acoes))]),
  )
  const usadas = exigenciasDoCodigo()

  const semRecurso = []
  const semAcao = []
  for (const [chave, arquivos] of usadas) {
    const [recurso, acao] = chave.split(':')
    if (!recursos.has(recurso)) semRecurso.push({ recurso, acao, arquivos: [...arquivos] })
    else if (!recursos.get(recurso).has(acao)) semAcao.push({ recurso, acao, arquivos: [...arquivos] })
  }

  const orfaos = [...recursos.keys()].filter((r) => ![...usadas.keys()].some((k) => k.startsWith(`${r}:`)))
  return { recursos: recursos.size, pares: usadas.size, semRecurso, semAcao, orfaos }
}

// ── como script solto
if (import.meta.url === `file:///${process.argv[1].replaceAll('\\', '/')}`) {
  const { montarBanco } = await import('./_banco.mjs')
  const { db } = await montarBanco()
  const r = await conferirPermissoes(db)
  console.log(`banco: ${r.recursos} recursos · código: ${r.pares} pares recurso/ação\n`)
  if (r.semRecurso.length) {
    console.log(`✘ ${r.semRecurso.length} exigência(s) de RECURSO inexistente:`)
    for (const x of r.semRecurso) console.log(`   pode('${x.recurso}', '${x.acao}')  —  ${x.arquivos.join(', ')}`)
  } else console.log('✔ todo recurso exigido pelo código existe em `recursos`')
  if (r.semAcao.length) {
    console.log(`\n✘ ${r.semAcao.length} exigência(s) de AÇÃO não declarada:`)
    for (const x of r.semAcao) console.log(`   pode('${x.recurso}', '${x.acao}')  —  ${x.arquivos.join(', ')}`)
  } else console.log('✔ toda ação exigida está declarada em `recursos.acoes`')
  if (r.orfaos.length) console.log(`\n· recursos que nenhuma tela exige: ${r.orfaos.join(', ')}`)
  process.exit(r.semRecurso.length || r.semAcao.length ? 1 : 0)
}
