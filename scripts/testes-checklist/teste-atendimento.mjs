// Backtest do atendimento no WhatsApp (20261222_atendimento_whatsapp.sql): só o
// banco. As funções de servidor e as telas são exercitadas por
// scripts/banco-local/percorrer_atendimento.py.
//
//   node scripts/testes-checklist/teste-atendimento.mjs
import { fazerComo, fazerComoPapel, lerSql, montarBanco } from './_banco.mjs'

let passos = 0
async function etapa(nome, fn) {
  try {
    await fn()
    passos++
    console.log('✔', nome)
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
/** Como o servidor chama: chave de serviço, sem usuário na sessão. */
const servico = async (sql, p = []) => {
  await db.query(`select set_config('request.jwt.claim.sub', '', false)`)
  return Object.values((await db.query(sql, p)).rows[0] ?? {})[0]
}
async function recusa(uid, sql, params, trecho) {
  try {
    await api(uid, sql, params)
  } catch (e) {
    if (!e.message.includes(trecho)) throw new Error(`recusou por outro motivo: ${e.message}`)
    return
  }
  throw new Error(`permitiu: esperava recusa com "${trecho}"`)
}
const conversa = async (id) => (await db.query('select * from atendimento_conversas where id = $1', [id])).rows[0]
const contato = async (id) => (await db.query('select * from atendimento_contatos where id = $1', [id])).rows[0]
const avisos = async (uid) => (await db.query('select titulo, link from notificacoes where usuario_id = $1 order by created_at', [uid])).rows
const chegar = (c, texto, extra = {}) =>
  servico(`insert into atendimento_mensagens (conversa_id, direcao, autor, texto, tipo, status) values ($1, 'entrada', 'cliente', $2, $3, 'entregue') returning id`, [c, texto, extra.tipo ?? 'texto'])

const u = Object.fromEntries(['gestora', 'rita', 'bia', 'mecanico', 'fabio'].map((n, i) => [n, `00000000-0000-0000-0000-0000000000e${i}`]))
let cliente, carlos, geral, financeiro, pessoal, setorFin

await etapa('usuários, cliente e veículo de teste', async () => {
  for (const [n, id] of Object.entries(u)) {
    await db.query('insert into auth.users (id, email) values ($1, $2)', [id, `${n}@tecnoar.test`])
    await db.query(`update usuarios set nome_completo = $2, situacao = 'ativo', perfil_id = (select id from perfis_acesso where nome = $3) where id = $1`,
      [id, `${n} Teste`, { gestora: 'Gestão', mecanico: 'Operação Mecânica' }[n] ?? 'Recepção'])
  }
  cliente = (await db.query(`insert into clientes (tipo_pessoa, nome_razao, celular) values ('juridica', 'Transportes Carlos', '(11) 98888-7777') returning id`)).rows[0].id
  await db.query(`insert into veiculos (placa, descricao, cliente_id, tipo, marca, modelo) values ('CRL1A23', 'Volvo FH', $1, 'cavalo', 'Volvo', 'FH')`, [cliente])
  for (const c of ['(19) 97777-1111', '19 97777-1111']) await db.query(`insert into clientes (tipo_pessoa, nome_razao, celular) values ('juridica', 'Repetido', $1)`, [c])
})

await etapa('a migração pode rodar duas vezes', () => db.exec(lerSql('supabase/migrations', '20261222_atendimento_whatsapp.sql')))

await etapa('número da equipe, criado pela gestão', async () => {
  await recusa(u.rita, `select atendimento_salvar_canal(null, 'Recepção', 'equipe')`, [], 'não permite')
  await recusa(u.gestora, `select atendimento_salvar_canal(null, 'x', 'particular')`, [], 'própria pessoa')
  geral = await um(u.gestora, `select atendimento_salvar_canal(null, 'Recepção', 'equipe')`)
})

await etapa('telefone com e sem nono dígito é o mesmo contato, ligado ao cadastro', async () => {
  const a = await servico(`select atendimento_receber('${geral}', '5511988887777', 'Carlão')`)
  const b = await servico(`select atendimento_receber('${geral}', '551188887777', 'Carlão')`)
  igual(a.conversa_id, b.conversa_id, 'conversa')
  carlos = a
  const c = await contato(a.contato_id)
  igual([c.cliente_id, c.nome, c.nome_whatsapp], [cliente, null, 'Carlão'], 'contato')
  const estrangeiro = await servico(`select atendimento_receber('${geral}', '14155550100', null)`)
  igual((await contato(estrangeiro.contato_id)).telefone, '14155550100', 'número de fora')
})

await etapa('telefone de dois cadastros não é adivinhado', async () => {
  const r = await servico(`select atendimento_receber('${geral}', '5519977771111', 'Alguém')`)
  igual((await contato(r.contato_id)).cliente_id, null, 'vínculo')
})

await etapa('a IA nasce desligada; ligar vale para conversa nova', async () => {
  igual(carlos.ia_ligada, false, 'primeira conversa')
  await api(u.gestora, `update atendimento_config set ia_ativa = true`)
  igual((await servico(`select atendimento_receber('${geral}', '5511977770001', 'Novo')`)).ia_ligada, true, 'conversa nova')
})

await etapa('mensagem que chega conta, resume e avisa quem atende', async () => {
  await chegar(carlos.conversa_id, 'Meu freio está fraco')
  await chegar(carlos.conversa_id, null, { tipo: 'audio' })
  const c = await conversa(carlos.conversa_id)
  igual([c.nao_lidas, c.ultima_mensagem, c.ultimo_autor], [2, 'Áudio', 'cliente'], 'conversa')
  igual(await avisos(u.rita), [{ titulo: 'Carlão mandou mensagem', link: `/atendimento?conversa=${carlos.conversa_id}` }], 'um aviso só')
  igual(await avisos(u.mecanico), [], 'quem não atende não recebe')
})

await etapa('conversa conduzida pela IA não toca o sino', async () => {
  const r = await servico(`select atendimento_receber('${geral}', '5511977770001', 'Novo')`)
  await chegar(r.conversa_id, 'oi')
  igual((await avisos(u.rita)).length, 1, 'avisos')
  await servico(`select atendimento_encaminhar($1, 'Pediu atendente')`, [r.conversa_id])
  igual((await conversa(r.conversa_id)).status, 'aguardando_humano', 'status')
  igual((await avisos(u.rita)).at(-1).titulo, 'Novo espera atendimento', 'aviso')
})

await etapa('sem permissão não lê nem age', async () => {
  igual(await api(u.mecanico, 'select id from atendimento_conversas'), [], 'leitura')
  await recusa(u.mecanico, 'select atendimento_assumir($1)', [carlos.conversa_id], 'não permite')
  await recusa(u.rita, `select atendimento_receber('${geral}', '5511900000000', 'x')`, [], 'permission denied')
  await recusa(u.rita, `insert into atendimento_respostas (pergunta, resposta) values ('abc', 'x')`, [], 'row-level security')
  igual(await api(u.rita, `update atendimento_config set nome_assistente = 'x' returning id`), [], 'config')
})

await etapa('assumir pausa a IA e trava para os colegas', async () => {
  await um(u.rita, 'select atendimento_assumir($1)', [carlos.conversa_id])
  const c = await conversa(carlos.conversa_id)
  igual([c.status, c.responsavel_id, c.ia_ligada], ['em_atendimento', u.rita, false], 'conversa')
  await recusa(u.bia, 'select atendimento_assumir($1)', [carlos.conversa_id], 'outra pessoa')
  await recusa(u.bia, 'select atendimento_transferir($1, $2)', [carlos.conversa_id, u.bia], 'Só quem está atendendo')
  await servico(`select atendimento_encaminhar($1, 'tarde demais')`, [carlos.conversa_id])
  igual((await conversa(carlos.conversa_id)).status, 'em_atendimento', 'encaminhar não tira de gente')
})

await etapa('com responsável, o aviso vai só para ele', async () => {
  await db.query('update notificacoes set lida_em = now()')
  await chegar(carlos.conversa_id, 'alô?')
  const novos = (await db.query('select usuario_id from notificacoes where lida_em is null')).rows
  igual(novos.map((n) => n.usuario_id), [u.rita], 'avisados')
})

await etapa('transferir avisa quem recebeu', async () => {
  await um(u.rita, `select atendimento_transferir($1, $2, 'cliente antigo')`, [carlos.conversa_id, u.bia])
  igual((await conversa(carlos.conversa_id)).responsavel_id, u.bia, 'responsável')
  igual((await avisos(u.bia)).at(-1).titulo, 'Conversa de Carlão foi passada para você', 'aviso')
  await recusa(u.bia, 'select atendimento_transferir($1, $2)', [carlos.conversa_id, u.mecanico], 'com acesso')
})

await etapa('o cadastro aparece com veículo e OS, sem valores', async () => {
  const r = await um(u.bia, 'select atendimento_cadastro($1)', [carlos.contato_id])
  igual([r.nome, r.veiculos], ['Transportes Carlos', [{ placa: 'CRL1A23', descricao: 'Volvo FH' }]], 'cadastro')
  if (/valor/.test(JSON.stringify(r))) throw new Error('vazou valor')
})

await etapa('dado digitado pela equipe fica marcado como dela; vazio apaga', async () => {
  await um(u.bia, `select atendimento_salvar_dado($1, 'placa', 'Placa', 'ABC1D23')`, [carlos.contato_id])
  igual((await api(u.bia, 'select valor, origem from atendimento_contato_dados'))[0], { valor: 'ABC1D23', origem: 'equipe' }, 'dado')
  await um(u.bia, `select atendimento_salvar_dado($1, 'placa', 'Placa', '')`, [carlos.contato_id])
  igual(await api(u.bia, 'select valor from atendimento_contato_dados'), [], 'apagado')
})

await etapa('concluir, reabrir e voltar a escrever', async () => {
  await um(u.bia, 'select atendimento_concluir($1)', [carlos.conversa_id])
  const nova = await servico(`select atendimento_receber('${geral}', '5511988887777', 'Carlão')`)
  if (nova.conversa_id === carlos.conversa_id) throw new Error('reaproveitou conversa concluída')
  await recusa(u.bia, 'select atendimento_reabrir($1)', [carlos.conversa_id], 'outra conversa aberta')
  await um(u.bia, 'select atendimento_concluir($1)', [nova.conversa_id])
  await um(u.bia, 'select atendimento_reabrir($1)', [carlos.conversa_id])
  igual((await conversa(carlos.conversa_id)).status, 'em_atendimento', 'reaberta')
})

await etapa('iniciar conversa reaproveita a aberta e exige DDD', async () => {
  igual(await um(u.rita, `select atendimento_iniciar('11 98888-7777')`), carlos.conversa_id, 'mesma conversa')
  await recusa(u.rita, `select atendimento_iniciar('98888-7777')`, [], 'com DDD')
})

await etapa('trava da IA: uma execução por vez, vence em 2 minutos', async () => {
  igual(await servico('select atendimento_travar_ia($1)', [carlos.conversa_id]), true, 'primeira')
  igual(await servico('select atendimento_travar_ia($1)', [carlos.conversa_id]), false, 'segunda')
  await db.query(`update atendimento_conversas set ia_trava_em = now() - interval '3 minutes' where id = $1`, [carlos.conversa_id])
  igual(await servico('select atendimento_travar_ia($1)', [carlos.conversa_id]), true, 'vencida')
})

await etapa('reentrega do provedor entra uma vez por número', async () => {
  const gravar = (c) => servico(`insert into atendimento_mensagens (conversa_id, direcao, autor, texto, provedor_id, status) values ($1, 'entrada', 'cliente', 'oi', 'WA1', 'entregue') on conflict do nothing returning id`, [c])
  if (!(await gravar(carlos.conversa_id))) throw new Error('não entrou')
  igual(await gravar(carlos.conversa_id), undefined, 'repetida')
})

await etapa('devolver para a IA solta o responsável; desligada na oficina, recusa', async () => {
  await um(u.rita, 'select atendimento_ligar_ia($1, true)', [carlos.conversa_id])
  igual([(await conversa(carlos.conversa_id)).status, (await conversa(carlos.conversa_id)).responsavel_id], ['ia', null], 'conversa')
  await um(u.rita, 'select atendimento_ligar_ia($1, false)', [carlos.conversa_id])
  igual((await conversa(carlos.conversa_id)).status, 'aguardando_humano', 'pausada')
  await api(u.gestora, 'update atendimento_config set ia_ativa = false')
  await recusa(u.rita, 'select atendimento_ligar_ia($1, true)', [carlos.conversa_id], 'desligada')
})

await etapa('dúvida só vira resposta com aprovação da gestão', async () => {
  const d = (await db.query(`insert into atendimento_duvidas (pergunta) values ('Atendem em Ribeirão?') returning id`)).rows[0].id
  await recusa(u.rita, `select atendimento_responder_duvida($1, 'Sim')`, [d], 'não permite')
  await um(u.gestora, `select atendimento_responder_duvida($1, 'Sim, com socorro.')`, [d])
  igual((await api(u.rita, 'select pergunta, resposta from atendimento_respostas'))[0], { pergunta: 'Atendem em Ribeirão?', resposta: 'Sim, com socorro.' }, 'resposta')
  await recusa(u.gestora, `select atendimento_responder_duvida($1, 'de novo')`, [d], 'já foi revisada')
})

await etapa('segredo do servidor e do número nunca volta para a tela', async () => {
  await recusa(u.gestora, `select atendimento_salvar_servidor('zap')`, [], 'https')
  await recusa(u.rita, `select atendimento_salvar_servidor('https://zap.test')`, [], 'não permite')
  await um(u.gestora, `select atendimento_salvar_servidor('https://zap.test/', 'segredo-do-servidor')`)
  await um(u.gestora, `select atendimento_salvar_servidor('https://zap.test', '')`)
  igual((await db.query('select url, api_key from atendimento_servidor')).rows, [{ url: 'https://zap.test', api_key: 'segredo-do-servidor' }], 'chave em branco mantém')
  const oficial = await um(u.gestora, `select atendimento_salvar_canal(null, 'Oficial', 'equipe', '[]', null, true, null, 'meta', '{"numero_id":"1"}', '{"access_token":"segredo-da-meta"}')`)
  const s = await um(u.gestora, 'select atendimento_situacao()')
  igual(s.canais.find((k) => k.id === oficial).segredos_salvos, ['access_token'], 'só o nome')
  if (/segredo-d/.test(JSON.stringify(s))) throw new Error('vazou o segredo')
  for (const tabela of ['canais', 'servidor', 'canal_acessos']) await recusa(u.gestora, `select * from atendimento_${tabela}`, [], 'permission denied')
  const r = await um(u.rita, 'select atendimento_situacao()')
  igual([r.canais[0].webhook_token, r.servidor], [undefined, { pronto: true }], 'recepção não vê endereço nem webhook')
  igual(await um(u.gestora, 'select atendimento_remover_canal($1)', [oficial]), 'removido', 'sem conversa, some')
})

/* ── isolamento entre números ─────────────────────────────────────────── */

const vistos = async (uid) => (await api(uid, `select k.canal_id from atendimento_conversas k group by 1`)).map((l) => l.canal_id)
let deFinanceiro, dePessoal

await etapa('número de setor: só quem foi liberado lê', async () => {
  setorFin = (await db.query(`insert into tarefas_setores (nome) values ('Cobrança teste') returning id`)).rows[0].id
  await db.query('insert into tarefas_equipe (usuario_id, setor_id) values ($1, $2)', [u.fabio, setorFin])
  await recusa(u.gestora, `select atendimento_salvar_canal(null, 'Financeiro', 'setor')`, [], 'pelo menos um setor')
  financeiro = await um(u.gestora, `select atendimento_salvar_canal(null, 'Financeiro', 'setor', $1)`, [JSON.stringify([{ setor: setorFin, nivel: 'atender' }])])
  deFinanceiro = await servico(`select atendimento_receber($1, '5511988887777', 'Carlão')`, [financeiro])
  await db.query('update notificacoes set lida_em = now()')
  await chegar(deFinanceiro.conversa_id, 'quero a segunda via do boleto')
  if (deFinanceiro.contato_id === carlos.contato_id) throw new Error('o contato vazou de um número para o outro')
  igual((await contato(deFinanceiro.contato_id)).cliente_id, cliente, 'mesmo cadastro nos dois')
  if (!(await vistos(u.fabio)).includes(financeiro)) throw new Error('quem é do setor não leu')
  if ((await vistos(u.rita)).includes(financeiro)) throw new Error('a recepção leu o Financeiro')
  if (!(await vistos(u.gestora)).includes(financeiro)) throw new Error('a gestão não leu')
  for (const tabela of ['mensagens', 'eventos', 'execucoes'])
    igual(await api(u.rita, `select id from atendimento_${tabela} where conversa_id = $1`, [deFinanceiro.conversa_id]), [], tabela)
  igual(await api(u.rita, 'select id from atendimento_contatos where id = $1', [deFinanceiro.contato_id]), [], 'contato')
  igual((await db.query('select usuario_id from notificacoes where lida_em is null')).rows.map((n) => n.usuario_id), [u.fabio], 'só o setor ouve o sino')
})

await etapa('quem não alcança também não age, nem descobre que existe', async () => {
  for (const [sql, p] of [
    ['select atendimento_assumir($1)'], ['select atendimento_concluir($1)'], [`select atendimento_anotar($1, 'x')`], ['select atendimento_marcar_lida($1)'],
    [`select atendimento_classificar($1, 'alta')`], ['select atendimento_transferir($1, $2)', [u.rita]], ['select atendimento_transferir_setor($1, null)'],
  ]) await recusa(u.rita, sql, [deFinanceiro.conversa_id, ...(p ?? [])], 'Conversa não encontrada')
  await recusa(u.rita, 'select atendimento_cadastro($1)', [deFinanceiro.contato_id], 'Contato não encontrado')
  await recusa(u.rita, `select atendimento_salvar_dado($1, 'a', 'A', 'x')`, [deFinanceiro.contato_id], 'Contato não encontrado')
  await recusa(u.rita, `select atendimento_iniciar('11 98888-7777', null, null, $1)`, [financeiro], 'não está liberado')
  igual((await um(u.rita, 'select atendimento_situacao()')).canais.some((k) => k.id === financeiro), false, 'nem o nome do número')
})

await etapa('nível "ver" lê mas não responde', async () => {
  await um(u.gestora, `select atendimento_salvar_canal($1, 'Financeiro', 'setor', $2)`, [financeiro, JSON.stringify([{ setor: setorFin, nivel: 'atender' }, { usuario: u.bia, nivel: 'ver' }])])
  if (!(await vistos(u.bia)).includes(financeiro)) throw new Error('não leu')
  await recusa(u.bia, 'select atendimento_assumir($1)', [deFinanceiro.conversa_id], 'não encontrada')
  await um(u.bia, 'select atendimento_marcar_lida($1)', [deFinanceiro.conversa_id])
  await um(u.gestora, `select atendimento_salvar_canal($1, 'Financeiro', 'setor', $2)`, [financeiro, JSON.stringify([{ setor: setorFin, nivel: 'atender' }])])
  if ((await vistos(u.bia)).includes(financeiro)) throw new Error('tirar o acesso não valeu na hora')
})

await etapa('transferir para o setor leva só aquela conversa', async () => {
  const outra = await servico(`select atendimento_receber($1, '5511966660000', 'Outro')`, [geral])
  await db.query('update notificacoes set lida_em = now()')
  await um(u.gestora, 'select atendimento_transferir_setor($1, $2)', [outra.conversa_id, setorFin])
  const c = await conversa(outra.conversa_id)
  igual([c.status, c.setor_id, c.responsavel_id], ['aguardando_humano', setorFin, null], 'fila')
  igual((await db.query('select usuario_id from notificacoes where lida_em is null')).rows.map((n) => n.usuario_id), [u.fabio], 'avisados')
  await um(u.fabio, 'select atendimento_assumir($1)', [outra.conversa_id])
  const vazio = (await db.query(`insert into tarefas_setores (nome) values ('Setor sem ninguém') returning id`)).rows[0].id
  await recusa(u.fabio, 'select atendimento_transferir_setor($1, $2)', [outra.conversa_id, vazio], 'Ninguém do setor')
  // Do Financeiro para a Rita: ela passa a ver esta conversa, e não o número.
  await um(u.fabio, 'select atendimento_transferir($1, $2)', [deFinanceiro.conversa_id, u.rita])
  igual((await api(u.rita, 'select id from atendimento_conversas where canal_id = $1', [financeiro])).map((l) => l.id), [deFinanceiro.conversa_id], 'só a transferida')
  await recusa(u.rita, `select atendimento_iniciar('11 95555-0000', null, null, $1)`, [financeiro], 'não está liberado')
})

await etapa('número particular: só o dono lê, nem a gestão', async () => {
  pessoal = await um(u.rita, 'select atendimento_meu_numero()')
  igual(await um(u.rita, 'select atendimento_meu_numero()'), pessoal, 'um por pessoa')
  await db.query('update atendimento_config set ia_ativa = true')
  dePessoal = await servico(`select atendimento_receber($1, '5511955554444', 'Mãe da Rita')`, [pessoal])
  igual(dePessoal.ia_ligada, false, 'a IA não fala')
  await db.query('update notificacoes set lida_em = now()')
  await chegar(dePessoal.conversa_id, 'assunto de família')
  igual((await db.query('select usuario_id from notificacoes where lida_em is null')).rows.map((n) => n.usuario_id), [u.rita], 'só o dono ouve')
  if (!(await vistos(u.rita)).includes(pessoal)) throw new Error('o dono não leu')
  for (const quem of [u.gestora, u.bia, u.fabio]) {
    if ((await vistos(quem)).includes(pessoal)) throw new Error('outra pessoa leu')
    igual(await api(quem, 'select id from atendimento_mensagens where conversa_id = $1', [dePessoal.conversa_id]), [], 'mensagens')
    igual(await api(quem, 'select id from atendimento_contatos where id = $1', [dePessoal.contato_id]), [], 'contato')
    await recusa(quem, 'select atendimento_assumir($1)', [dePessoal.conversa_id], 'não encontrada')
  }
  await recusa(u.rita, 'select atendimento_transferir($1, $2)', [dePessoal.conversa_id, u.bia], 'não é transferida')
  await recusa(u.rita, 'select atendimento_transferir_setor($1, $2)', [dePessoal.conversa_id, setorFin], 'não é transferida')
  await recusa(u.rita, 'select atendimento_ligar_ia($1, true)', [dePessoal.conversa_id], 'não usa a IA')
  const visto = (await um(u.gestora, 'select atendimento_situacao()')).canais.find((k) => k.id === pessoal)
  igual([visto.dono, visto.vejo, 'telefone' in visto, 'webhook_token' in visto], ['rita Teste', false, false, false], 'a gestão só sabe que existe')
})

await etapa('sem limite de números; o mesmo WhatsApp não entra duas vezes', async () => {
  for (let i = 1; i <= 6; i++) await um(u.gestora, `select atendimento_salvar_canal(null, $1, 'equipe')`, [`Número ${i}`])
  igual(await servico(`select atendimento_canal_conectou($1, '5511900001111', 'Tecnoar')`, [geral]), true, 'primeiro')
  igual(await servico(`select atendimento_canal_conectou($1, '5511900001111', 'Tecnoar')`, [financeiro]), false, 'repetido')
  igual((await db.query('select status, telefone from atendimento_canais where id = $1', [financeiro])).rows, [{ status: 'erro', telefone: null }], 'recusado')
})

await etapa('resposta pelo celular para a IA; número de quem saiu não guarda nada', async () => {
  const r = await servico(`select atendimento_receber($1, '5511933332222', 'Cliente')`, [geral])
  igual(r.ia_ligada, true, 'IA conduzindo')
  igual((await servico(`select atendimento_receber($1, '5511933332222', null, true)`, [geral])).ia_ligada, false, 'parou')
  igual((await conversa(r.conversa_id)).status, 'em_atendimento', 'com gente')
  await db.query(`update usuarios set situacao = 'inativo' where id = $1`, [u.rita])
  igual(await servico(`select atendimento_receber($1, '5511955554444', 'Mãe da Rita')`, [pessoal]), null, 'ex-funcionária')
  await db.query(`update usuarios set situacao = 'ativo' where id = $1`, [u.rita])
})

await etapa('remover: particular leva as conversas, o da oficina guarda o histórico', async () => {
  await recusa(u.bia, 'select atendimento_remover_canal($1)', [pessoal], 'não encontrado')
  igual(await um(u.rita, 'select atendimento_remover_canal($1)', [pessoal]), 'removido', 'particular')
  igual((await db.query('select id from atendimento_conversas where id = $1', [dePessoal.conversa_id])).rows, [], 'conversas')
  igual(await um(u.gestora, 'select atendimento_remover_canal($1)', [financeiro]), 'arquivado', 'setor')
  igual((await api(u.fabio, 'select status from atendimento_conversas where canal_id = $1', [financeiro])), [{ status: 'concluido' }], 'o setor ainda consulta')
  await db.query('update atendimento_config set permite_particular = false')
  await recusa(u.bia, 'select atendimento_meu_numero()', [], 'não liberou')
})

await etapa('indicadores somam e respeitam a permissão', async () => {
  await db.query(`insert into atendimento_execucoes (conversa_id, ok, encaminhou, duracao_ms, tokens_entrada, tokens_saida) values ($1, true, true, 900, 100, 20)`, [carlos.conversa_id])
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
  const r = await um(u.gestora, 'select atendimento_indicadores($1, $1)', [hoje])
  igual([r.ia_respostas, r.tokens, r.por_dia.length], [1, 120, 1], 'números')
  igual(r.conversas, (await db.query('select count(*)::int n from atendimento_conversas')).rows[0].n, 'conversas')
  await recusa(u.rita, 'select atendimento_indicadores($1, $1)', [hoje], 'não permite')
})

console.log(`\n${passos} etapas do atendimento passaram.`)
process.exit(0)
