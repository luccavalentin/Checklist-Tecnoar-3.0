// Utilidades compartilhadas pelos hooks de memória.
// Sem dependências. Nada aqui lança: em erro devolve valor neutro, porque um
// hook que quebra não pode atrapalhar o trabalho do usuário.

import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import fs from 'node:fs'

// A raiz é deduzida da posição deste arquivo (<raiz>/.claude/hooks/), não do
// diretório de trabalho — assim o hook funciona de onde for chamado.
export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
export const MEMORIA = path.join(RAIZ, 'docs', 'memoria')
export const ESTADO = path.join(RAIZ, '.claude', '.memoria-estado.json')

export function ler(arquivo) {
  try {
    return fs.readFileSync(arquivo, 'utf8')
  } catch {
    return null
  }
}

export function escrever(arquivo, texto) {
  try {
    fs.mkdirSync(path.dirname(arquivo), { recursive: true })
    fs.writeFileSync(arquivo, texto, 'utf8')
    return true
  } catch {
    return false
  }
}

// Só comandos fixos definidos neste arquivo. Nunca montar argumento a partir de
// texto recebido pelo stdin do hook.
export function gitBruto(...args) {
  try {
    return execFileSync('git', args, {
      cwd: RAIZ,
      encoding: 'utf8',
      timeout: 8000,
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    })
  } catch {
    return ''
  }
}

export function git(...args) {
  return gitBruto(...args).trim()
}

export function estadoGit() {
  // Sem `trim()`: a primeira linha do porcelain começa com espaço (coluna do
  // índice) e aparar isso desalinharia o corte de 3 caracteres do caminho —
  // foi assim que `.gitignore` virou `gitignore` no primeiro teste.
  const sujo = gitBruto('status', '--porcelain')
  const linhas = sujo ? sujo.split(/\r?\n/).filter(Boolean) : []
  return {
    ramo: git('rev-parse', '--abbrev-ref', 'HEAD') || '?',
    ultimoCommit: git('log', '-1', '--format=%h %s') || '?',
    sujos: linhas.length,
    modificados: linhas.filter((l) => l.startsWith(' M') || l.startsWith('M')).map((l) => l.slice(3)),
    novos: linhas.filter((l) => l.startsWith('??')).length,
  }
}

export function lerEstado() {
  try {
    return JSON.parse(ler(ESTADO) ?? '{}')
  } catch {
    return {}
  }
}

export function gravarEstado(parcial) {
  const atual = lerEstado()
  escrever(ESTADO, JSON.stringify({ ...atual, ...parcial }, null, 2))
}

// Lê o JSON que o assistente entrega no stdin do hook. Devolve {} se não vier
// nada ou vier algo inválido — o hook segue funcionando sem ele.
export async function entrada() {
  try {
    if (process.stdin.isTTY) return {}
    const partes = []
    for await (const parte of process.stdin) partes.push(parte)
    const bruto = Buffer.concat(partes).toString('utf8').trim()
    return bruto ? JSON.parse(bruto) : {}
  } catch {
    return {}
  }
}

export function agora() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`
}

// Troca o bloco entre os marcadores de checkpoint do SESSION_HANDOFF.md.
// Se os marcadores não existirem, não escreve nada: melhor não gravar do que
// corromper um documento que o usuário mantém à mão.
export function gravarCheckpoint(corpo) {
  const arquivo = path.join(MEMORIA, 'SESSION_HANDOFF.md')
  const texto = ler(arquivo)
  if (!texto) return false
  const inicio = '<!-- CHECKPOINT:INICIO -->'
  const fim = '<!-- CHECKPOINT:FIM -->'
  const i = texto.indexOf(inicio)
  const f = texto.indexOf(fim)
  if (i === -1 || f === -1 || f < i) return false
  const novo = texto.slice(0, i + inicio.length) + '\n' + corpo.trim() + '\n' + texto.slice(f)
  return escrever(arquivo, novo)
}

// Saída para o Claude. `contexto` entra no início da sessão como contexto extra.
export function responder(evento, contexto) {
  const carga = { hookSpecificOutput: { hookEventName: evento } }
  if (contexto) carga.hookSpecificOutput.additionalContext = contexto
  process.stdout.write(JSON.stringify(carga))
}
