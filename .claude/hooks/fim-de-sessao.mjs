// SessionEnd — metadados mínimos, nada sensível.
//
// Limite real: encerramento abrupto (queda de energia, processo morto) não
// dispara hook nenhum. Por isso o checkpoint confiável é o do PreCompact e o
// de /memoria-salvar, não este.

import path from 'node:path'
import fs from 'node:fs'
import { RAIZ, MEMORIA, estadoGit, lerEstado, gravarEstado, agora, entrada } from './_comum.mjs'

const REGISTRO = path.join(RAIZ, '.claude', 'memoria-sessoes.log')

try {
  const dados = await entrada()
  const motivo = typeof dados.reason === 'string' ? dados.reason.slice(0, 40) : 'desconhecido'
  const g = estadoGit()
  const estado = lerEstado()

  // Memória tocada nesta sessão?
  let memoriaAndou = false
  try {
    const inicio = estado.marcaTempo ?? 0
    for (const nome of fs.readdirSync(MEMORIA)) {
      if (nome.endsWith('.md') && fs.statSync(path.join(MEMORIA, nome)).mtimeMs > inicio) {
        memoriaAndou = true
        break
      }
    }
  } catch {
    memoriaAndou = false
  }

  const linha = `${agora()} | fim=${motivo} | ramo=${g.ramo} | sujos=${g.sujos} | memoria=${memoriaAndou ? 'atualizada' : 'nao-atualizada'}\n`
  try {
    fs.appendFileSync(REGISTRO, linha, 'utf8')
  } catch {
    /* registro é conveniência, não requisito */
  }

  if (!memoriaAndou && g.sujos > 0) {
    gravarEstado({ pendente: agora() })
  }
} catch {
  // Silêncio.
}
process.exit(0)
