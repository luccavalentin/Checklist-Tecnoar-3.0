// Auditor da memória. NÃO é hook de evento: roda a pedido, por
// `/memoria-auditar` ou `node .claude/hooks/validar-memoria.mjs`.
//
// Verifica referência quebrada, documento velho, marca de confiabilidade
// ausente e qualquer coisa com cara de segredo. Só relata; não corrige nada.

import path from 'node:path'
import fs from 'node:fs'
import { RAIZ, MEMORIA, git } from './_comum.mjs'

const ESPERADOS = [
  'INDEX.md', 'PROJECT_OVERVIEW.md', 'ARCHITECTURE.md', 'TECH_STACK.md',
  'MODULES.md', 'DATABASE.md', 'API_INTEGRATIONS.md', 'BUSINESS_RULES.md',
  'DESIGN_SYSTEM.md', 'DEVELOPMENT_STATUS.md', 'CURRENT_TASK.md', 'ROADMAP.md',
  'DECISIONS.md', 'KNOWN_ISSUES.md', 'CHANGELOG.md', 'SESSION_HANDOFF.md',
  'MEMORY_HEALTH.md',
]

// Padrões de segredo: procuram VALOR, não nome de variável. O último exige um
// valor sem espaço, com dígito e longo — senão "JWT secret: reaproveitar o
// atual" viraria alarme falso.
const SEGREDOS = [
  [/eyJ[A-Za-z0-9_-]{20,}\./, 'possível JWT'],
  [/sb[a-z]?_[A-Za-z0-9_-]{20,}/, 'possível chave Supabase'],
  [/sk-[A-Za-z0-9]{20,}/, 'possível chave de API'],
  [/BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY/, 'chave privada'],
  [
    /(senha|password|secret|token|key)\s*[:=]\s*["']?(?=[^\s"'`|<>\]]*\d)[A-Za-z0-9_\-+/.]{16,}/i,
    'atribuição de segredo',
  ],
]

// Índice de caminhos do repositório, para conferir citação por sufixo. O
// projeto cita muito por nome curto (`ui.tsx`, `comum/ui.tsx`), e checar só a
// raiz daria falso negativo em tudo.
const IGNORAR = new Set(['node_modules', '.git', 'dist', 'output', 'tmp', 'android', 'ios', '.vite'])
const INDICE = []
;(function varrer(dir, nivel = 0) {
  if (nivel > 8) return
  let itens
  try {
    itens = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const item of itens) {
    if (IGNORAR.has(item.name)) continue
    const completo = path.join(dir, item.name)
    if (item.isDirectory()) varrer(completo, nivel + 1)
    else INDICE.push(path.relative(RAIZ, completo).split(path.sep).join('/'))
  }
})(RAIZ)

function existeNoProjeto(alvo) {
  const limpo = alvo.replace(/^\.\//, '')
  if (fs.existsSync(path.join(RAIZ, limpo)) || fs.existsSync(path.join(MEMORIA, limpo))) return true
  return INDICE.some((p) => p === limpo || p.endsWith('/' + limpo))
}

const achados = { erro: [], aviso: [], nota: [] }
const add = (nivel, msg) => achados[nivel].push(msg)

if (!fs.existsSync(MEMORIA)) {
  console.log('ERRO: docs/memoria/ não existe. A memória não está instalada.')
  process.exit(1)
}

const presentes = fs.readdirSync(MEMORIA).filter((n) => n.endsWith('.md'))

for (const nome of ESPERADOS) {
  if (!presentes.includes(nome)) add('erro', `documento ausente: ${nome}`)
}
for (const nome of presentes) {
  if (!ESPERADOS.includes(nome)) add('nota', `documento fora da lista: ${nome}`)
}

// Arquivos citados pela memória existem?
const citado = /`([A-Za-z0-9_./-]+\.(?:md|ts|tsx|sql|mjs|json|css|svg|html))`/g
const link = /\]\(([A-Za-z0-9_./-]+\.md)\)/g

for (const nome of presentes) {
  const texto = fs.readFileSync(path.join(MEMORIA, nome), 'utf8')

  for (const [padrao, rotulo] of SEGREDOS) {
    if (padrao.test(texto)) add('erro', `${nome}: ${rotulo} — remova o valor`)
  }

  const vistos = new Set()
  for (const m of texto.matchAll(citado)) {
    const alvo = m[1]
    if (vistos.has(alvo) || alvo.includes('<') || alvo.startsWith('.env')) continue
    vistos.add(alvo)
    if (!existeNoProjeto(alvo)) {
      add('aviso', `${nome}: cita \`${alvo}\`, que não existe no projeto`)
    }
  }
  for (const m of texto.matchAll(link)) {
    if (!fs.existsSync(path.join(MEMORIA, m[1]))) {
      add('erro', `${nome}: link quebrado para ${m[1]}`)
    }
  }

  if (!/\[(ok|sem-teste|andamento|plano|travado|\?|velho)\]/.test(texto)) {
    const semMarca = ['DEVELOPMENT_STATUS.md', 'DATABASE.md', 'BUSINESS_RULES.md', 'API_INTEGRATIONS.md']
    if (semMarca.includes(nome)) add('aviso', `${nome}: nenhuma marca de confiabilidade`)
  }
  if (nome !== 'INDEX.md' && /\[velho\]|\[\?\]/.test(texto)) {
    const quantos = (texto.match(/\[velho\]|\[\?\]/g) ?? []).length
    add('nota', `${nome}: ${quantos} trecho(s) marcado(s) como não verificado ou desatualizado`)
  }
}

// Código mudou depois do documento? O commit de referência é o último que
// mexeu em algo FORA da camada de memória (docs/memoria/, CLAUDE.md, .claude/)
// — senão um commit da própria memória acusaria de velhos exatamente os
// documentos que ele acabou de levar.
const ultimoCommit =
  Number(
    git('log','-1','--format=%ct','--','.',
      ':(exclude)docs/memoria', ':(exclude)CLAUDE.md', ':(exclude).claude'),
  ) * 1000
if (ultimoCommit) {
  for (const nome of ['CURRENT_TASK.md', 'SESSION_HANDOFF.md', 'DEVELOPMENT_STATUS.md', 'CHANGELOG.md']) {
    const p = path.join(MEMORIA, nome)
    if (fs.existsSync(p) && fs.statSync(p).mtimeMs < ultimoCommit) {
      add('aviso', `${nome} é mais antigo que a última mudança de código commitada`)
    }
  }
}

const sujos = git('status', '--porcelain')
const qtd = sujos ? sujos.split(/\r?\n/).filter(Boolean).length : 0

console.log('AUDITORIA DA MEMORIA')
console.log(`documentos: ${presentes.length}/${ESPERADOS.length} · caminhos sujos no Git: ${qtd}`)
for (const nivel of ['erro', 'aviso', 'nota']) {
  if (!achados[nivel].length) continue
  console.log(`\n${nivel.toUpperCase()} (${achados[nivel].length})`)
  for (const m of achados[nivel]) console.log(`  - ${m}`)
}
if (!achados.erro.length && !achados.aviso.length) console.log('\nNada a corrigir.')
process.exit(achados.erro.length ? 1 : 0)
