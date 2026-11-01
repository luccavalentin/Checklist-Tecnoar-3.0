// SessionStart — resumo curto do contexto. Não carrega a memória inteira:
// entrega os ponteiros e o estado real do Git, para o Claude abrir só o que a
// tarefa pedir.

import path from 'node:path'
import fs from 'node:fs'
import { MEMORIA, ler, estadoGit, lerEstado, gravarEstado, responder, agora } from './_comum.mjs'

const LIMITE = 1600 // caracteres: o hook é para orientar, não para despejar contexto

// Recorta uma seção do markdown pelo título, até o próximo título do mesmo nível.
function secao(texto, titulo, maxLinhas = 14) {
  if (!texto) return ''
  const linhas = texto.split(/\r?\n/)
  const i = linhas.findIndex((l) => l.trim().toLowerCase().startsWith(titulo.toLowerCase()))
  if (i === -1) return ''
  const nivel = (linhas[i].match(/^#+/) ?? ['###'])[0].length
  const fora = []
  for (let j = i + 1; j < linhas.length && fora.length < maxLinhas; j++) {
    const m = linhas[j].match(/^#+/)
    if (m && m[0].length <= nivel) break
    fora.push(linhas[j])
  }
  return fora.join('\n').trim()
}

try {
  const faltando = !fs.existsSync(path.join(MEMORIA, 'INDEX.md'))
  const g = estadoGit()
  const estado = lerEstado()

  const partes = [`## Memória do projeto — Tecnoar 3.0 (${agora()})`]

  if (faltando) {
    partes.push(
      'A pasta `docs/memoria/` não foi encontrada. Leia `CLAUDE.md` e avise o usuário antes de seguir.',
    )
  } else {
    partes.push(
      'Roteador: `docs/memoria/INDEX.md`. Abra **só** o documento que a tarefa pedir.',
      `Git: ramo \`${g.ramo}\` · último commit \`${g.ultimoCommit}\` · **${g.sujos} caminhos sujos** (${g.novos} novos).`,
    )

    const tarefa = secao(ler(path.join(MEMORIA, 'CURRENT_TASK.md')), '### Próximo passo concreto', 10)
    if (tarefa) partes.push('### Próximo passo registrado\n' + tarefa)

    const handoff = secao(ler(path.join(MEMORIA, 'SESSION_HANDOFF.md')), '### Onde paramos', 8)
    if (handoff) partes.push('### Onde a última sessão parou\n' + handoff)

    if (estado.pendente) {
      partes.push(
        `### Atenção\nA sessão de ${estado.pendente} terminou com mudanças no código e sem atualizar a memória. Se as mudanças continuarem valendo, rode \`/memoria-atualizar\`.`,
      )
    }

    partes.push(
      'A solicitação atual do usuário manda: **não** retome tarefa antiga só por estar registrada.',
    )
  }

  let texto = partes.join('\n\n')
  if (texto.length > LIMITE) texto = texto.slice(0, LIMITE) + '\n…(recortado)'

  gravarEstado({ inicioSessao: agora(), marcaTempo: Date.now(), sujosNoInicio: g.sujos })
  responder('SessionStart', texto)
} catch {
  // Silêncio: hook não atrapalha o trabalho.
}
