// Divide um script SQL em instruções de nível superior, respeitando as citações
// por dólar (`$$ ... $$`, `$f$ ... $f$`), strings e comentários. É o que permite
// aplicar um arquivo instrução por instrução para achar a que falha — o erro de
// um `exec` de 2000 linhas não diz onde.
export function instrucoes(sql) {
  const fora = []
  let atual = ''
  let i = 0
  let marca = null // rótulo de dólar aberto, ex.: '$$' ou '$f$'

  while (i < sql.length) {
    const c = sql[i]

    if (marca) {
      if (sql.startsWith(marca, i)) {
        atual += marca
        i += marca.length
        marca = null
        continue
      }
      atual += c
      i++
      continue
    }

    // comentário de linha
    if (c === '-' && sql[i + 1] === '-') {
      const fim = sql.indexOf('\n', i)
      const corte = fim < 0 ? sql.length : fim
      atual += sql.slice(i, corte)
      i = corte
      continue
    }

    // comentário de bloco
    if (c === '/' && sql[i + 1] === '*') {
      const fim = sql.indexOf('*/', i + 2)
      const corte = fim < 0 ? sql.length : fim + 2
      atual += sql.slice(i, corte)
      i = corte
      continue
    }

    // string simples
    if (c === "'") {
      let j = i + 1
      while (j < sql.length) {
        if (sql[j] === "'" && sql[j + 1] === "'") j += 2
        else if (sql[j] === "'") break
        else j++
      }
      atual += sql.slice(i, j + 1)
      i = j + 1
      continue
    }

    // abertura de citação por dólar
    if (c === '$') {
      const m = /^\$[A-Za-z_]*\$/.exec(sql.slice(i))
      if (m) {
        marca = m[0]
        atual += m[0]
        i += m[0].length
        continue
      }
    }

    if (c === ';') {
      atual += ';'
      if (atual.trim()) fora.push(atual.trim())
      atual = ''
      i++
      continue
    }

    atual += c
    i++
  }

  if (atual.trim()) fora.push(atual.trim())
  // Um bloco que ficou só de comentário não é instrução.
  return fora.filter((s) => s.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '').trim().replace(/;$/, '').trim())
}

/** Primeira linha útil da instrução, para relatar onde foi. */
export function resumo(instrucao, max = 110) {
  const t = instrucao
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('--'))
    .join(' ')
    .replace(/\s+/g, ' ')
  return t.length > max ? `${t.slice(0, max)}…` : t
}
