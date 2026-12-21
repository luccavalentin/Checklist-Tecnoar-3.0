// Monta um arquivo de colar no SQL Editor do Supabase a partir das migrações.
//
// Antes isto era feito à mão, e um arquivo montado à mão envelhece: a migração
// nova entra em supabase/migrations/ e ninguém lembra de refazer o bundle.
//
//   node scripts/banco/gerar-arquivo-unico.mjs <saida.sql> <de> [ate]
//
//   node scripts/banco/gerar-arquivo-unico.mjs sos-cobertura-80km.sql 20261002
//   node scripts/banco/gerar-arquivo-unico.mjs sos-despacho-em-ondas.sql 20260928 20261001
//
// A FAIXA É EXPLÍCITA de propósito. A tentação é deduzir o que falta comparando
// supabase/migrations/ com supabase/historico-producao/, mas os dois diretórios
// não têm nomes correspondentes (produção usa carimbo de data completo e nem
// toda migração antiga passou por migrations/). Deduzir erraria para mais, e um
// arquivo que diz "é só isto que falta" precisa estar certo.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const PROJETO = fileURLToPath(new URL('../..', import.meta.url))
const DIR_MIG = path.join(PROJETO, 'supabase/migrations')
const DIR_SAIDA = path.join(PROJETO, 'supabase/aplicar-no-banco')

const [nome, de, ate] = process.argv.slice(2)
if (!nome || !de) {
  console.error('uso: node scripts/banco/gerar-arquivo-unico.mjs <saida.sql> <de> [ate]')
  process.exit(1)
}

const escolhidas = fs
  .readdirSync(DIR_MIG)
  .filter((a) => a.endsWith('.sql') && a >= de && (!ate || a <= `${ate}_￿`))
  .sort()

if (!escolhidas.length) {
  console.error(`nenhuma migração de ${de}${ate ? ` até ${ate}` : ''} em supabase/migrations/`)
  process.exit(1)
}

const cabecalho = `-- ============================================================================
-- SOS Tecnoar — ${escolhidas.length === 1 ? 'migração' : `${escolhidas.length} migrações`} para colar no Supabase
-- ============================================================================
${escolhidas.map((a, i) => `--   ${String(i + 1).padStart(2)}. ${a}`).join('\n')}
--
-- COMO USAR
--   1. Supabase → SQL Editor → New query.
--   2. Cole este arquivo inteiro e clique em Run.
--   3. Depois de aplicado, copie ${escolhidas.length === 1 ? 'o arquivo' : 'os arquivos'} para
--      supabase/historico-producao/ com o carimbo de data da aplicação.
--
-- É SEGURO RODAR?
--   Sim, e mais de uma vez: tudo é idempotente (create ... if not exists,
--   create or replace, insert ... where not exists). A suíte de testes aplica
--   as migrações duas vezes seguidas a cada execução para garantir isso.
--
-- NÃO EDITE AQUI. A fonte são as migrações; este arquivo é gerado por
--   node scripts/banco/gerar-arquivo-unico.mjs ${[nome, de, ate].filter(Boolean).join(' ')}
-- ============================================================================
`

const corpo = escolhidas
  .map((a, i) => {
    const titulo =
      escolhidas.length === 1
        ? `-- ${a}`
        : `-- ==========================================================================
-- ARQUIVO ${i + 1} de ${escolhidas.length}: ${a}
-- ==========================================================================`
    return `\n\n${titulo}\n\n${fs.readFileSync(path.join(DIR_MIG, a), 'utf8').trim()}\n`
  })
  .join('')

const saida = path.join(DIR_SAIDA, nome)
fs.mkdirSync(DIR_SAIDA, { recursive: true })
fs.writeFileSync(saida, `${cabecalho}${corpo}`, 'utf8')

console.log(`${path.relative(PROJETO, saida)} — ${(fs.statSync(saida).size / 1024).toFixed(0)} KB`)
for (const a of escolhidas) console.log('  ·', a)
