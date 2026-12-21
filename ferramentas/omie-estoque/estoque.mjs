#!/usr/bin/env node
/**
 * Ferramenta paralela de estoque Omie — coleta, audita e gera o painel.
 *
 *   node ferramentas/omie-estoque/estoque.mjs                 coleta 12 meses + painel
 *   node ferramentas/omie-estoque/estoque.mjs --de 01/01/2026 --ate 30/10/2026
 *   node ferramentas/omie-estoque/estoque.mjs --completar     busca de novo só o que falhou na última coleta
 *   node ferramentas/omie-estoque/estoque.mjs --reauditar     refaz o painel da última coleta
 *   node ferramentas/omie-estoque/estoque.mjs --demo          painel com dados fictícios
 *
 * Saída em ferramentas/omie-estoque/dados/<data>/ (fora do git).
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { criarCliente, dataOmie, lerData } from './omie.mjs'
import { coletar } from './coletar.mjs'
import { auditar } from './auditar.mjs'
import { gerarPainel } from './painel.mjs'
import { dadosDemo } from './demo.mjs'

const AQUI = dirname(fileURLToPath(import.meta.url))
const PASTA_DADOS = join(AQUI, 'dados')

const args = process.argv.slice(2)
const opcao = (nome) => { const i = args.indexOf(nome); return i >= 0 ? args[i + 1] : undefined }
const tem = (nome) => args.includes(nome)

function lerEnv() {
  const arq = join(AQUI, '.env')
  if (!existsSync(arq)) return
  for (const linha of readFileSync(arq, 'utf8').split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/)
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
}

function salvar(pasta, nome, conteudo) {
  mkdirSync(pasta, { recursive: true })
  const arq = join(pasta, nome)
  writeFileSync(arq, typeof conteudo === 'string' ? conteudo : JSON.stringify(conteudo, null, 1))
  return arq
}

function gerar(pasta, dados) {
  const resultado = auditar(dados)
  const painel = salvar(pasta, 'painel.html', gerarPainel(resultado))
  const n = (s) => resultado.achados.filter((a) => a.severidade === s).length
  console.log(`\nAuditoria: ${n('critico')} crítico(s), ${n('atencao')} de atenção, ${n('info')} informativo(s).`)
  console.log(`Painel: ${painel}`)
}

async function principal() {
  if (tem('--demo')) {
    const pasta = join(PASTA_DADOS, 'demo')
    const dados = dadosDemo()
    salvar(pasta, 'coleta.json', dados)
    return gerar(pasta, dados)
  }

  /** Pasta de uma coleta: a pedida na linha de comando ou a mais recente. */
  const pastaColeta = (flag) => {
    const pastas = existsSync(PASTA_DADOS) ? readdirSync(PASTA_DADOS).filter((p) => /^\d{4}-/.test(p)).sort() : []
    const pedida = opcao(flag)
    const nome = pedida && !pedida.startsWith('--') ? pedida : pastas.at(-1)
    if (!nome) throw new Error('Nenhuma coleta encontrada em ' + PASTA_DADOS)
    return join(PASTA_DADOS, nome)
  }

  if (tem('--reauditar')) {
    const pasta = pastaColeta('--reauditar')
    console.log('Reauditando ' + pasta)
    return gerar(pasta, JSON.parse(readFileSync(join(pasta, 'coleta.json'), 'utf8')))
  }

  lerEnv()
  const cliente = () => criarCliente({
    appKey: process.env.OMIE_APP_KEY,
    appSecret: process.env.OMIE_APP_SECRET,
    aoChamar: ({ aviso }) => aviso && console.log('  ' + aviso),
  })

  // Refaz só as fontes que falharam na coleta, no mesmo período.
  if (tem('--completar')) {
    const pasta = pastaColeta('--completar')
    const anterior = JSON.parse(readFileSync(join(pasta, 'coleta.json'), 'utf8'))
    // Também traz fontes que a ferramenta passou a coletar depois desta coleta.
    console.log(`Completando ${pasta}${anterior.meta.erros?.length ? ': ' + anterior.meta.erros.map((e) => e.fonte).join(', ') : ''}`)
    const dados = await coletar(cliente(), { de: lerData(anterior.meta.de), ate: lerData(anterior.meta.ate), log: console.log, anterior })
    salvar(pasta, 'coleta.json', dados)
    return gerar(pasta, dados)
  }

  const hoje = new Date()
  const ate = opcao('--ate') ? lerData(opcao('--ate')) : new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())
  const de = opcao('--de') ? lerData(opcao('--de')) : new Date(ate.getFullYear() - 1, ate.getMonth(), ate.getDate() + 1)
  if (de > ate) throw new Error('--de depois de --ate')

  const omie = cliente()

  console.log(`Coletando estoque da Omie de ${dataOmie(de)} a ${dataOmie(ate)} (somente leitura)…`)
  const dados = await coletar(omie, { de, ate, log: console.log })
  const carimbo = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')
  const pasta = join(PASTA_DADOS, carimbo)
  console.log(`\n${dados.meta.chamadas} consultas. Dados crus: ${salvar(pasta, 'coleta.json', dados)}`)
  gerar(pasta, dados)
}

principal().catch((e) => {
  console.error('\nErro: ' + e.message)
  process.exit(1)
})
