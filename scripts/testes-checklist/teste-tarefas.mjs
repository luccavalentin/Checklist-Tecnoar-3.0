// Backtest do Kanban de tarefas da equipe (20261221_tarefas_da_equipe.sql).
//
// Mesmo princípio do teste-checklist.mjs: banco reconstruído do histórico de
// produção, chamadas no papel `authenticated`, que é por onde a API entra.
//
//   node scripts/testes-checklist/teste-tarefas.mjs
import { fazerComo, fazerComoPapel, lerSql, montarBanco } from './_banco.mjs'

let passos = 0
async function etapa(nome, fn) {
  try {
    const r = await fn()
    passos++
    console.log('✔', nome, r === undefined ? '' : typeof r === 'string' ? r : JSON.stringify(r))
    return r
  } catch (e) {
    console.log('✘', nome, '→', e.message)
    if (e.where) console.log('   onde:', e.where.split('\n')[0])
    process.exit(1)
  }
}
const igual = (a, b, oque) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${oque}: esperava ${JSON.stringify(b)}, veio ${JSON.stringify(a)}`)
}

const { db } = await montarBanco()
const api = fazerComoPapel(db, fazerComo(db))
const um = async (uid, sql, p) => Object.values((await api(uid, sql, p))[0] ?? {})[0]
async function recusa(uid, sql, params, trecho) {
  try {
    await api(uid, sql, params)
  } catch (e) {
    if (!e.message.includes(trecho)) throw new Error(`recusou por outro motivo: ${e.message}`)
    return
  }
  throw new Error(`permitiu: esperava recusa com "${trecho}"`)
}
const linha = async (id) => (await db.query('select * from tarefas where id = $1', [id])).rows[0]
const avisos = async (uid) => (await db.query('select titulo from notificacoes where usuario_id = $1 order by created_at', [uid])).rows.map((r) => r.titulo)
const dia = (n) => {
  const [a, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date()).split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10)
}
const dataDe = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v)

const u = Object.fromEntries(['admin', 'gestora', 'lider', 'ana', 'bruno', 'semacesso', 'inativo'].map((n, i) => [n, `00000000-0000-0000-0000-0000000000f${i}`]))

await etapa('usuários e perfis de teste', async () => {
  for (const [n, id] of Object.entries(u)) await db.query('insert into auth.users (id, email) values ($1, $2)', [id, `${n}@tecnoar.test`])
  const perfil = async (n) => (await db.query('select id from perfis_acesso where nome = $1', [n])).rows[0].id
  const vazio = (await db.query(`insert into perfis_acesso (nome) values ('Parceiro externo') returning id`)).rows[0].id
  const por = [['admin', true, null], ['gestora', false, await perfil('Gestão')], ['lider', false, await perfil('Operação Mecânica')], ['ana', false, await perfil('Operação Mecânica')], ['bruno', false, await perfil('Recepção')], ['semacesso', false, vazio], ['inativo', false, await perfil('Gestão')]]
  for (const [n, adm, p] of por)
    await db.query(`update usuarios set nome_completo = $2, is_admin = $3, perfil_id = $4, situacao = $5::situacao_usuario where id = $1`, [u[n], n[0].toUpperCase() + n.slice(1) + ' Teste', adm, p, n === 'inativo' ? 'inativo' : 'ativo'])
})

await etapa('a migração pode rodar duas vezes', () => db.exec(lerSql('supabase/migrations', '20261221_tarefas_da_equipe.sql')).then(() => undefined))

await etapa('permissão por outra pessoa bate com tem_permissao', async () => {
  let n = 0
  for (const [nome, id] of Object.entries(u))
    for (const acao of ['visualizar', 'criar', 'aprovar', 'configurar']) {
      const oficial = await um(id, `select tem_permissao('tarefas', $1::acao_permissao)`, [acao])
      const minha = (await db.query(`select privado.usuario_tem_permissao($1, 'tarefas', $2::acao_permissao) v`, [id, acao])).rows[0].v
      if (oficial !== minha) throw new Error(`${nome}/${acao}: tem_permissao=${oficial}, tarefas=${minha}`)
      n++
    }
  return `${n} combinações`
})

const setor = await etapa('setores: só quem configura cria, sem nome repetido', async () => {
  await recusa(u.ana, `select tarefas_salvar_setor(null, 'Oficina', '#ff6600')`, [], 'não permite')
  const id = await um(u.gestora, `select tarefas_salvar_setor(null, 'Oficina', '#ff6600')`)
  const outro = await um(u.gestora, `select tarefas_salvar_setor(null, 'Atendimento', '#00a8e8')`)
  await recusa(u.gestora, `select tarefas_salvar_setor(null, ' oficina ', '#ff6600')`, [], 'Já existe')
  await um(u.gestora, `select tarefas_salvar_pessoa($1, $2, array[$2]::uuid[])`, [u.lider, id])
  await um(u.gestora, `select tarefas_salvar_pessoa($1, $2)`, [u.ana, id])
  await um(u.gestora, `select tarefas_salvar_pessoa($1, $2)`, [u.bruno, outro])
  return id
})

await etapa('pessoas: lista só quem tem acesso, inativo e externo fora', async () => {
  const r = await api(u.ana, 'select id, gestao from tarefas_pessoas()')
  igual(r.map((x) => x.id).sort(), [u.admin, u.gestora, u.lider, u.ana, u.bruno].sort(), 'pessoas')
  igual(r.filter((x) => x.gestao).map((x) => x.id).sort(), [u.admin, u.gestora].sort(), 'gestão')
  await recusa(u.semacesso, 'select * from tarefas_pessoas()', [], 'não permite')
})

const demanda = await etapa('demanda: nasce no setor de quem recebe e avisa a pessoa', async () => {
  const id = await um(u.bruno, `select tarefas_criar('Encomendar cuícas', 'Dez unidades', $1, $2)`, [u.ana, dia(2)])
  const t = await linha(id)
  igual([t.origem, t.setor_id, t.status], ['demanda', setor, 'a_fazer'], 'demanda')
  igual(await avisos(u.ana), ['Bruno passou uma demanda para você'], 'aviso')
  igual(await avisos(u.bruno), [], 'quem pediu não recebe o próprio aviso')
  await recusa(u.bruno, `select tarefas_criar('Outra', null, $1, null)`, [u.semacesso], 'com acesso')
  await recusa(u.semacesso, `select tarefas_criar('Outra', null, $1, null)`, [u.ana], 'não permite')
  return id
})

await etapa('prazo: quem recebeu não muda sozinho, pede prorrogação', async () => {
  await recusa(u.ana, 'select tarefas_alterar_prazo($1, $2)', [demanda, dia(9)], 'peça prorrogação')
  await recusa(u.ana, `select tarefas_pedir_prorrogacao($1, $2, 'Fornecedor atrasou')`, [demanda, dia(1)], 'depois do atual')
  await um(u.ana, `select tarefas_pedir_prorrogacao($1, $2, 'Fornecedor atrasou')`, [demanda, dia(5)])
  await recusa(u.ana, `select tarefas_pedir_prorrogacao($1, $2, 'De novo')`, [demanda, dia(6)], 'Já existe')
  const p = (await db.query('select id from tarefas_prorrogacoes where tarefa_id = $1', [demanda])).rows[0].id
  await recusa(u.ana, 'select tarefas_decidir_prorrogacao($1, true)', [p], 'Só quem pediu')
  await um(u.lider, `select tarefas_decidir_prorrogacao($1, true, 'Pode ser')`, [p])
  const t = await linha(demanda)
  igual([dataDe(t.prazo), dataDe(t.prazo_original)], [dia(5), dia(2)], 'prazo novo e original')
  await recusa(u.gestora, 'select tarefas_decidir_prorrogacao($1, false)', [p], 'já foi respondido')
  const quem = await Promise.all([u.lider, u.gestora, u.admin, u.bruno].map(avisos))
  if (!quem.every((a) => a.includes('Ana pediu mais prazo'))) throw new Error('pedido não avisou todos que decidem')
})

await etapa('andamento: responsável move, colega não, entregue exige retorno', async () => {
  await recusa(u.bruno, `select tarefas_mover($1, 'fazendo')`, [demanda], 'Só o responsável')
  await um(u.ana, `select tarefas_mover($1, 'fazendo')`, [demanda])
  await recusa(u.ana, `select tarefas_mover($1, 'concluida')`, [demanda], 'Use Entregar')
  await recusa(u.ana, `select tarefas_concluir($1)`, [demanda], 'ok de quem pediu')
  await recusa(u.ana, `select tarefas_entregar($1, ' ')`, [demanda], 'Conte o que foi feito')
  await um(u.ana, `select tarefas_entregar($1, 'Pedido feito, chega quinta')`, [demanda])
  igual((await linha(demanda)).status, 'entregue', 'status')
})

await etapa('devolver e concluir: só quem pediu ou a gestão', async () => {
  await recusa(u.ana, `select tarefas_devolver($1, 'Falta nota')`, [demanda], 'Só quem pediu')
  await um(u.bruno, `select tarefas_devolver($1, 'Falta anexar a nota')`, [demanda])
  await um(u.ana, `select tarefas_entregar($1, 'Nota anexada')`, [demanda])
  await um(u.bruno, `select tarefas_concluir($1, 'Obrigado')`, [demanda])
  const t = await linha(demanda)
  if (t.status !== 'concluida' || !t.concluida_em) throw new Error('não concluiu')
  await recusa(u.gestora, `select tarefas_concluir($1)`, [demanda], 'já foi concluída')
  await recusa(u.gestora, `select tarefas_editar($1, 'Mudou', null, 'alta', $2)`, [demanda, u.ana], 'Só quem pediu')
})

await etapa('atividade própria: prazo e conclusão livres, sem aviso', async () => {
  const antes = (await db.query('select count(*)::int n from notificacoes')).rows[0].n
  const id = await um(u.ana, `select tarefas_criar('Organizar bancada', null, $1, $2)`, [u.ana, dia(1)])
  await um(u.ana, 'select tarefas_alterar_prazo($1, $2)', [id, dia(3)])
  await um(u.ana, 'select tarefas_concluir($1)', [id])
  igual((await db.query('select count(*)::int n from notificacoes')).rows[0].n, antes, 'avisos')
})

await etapa('cobrança, visto e poder do líder só no próprio setor', async () => {
  const daOficina = await um(u.gestora, `select tarefas_criar('Conferir estoque', null, $1, null)`, [u.ana])
  const doAtendimento = await um(u.gestora, `select tarefas_criar('Ligar para clientes', null, $1, null)`, [u.bruno])
  await um(u.lider, `select tarefas_comentar($1, 'Como está?', true)`, [daOficina])
  await recusa(u.lider, `select tarefas_comentar($1, 'Como está?', true)`, [doAtendimento], 'Só quem pediu')
  await recusa(u.lider, 'select tarefas_dar_visto($1)', [doAtendimento], 'Só a gestão')
  await recusa(u.ana, `select tarefas_comentar($1, 'Me cobrando', true)`, [daOficina], 'Só quem pediu')
  await um(u.ana, `select tarefas_comentar($1, 'Começo hoje')`, [daOficina])
  const mexeu = (await linha(daOficina)).updated_at
  await um(u.lider, 'select tarefas_dar_visto($1)', [daOficina])
  const v = (await db.query('select visto_em from tarefas_vistos where tarefa_id = $1 and usuario_id = $2', [daOficina, u.lider])).rows[0].visto_em
  if (!(v >= mexeu)) throw new Error('visto ficou anterior à última mudança')
  igual(+(await linha(daOficina)).updated_at, +mexeu, 'visto não é movimentação')
  await um(u.ana, `select tarefas_comentar($1, 'Terminando')`, [daOficina])
  if ((await linha(daOficina)).updated_at <= v) throw new Error('mudança depois do visto deveria deixá-lo antigo')
})

await etapa('passar adiante: troca setor, zera a entrega e o pedido de prazo', async () => {
  const id = await um(u.gestora, `select tarefas_criar('Etiquetar peças', null, $1, $2)`, [u.ana, dia(1)])
  await um(u.ana, `select tarefas_pedir_prorrogacao($1, $2, 'Muita peça')`, [id, dia(4)])
  await um(u.ana, `select tarefas_entregar($1, 'Feito')`, [id])
  await um(u.gestora, `select tarefas_editar($1, 'Etiquetar peças', null, 'alta', $2)`, [id, u.bruno])
  const t = await linha(id)
  if (t.setor_id === setor || t.status !== 'a_fazer' || t.responsavel_id !== u.bruno) throw new Error(JSON.stringify(t))
  igual((await db.query(`select count(*)::int n from tarefas_prorrogacoes where tarefa_id = $1 and status = 'pendente'`, [id])).rows[0].n, 0, 'pedido aberto')
})

await etapa('fixas: geram sem duplicar e respeitam o calendário', async () => {
  await recusa(u.ana, `select tarefas_salvar_rotina(null, 'Limpar pátio', null, $1, 'semanal', '{1}', null, null, 'normal', true)`, [u.bruno], 'para você mesmo')
  await recusa(u.ana, `select tarefas_salvar_rotina(null, 'Limpar pátio', null, $1, 'semanal', '{}', null, null, 'normal', true)`, [u.ana], 'dia da semana')
  const id = await um(u.gestora, `select tarefas_salvar_rotina(null, 'Conferir compressor', null, $1, 'semanal', '{0,1,2,3,4,5,6}', null, null, 'normal', true)`, [u.ana])
  const conta = async () => (await db.query('select count(*)::int n from tarefas where rotina_id = $1', [id])).rows[0].n
  igual(await conta(), 3, 'hoje, amanhã e depois')
  await db.query('select privado.tarefas_gerar_rotinas()')
  igual(await conta(), 3, 'segunda geração')
  const cai = async (freq, extra, d) => (await db.query(`select privado.tarefas_rotina_cai_em(row(gen_random_uuid(),'x',null,null,null,null,'${freq}',${extra},'normal',true,'2026-01-01',now())::tarefas_rotinas, $1::date) v`, [d])).rows[0].v
  igual([await cai('mensal', `'{}',31,null`, '2027-02-28'), await cai('mensal', `'{}',31,null`, '2027-02-27'), await cai('diaria', `'{}',null,null`, '2026-12-20'), await cai('anual', `'{}',29,2`, '2027-02-28')], [true, false, false, true], 'calendário')
})

await etapa('tabela não aceita escrita direta e perfil sem acesso não lê', async () => {
  igual(await um(u.semacesso, 'select count(*)::int from tarefas'), 0, 'leitura do externo')
  igual(await um(null, 'select count(*)::int from tarefas'), 0, 'leitura sem sessão')
  if ((await um(u.ana, 'select count(*)::int from tarefas')) < 5) throw new Error('equipe deveria ver o quadro inteiro')
  for (const uid of [u.ana, u.gestora]) {
    await api(uid, `update tarefas set titulo = 'invadida'`).catch(() => {})
    await api(uid, 'delete from tarefas').catch(() => {})
    await api(uid, `insert into tarefas (titulo, origem) values ('invadida', 'propria')`).then(() => { throw new Error('inseriu direto') }, () => {})
  }
  igual((await db.query(`select count(*)::int n from tarefas where titulo = 'invadida'`)).rows[0].n, 0, 'invadidas')
})

await etapa('função interna não é chamável pela API', async () => {
  const r = await db.query(`select p.oid::regprocedure::text f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'privado' and (p.proname like 'tarefas\\_%' or p.proname = 'usuario_tem_permissao') and has_function_privilege('authenticated', p.oid, 'execute'))
       or (n.nspname = 'public' and p.proname like 'tarefas\\_%' and has_function_privilege('anon', p.oid, 'execute'))`)
  igual(r.rows, [], 'expostas')
})

await etapa('apagar a conta de alguém não apaga o histórico do quadro', async () => {
  const antes = (await db.query('select count(*)::int n from tarefas')).rows[0].n
  await db.query('delete from usuarios where id = $1', [u.bruno])
  igual((await db.query('select count(*)::int n from tarefas')).rows[0].n, antes, 'atividades')
})

console.log(`\nTUDO CERTO — ${passos} etapas.`)
