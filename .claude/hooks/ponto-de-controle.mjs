// Stop — verificação, não automação.
//
// Decisão deliberada: este hook NÃO devolve nada ao modelo e NUNCA bloqueia.
// Um hook de comando não entende as decisões da conversa, e um Stop que
// responde ao modelo vira laço. Ele só compara o estado do Git com o do início
// da sessão e, se o código andou sem a memória andar, grava um aviso que o
// próximo SessionStart mostra.

import path from 'node:path'
import fs from 'node:fs'
import { MEMORIA, estadoGit, lerEstado, gravarEstado, agora, entrada } from './_comum.mjs'

try {
  const dados = await entrada()
  // Se o Stop foi disparado por continuação do próprio hook, não faz nada.
  if (dados.stop_hook_active) process.exit(0)

  const g = estadoGit()
  const estado = lerEstado()
  const base = typeof estado.sujosNoInicio === 'number' ? estado.sujosNoInicio : g.sujos

  // "O código andou" = número de caminhos sujos mudou desde o início da sessão.
  const codigoAndou = g.sujos !== base

  // "A memória andou" = algum documento de docs/memoria/ foi tocado depois do
  // início da sessão (comparação por data de modificação, barata).
  let memoriaAndou = false
  try {
    const inicio = estado.marcaTempo ?? 0
    for (const nome of fs.readdirSync(MEMORIA)) {
      if (!nome.endsWith('.md')) continue
      if (fs.statSync(path.join(MEMORIA, nome)).mtimeMs > inicio) {
        memoriaAndou = true
        break
      }
    }
  } catch {
    memoriaAndou = true // na dúvida, não incomoda
  }

  if (codigoAndou && !memoriaAndou) {
    gravarEstado({ pendente: agora(), sujosNoInicio: g.sujos })
    // stdout aqui só aparece no modo de transcrição; não volta para o modelo.
    process.stdout.write('Memória do projeto possivelmente desatualizada: /memoria-atualizar\n')
  } else if (memoriaAndou) {
    gravarEstado({ pendente: null, sujosNoInicio: g.sujos })
  }
} catch {
  // Silêncio.
}
process.exit(0)
