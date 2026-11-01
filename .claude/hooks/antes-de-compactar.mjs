// PreCompact — checkpoint técnico antes da compactação.
//
// Grava só fato verificável: data, ramo, commit, contagem e lista de arquivos
// modificados. NÃO copia a transcrição: ela pode conter segredo, e um hook não
// tem como julgar o que é sensível. A preservação semântica (o que foi decidido
// e por quê) é do Claude, por /memoria-salvar.

import { estadoGit, gravarCheckpoint, gravarEstado, agora, entrada } from './_comum.mjs'

try {
  const dados = await entrada()
  const motivo = dados.trigger === 'manual' ? 'compactação manual' : 'compactação automática'
  const g = estadoGit()

  const lista = g.modificados.slice(0, 25)
  const sobra = g.modificados.length - lista.length

  const blocos = [
    '## Checkpoint automático',
    `Gravado em **${agora()}** antes de ${motivo}. Só estado do Git; sem transcrição.`,
    [
      `- Ramo: \`${g.ramo}\``,
      `- Último commit: \`${g.ultimoCommit}\``,
      `- Caminhos sujos: **${g.sujos}** (${g.novos} novos, ${g.modificados.length} modificados)`,
    ].join('\n'),
    lista.length
      ? '### Arquivos modificados (rastreados)\n' +
        lista.map((f) => `- \`${f}\``).join('\n') +
        (sobra > 0 ? `\n- _e mais ${sobra}._` : '')
      : '_Nenhum arquivo rastreado modificado._',
    '> Este bloco é reescrito por hook. O que foi decidido e por quê fica em\n' +
      '> `DECISIONS.md` e `CURRENT_TASK.md`, escritos pelo Claude — o hook não\n' +
      '> consegue deduzir isso sozinho.',
  ]

  const corpo = blocos.join('\n\n')

  gravarCheckpoint(corpo)
  gravarEstado({ ultimoCheckpoint: agora() })
} catch {
  // Silêncio: compactação não pode falhar por causa do hook.
}
process.exit(0)
