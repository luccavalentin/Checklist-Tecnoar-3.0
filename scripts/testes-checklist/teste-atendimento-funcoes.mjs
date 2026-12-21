// Backtest das funções do atendimento rodando de verdade (Deno), contra um
// WhatsApp e uma IA de mentira: conectar número, receber, responder com a IA,
// emergência, equipe, isolamento entre números e falhas.
//
//   node scripts/testes-checklist/teste-atendimento-funcoes.mjs
//
// Usa o Deno de `DENO` ou o do npx.
import { criarServidor } from '../banco-local/servidor.mjs'
import { semear, SENHA } from '../banco-local/sementes.mjs'

const PORTA = 54_900
const API = `http://127.0.0.1:${PORTA}`
let passos = 0
async function etapa(nome, fn) {
  const t = Date.now()
  try {
    await fn()
    passos++
    console.log(`✔ ${nome} (${((Date.now() - t) / 1000).toFixed(1)} s)`)
  } catch (e) {
    console.log('✘', nome, '→', e.message)
    process.exit(1)
  }
}
const igual = (a, b, oque) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${oque}: esperava ${JSON.stringify(b)}, veio ${JSON.stringify(a)}`)
}
const certo = (v, oque) => {
  if (!v) throw new Error(oque)
}

const { db } = await criarServidor({ porta: PORTA, semear, funcoes: true })
const um = async (sql, p = []) => (await db.query(sql, p)).rows[0]
const pedir = async (caminho, corpo, chave = 'local', cab = {}) => {
  const r = await fetch(`${API}${caminho}`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: 'local', authorization: `Bearer ${chave}`, ...cab }, body: JSON.stringify(corpo) })
  const texto = await r.text()
  let json = null
  try { json = JSON.parse(texto) } catch { /* resposta em texto */ }
  return { status: r.status, json, texto }
}
const sessao = {}
for (const c of ['gestao', 'recepcao', 'mecanico', 'lider']) sessao[c] = (await pedir('/auth/v1/token?grant_type=password', { email: `${c}@local.test`, password: SENHA })).json.access_token
const rpc = async (quem, f, corpo = {}) => {
  const r = await pedir(`/rest/v1/rpc/${f}`, corpo, sessao[quem])
  if (r.status >= 300) throw new Error(`${f}: ${r.texto}`)
  return r.json
}
const funcao = (quem, f, corpo) => pedir(`/functions/v1/${f}`, corpo, sessao[quem])
const teste = async (corpo) => (await pedir('/_falso/teste', corpo)).json
const ate = async (oque, fn, prazo = 12_000) => {
  const fim = Date.now() + prazo
  for (;;) {
    const v = await fn()
    if (v) return v
    if (Date.now() > fim) throw new Error(`não aconteceu a tempo: ${oque}`)
    await new Promise((r) => setTimeout(r, 120))
  }
}
const enviadas = (instancia) => teste({ acao: 'enviadas', instancia })
const conversaDe = (telefone, canal) => um(`select v.* from atendimento_conversas v join atendimento_contatos c on c.id = v.contato_id where c.telefone = $1 and v.canal_id = $2 order by v.created_at desc limit 1`, [telefone, canal])

let geral, financeiro, pessoal
const inst = {}
const chegar = (canal, de, nome, texto, extra = {}) => teste({ acao: 'mensagem', instancia: inst[canal], de, nome, texto, ...extra })

await etapa('sem servidor cadastrado, a tela recebe o motivo e não um erro genérico', async () => {
  geral = await rpc('gestao', 'atendimento_salvar_canal', { p_id: null, p_nome: 'Recepção', p_tipo: 'equipe', p_acessos: [], p_cor: null, p_ia: true, p_orientacao: null, p_provedor: 'evolution', p_ajustes: {}, p_segredos: {} })
  const r = await funcao('gestao', 'atendimento-canal', { acao: 'conectar', canalId: geral })
  igual(r.status, 400, 'status')
  certo(/servidor do WhatsApp/.test(r.json.erro), r.texto)
})
await etapa('gestão cadastra o servidor e três números (equipe, setor e particular)', async () => {
  await rpc('gestao', 'atendimento_salvar_servidor', { p_url: `${API}/_falso/evolution`, p_chave: 'chave-local' })
  const setor = (await um(`select id from tarefas_setores where nome = 'Atendimento'`)).id
  financeiro = await rpc('gestao', 'atendimento_salvar_canal', { p_id: null, p_nome: 'Atendimento Setor', p_tipo: 'setor', p_acessos: [{ setor, nivel: 'atender' }], p_cor: null, p_ia: true, p_orientacao: 'Só trata de orçamento.', p_provedor: 'evolution', p_ajustes: {}, p_segredos: {} })
  pessoal = await rpc('recepcao', 'atendimento_meu_numero')
  for (const [n, id] of Object.entries({ geral, financeiro, pessoal })) inst[n] = (await um('select instancia from atendimento_canais where id = $1', [id])).instancia
})
await etapa('conectar cria a instância, aponta o webhook e devolve o QR Code', async () => {
  const r = await funcao('gestao', 'atendimento-canal', { acao: 'conectar', canalId: geral })
  igual(r.json.status, 'conectando', 'estado')
  certo(r.json.qr?.startsWith('data:image'), 'sem QR')
  const i = (await teste({ acao: 'instancias' })).find((x) => x.nome === inst.geral)
  certo(i.webhook.url.includes('/atendimento-webhook/evolution/') && i.webhook.headers.apikey, 'webhook não foi apontado')
})
await etapa('conectar pelo número devolve o código para digitar no celular', async () => {
  const r = await funcao('gestao', 'atendimento-canal', { acao: 'conectar', canalId: financeiro, numero: '(11) 97777-0002' })
  igual(r.json.codigo, 'TCNR4821', 'código')
})
await etapa('depois do QR lido, o número aparece conectado com o telefone', async () => {
  for (const [n, t] of [['geral', '5511977770001'], ['financeiro', '5511977770002']]) await teste({ acao: 'parear', instancia: inst[n], telefone: t, nome: 'Tecnoar' })
  for (const c of [geral, financeiro]) igual((await funcao('gestao', 'atendimento-canal', { acao: 'status', canalId: c })).json.status, 'conectado', 'estado')
  igual((await um('select telefone, status from atendimento_canais where id = $1', [geral])), { telefone: '5511977770001', status: 'conectado' }, 'gravado')
})
await etapa('o mesmo aparelho não entra em dois números', async () => {
  await funcao('recepcao', 'atendimento-canal', { acao: 'conectar', canalId: pessoal })
  await teste({ acao: 'parear', instancia: inst.pessoal, telefone: '5511977770001', nome: 'Repetido' })
  const r = await funcao('recepcao', 'atendimento-canal', { acao: 'status', canalId: pessoal })
  certo(/já está ligado/.test(r.json.erro), r.texto)
  igual((await teste({ acao: 'instancias' })).find((x) => x.nome === inst.pessoal).estado, 'close', 'instância repetida')
})
await etapa('particular: só o dono conecta; gestão não consegue', async () => {
  igual((await funcao('gestao', 'atendimento-canal', { acao: 'conectar', canalId: pessoal })).status, 404, 'gestão')
  await funcao('recepcao', 'atendimento-canal', { acao: 'conectar', canalId: pessoal })
  await teste({ acao: 'parear', instancia: inst.pessoal, telefone: '5511966660003', nome: 'Recepção' })
  igual((await funcao('recepcao', 'atendimento-canal', { acao: 'status', canalId: pessoal })).json.status, 'conectado', 'dono')
})
await etapa('webhook recusa quem não tem o segredo ou o endereço certo', async () => {
  igual((await chegar('geral', '5511900000000', 'Invasor', 'oi', { chave: 'errada' })).status, 401, 'segredo errado')
  igual((await pedir('/functions/v1/atendimento-webhook/evolution/nao-existe', {})).status, 404, 'token errado')
  igual((await um('select count(*)::int n from atendimento_mensagens')).n, 0, 'mensagens gravadas')
})
await etapa('com a IA desligada, a mensagem entra na fila e avisa a equipe', async () => {
  igual((await chegar('geral', '5511988887777', 'Carlos', 'Bom dia')).status, 200, 'webhook')
  const c = await conversaDe('5511988887777', geral)
  igual([c.status, c.ia_ligada], ['novo', false], 'situação')
  certo((await um(`select count(*)::int n from notificacoes where link = $1`, [`/atendimento?conversa=${c.id}`])).n > 0, 'ninguém foi avisado')
  igual((await enviadas(inst.geral)).length, 0, 'não devia responder')
})
await etapa('mensagem repetida pelo provedor não duplica', async () => {
  for (let i = 0; i < 3; i++) await chegar('geral', '5511988887777', 'Carlos', 'Repetida', { id: 'MESMA' })
  igual((await um(`select count(*)::int n from atendimento_mensagens where provedor_id = 'MESMA'`)).n, 1, 'gravadas')
})
await etapa('gestão liga a IA; a chave é a de Integrações', async () => {
  await db.query(`insert into integracoes (provedor, ambiente, app_key) values ('anthropic', 'claude-sonnet-5-5', 'chave-ia-local')
    on conflict (provedor) do update set ambiente = excluded.ambiente, app_key = excluded.app_key`)
  const t = await funcao('gestao', 'atendimento-ia', { acao: 'testar', provedor: 'anthropic' })
  certo(t.json.ok, t.texto)
  await db.query(`update atendimento_config set ia_ativa = true, responde_sozinha = true where id = 1`)
})
await etapa('cliente novo escreve e a IA responde em partes, pelo mesmo número', async () => {
  await chegar('geral', '5511955550001', 'João', 'Oi, meu caminhão placa ABC1D23 está com barulho')
  const c = await conversaDe('5511955550001', geral)
  const saiu = await ate('duas partes', async () => { const e = await enviadas(inst.geral); return e.length >= 2 && e })
  igual(saiu.map((e) => e.para), ['5511955550001', '5511955550001'], 'destino')
  certo(!saiu[0].texto.includes('*'), 'IA não deve assinar como pessoa')
  const depois = await ate('conversa na IA', async () => { const x = await conversaDe('5511955550001', geral); return x.status === 'ia' && x })
  igual([depois.id, depois.etapa], [c.id, 'qualificando'], 'conversa')
  igual((await ate('placa anotada', () => um(`select valor, origem from atendimento_contato_dados where contato_id = $1 and chave = 'placa'`, [c.contato_id]))), { valor: 'ABC1D23', origem: 'ia' }, 'dado')
})
await etapa('o eco do que mandamos não vira mensagem nova; a entrega é marcada', async () => {
  const c = await conversaDe('5511955550001', geral)
  await ate('entregue', async () => (await um(`select count(*)::int n from atendimento_mensagens where conversa_id = $1 and direcao = 'saida' and status = 'entregue'`, [c.id])).n === 2)
  igual((await um(`select count(*)::int n from atendimento_mensagens where conversa_id = $1`, [c.id])).n, 3, 'mensagens')
})
await etapa('rajada de mensagens rende uma resposta só', async () => {
  const antes = (await teste({ acao: 'pedidos_ia' })).length
  await Promise.all(['oi', 'bom dia', 'preciso de ajuda'].map((t) => chegar('geral', '5511955550002', 'Ana', t)))
  const c = await conversaDe('5511955550002', geral)
  await ate('resposta', async () => (await um(`select count(*)::int n from atendimento_execucoes where conversa_id = $1`, [c.id])).n > 0)
  await new Promise((r) => setTimeout(r, 1_500))
  igual((await teste({ acao: 'pedidos_ia' })).length - antes, 1, 'chamadas à IA')
})
await etapa('emergência: responde, avisa o plantão no WhatsApp e passa para gente', async () => {
  await db.query(`insert into atendimento_plantao (nome, telefone, funcao) values ('Marcos', '11 91111-2222', 'Socorro')`)
  await chegar('geral', '5511955550003', 'Pedro', 'Estou sem freio na Dutra')
  const c = await conversaDe('5511955550003', geral)
  const plantao = await ate('plantão', async () => (await enviadas(inst.geral)).find((e) => e.para === '5511911112222'))
  certo(plantao.texto.includes('5511955550003'), 'aviso sem o telefone do cliente')
  const x = await ate('na fila', async () => { const y = await conversaDe('5511955550003', geral); return y.status === 'aguardando_humano' && y })
  igual([x.prioridade, x.id], ['emergencia', c.id], 'conversa')
  certo((await um(`select count(*)::int n from notificacoes where link = $1`, [`/atendimento?conversa=${c.id}`])).n > 0, 'sino')
  await new Promise((r) => setTimeout(r, 600))
  igual((await um(`select count(*)::int n from atendimento_contatos where telefone = '5511911112222'`)).n, 0, 'plantão não vira cliente')
})
await etapa('dúvida sem resposta oficial vai para a gestão ensinar', async () => {
  await chegar('geral', '5511955550004', 'Lia', 'Qual a garantia da cuíca?')
  igual((await ate('dúvida', () => um(`select status from atendimento_duvidas where pergunta like '%garantia%'`))).status, 'pendente', 'dúvida')
})
await etapa('equipe assume pela resposta, com o nome na frente, e a IA se cala', async () => {
  const c = await conversaDe('5511955550001', geral)
  const r = await funcao('recepcao', 'atendimento-mensagens', { acao: 'enviar', conversaId: c.id, texto: 'Pode trazer hoje.', chaveEnvio: crypto.randomUUID() })
  igual(r.json.erro, null, 'erro')
  certo((await enviadas(inst.geral)).at(-1).texto.startsWith('*Recepção Local*\n'), 'sem assinatura')
  const antes = (await teste({ acao: 'pedidos_ia' })).length
  await chegar('geral', '5511955550001', 'João', 'Combinado')
  await new Promise((r2) => setTimeout(r2, 1_200))
  igual((await teste({ acao: 'pedidos_ia' })).length, antes, 'IA falou por cima')
})
await etapa('clique duplo não manda duas vezes', async () => {
  const c = await conversaDe('5511955550001', geral)
  const chaveEnvio = crypto.randomUUID()
  const antes = (await enviadas(inst.geral)).length
  await Promise.all([1, 2, 3].map(() => funcao('recepcao', 'atendimento-mensagens', { acao: 'enviar', conversaId: c.id, texto: 'Uma vez só', chaveEnvio })))
  igual((await enviadas(inst.geral)).length - antes, 1, 'envios')
})
await etapa('resposta digitada no celular entra na conversa e para a IA', async () => {
  await chegar('geral', '5511955550005', 'Rui', 'Boa tarde')
  await ate('IA respondeu', async () => (await enviadas(inst.geral)).some((e) => e.para === '5511955550005'))
  await ate('IA terminou', async () => (await conversaDe('5511955550005', geral)).status === 'ia')
  await chegar('geral', '5511955550005', null, 'Oi Rui, aqui é o Zé', { minha: true })
  const c = await conversaDe('5511955550005', geral)
  igual([c.status, c.ia_ligada], ['em_atendimento', false], 'conversa')
  igual((await um(`select autor, direcao from atendimento_mensagens where conversa_id = $1 order by sequencia desc limit 1`, [c.id])), { autor: 'equipe', direcao: 'saida' }, 'mensagem')
})
await etapa('números são separados: mesmo cliente, conversas diferentes, cada um pelo seu', async () => {
  await chegar('financeiro', '5511955550001', 'João', 'Quero um orçamento')
  const c = await conversaDe('5511955550001', financeiro)
  certo(c && c.id !== (await conversaDe('5511955550001', geral)).id, 'misturou conversas')
  await ate('saiu pelo setor', async () => (await enviadas(inst.financeiro)).length >= 1)
  const pedido = (await teste({ acao: 'pedidos_ia' })).at(-1)
  certo(JSON.stringify(pedido.corpo.system).includes('Só trata de orçamento.'), 'orientação do número não chegou à IA')
  for (const quem of ['lider', 'mecanico']) {
    const r = await funcao(quem, 'atendimento-mensagens', { acao: 'enviar', conversaId: c.id, texto: 'x', chaveEnvio: crypto.randomUUID() })
    certo(r.status === 404 || r.status === 403, `${quem} entrou no número do setor: ${r.texto}`)
  }
})
await etapa('particular: a IA não responde e a gestão não vê nem escreve', async () => {
  const antes = (await teste({ acao: 'pedidos_ia' })).length
  await chegar('pessoal', '5511944440001', 'Esposa', 'Compra pão')
  await new Promise((r) => setTimeout(r, 1_000))
  igual((await teste({ acao: 'pedidos_ia' })).length, antes, 'IA leu conversa particular')
  const c = await conversaDe('5511944440001', pessoal)
  igual((await funcao('gestao', 'atendimento-mensagens', { acao: 'enviar', conversaId: c.id, texto: 'x', chaveEnvio: crypto.randomUUID() })).status, 404, 'gestão escreveu')
  const ver = async (q) => (await (await fetch(`${API}/rest/v1/atendimento_mensagens?conversa_id=eq.${c.id}&select=texto`, { headers: { apikey: 'local', authorization: `Bearer ${sessao[q]}` } })).json()).length
  igual([await ver('gestao'), await ver('recepcao')], [0, 1], 'quem enxerga')
})
await etapa('foto do cliente é guardada e só quem alcança a conversa abre', async () => {
  const c0 = await conversaDe('5511944440001', pessoal)
  const caminho = `${c0.id}/foto.jpg`
  const subir = (q) => fetch(`${API}/storage/v1/object/atendimento/${caminho}`, { method: 'POST', headers: { authorization: `Bearer ${sessao[q]}`, 'content-type': 'image/jpeg' }, body: Buffer.from('foto') })
  certo((await subir('gestao')).status >= 400, 'gestão subiu arquivo em conversa particular')
  igual((await subir('recepcao')).status, 200, 'dona')
  const abrir = async (q) => (await pedir(`/storage/v1/object/sign/atendimento/${caminho}`, { expiresIn: 60 }, sessao[q])).status
  igual([await abrir('recepcao'), await abrir('gestao')], [200, 400], 'link')
  const r = await funcao('recepcao', 'atendimento-mensagens', { acao: 'enviar', conversaId: c0.id, texto: 'Olha', chaveEnvio: crypto.randomUUID(), anexo: { tipo: 'imagem', caminho, mime: 'image/jpeg', nome: 'foto.jpg' } })
  igual(r.json.erro, null, 'envio')
  const saiu = (await enviadas(inst.pessoal)).at(-1)
  igual([saiu.acao, saiu.corpo.mediatype], ['sendMedia', 'image'], 'mídia')
  igual((await fetch(saiu.corpo.media)).status, 200, 'o provedor não consegue baixar')
})
await etapa('WhatsApp fora do ar: a mensagem fica marcada como falha e pode ser reenviada', async () => {
  const c = await conversaDe('5511955550001', geral)
  await teste({ acao: 'falhar', whatsapp: true })
  const r = await funcao('recepcao', 'atendimento-mensagens', { acao: 'enviar', conversaId: c.id, texto: 'Não vai sair', chaveEnvio: crypto.randomUUID() })
  certo(r.json.erro, 'disse que saiu')
  await teste({ acao: 'falhar' })
  igual((await funcao('recepcao', 'atendimento-mensagens', { acao: 'reenviar', mensagemId: r.json.id })).json.erro, null, 'reenvio')
  igual((await um(`select count(*)::int n from atendimento_mensagens where texto = 'Não vai sair'`)).n, 1, 'duplicou')
})
await etapa('IA fora do ar: ninguém fica sem resposta, a conversa vai para a equipe', async () => {
  await teste({ acao: 'falhar', ia: true })
  await chegar('geral', '5511955550006', 'Bia', 'Oi')
  const c = await ate('na fila', async () => { const x = await conversaDe('5511955550006', geral); return x.status === 'aguardando_humano' && x })
  certo((await um(`select erro from atendimento_execucoes where conversa_id = $1`, [c.id])).erro, 'sem registro do erro')
  await teste({ acao: 'falhar' })
})
await etapa('reagir, editar e apagar chegam ao WhatsApp e ficam no histórico', async () => {
  const c = await conversaDe('5511955550001', geral)
  const minha = await um(`select id from atendimento_mensagens where conversa_id = $1 and texto = 'Uma vez só'`, [c.id])
  const dele = await um(`select id from atendimento_mensagens where conversa_id = $1 and direcao = 'entrada' limit 1`, [c.id])
  for (const corpo of [{ acao: 'reagir', mensagemId: dele.id, emoji: '👍' }, { acao: 'editar', mensagemId: minha.id, texto: 'Corrigida' }, { acao: 'apagar', mensagemId: minha.id }]) {
    const r = await funcao('recepcao', 'atendimento-mensagens', corpo)
    certo(r.json.ok, `${corpo.acao}: ${r.texto}`)
  }
  const m = await um('select texto, texto_original, apagada_em from atendimento_mensagens where id = $1', [minha.id])
  igual([m.texto, m.texto_original, Boolean(m.apagada_em)], ['Corrigida', 'Uma vez só', true], 'histórico')
})
await etapa('simular usa a mesma IA sem gravar conversa', async () => {
  const antes = (await um('select count(*)::int n from atendimento_conversas')).n
  const r = await funcao('gestao', 'atendimento-ia', { acao: 'simular', turnos: [{ autor: 'cliente', texto: 'Estou sem freio na Dutra' }] })
  igual([r.json.prioridade, r.json.encaminharia], ['emergencia', true], r.texto.slice(0, 200))
  igual((await um('select count(*)::int n from atendimento_conversas')).n, antes, 'conversas')
  certo((await funcao('recepcao', 'atendimento-ia', { acao: 'simular', turnos: [{ autor: 'cliente', texto: 'oi' }] })).status === 403, 'recepção simulou')
})
await etapa('desconectar e remover: o número sai, a conversa da oficina fica, a particular some', async () => {
  igual((await funcao('gestao', 'atendimento-canal', { acao: 'desconectar', canalId: financeiro })).json.status, 'desconectado', 'desconectar')
  igual((await funcao('gestao', 'atendimento-canal', { acao: 'remover', canalId: financeiro })).json.resultado, 'arquivado', 'número com conversa')
  certo(await conversaDe('5511955550001', financeiro), 'perdeu a conversa')
  igual((await funcao('recepcao', 'atendimento-canal', { acao: 'remover', canalId: pessoal })).json.resultado, 'removido', 'particular')
  igual((await um('select count(*)::int n from atendimento_mensagens where canal_id = $1', [pessoal])).n, 0, 'sobrou conversa particular')
  certo(!(await teste({ acao: 'instancias' })).some((i) => i.nome === inst.pessoal), 'aparelho continuou ligado')
})

console.log(`\n${passos} etapas certas.`)
process.exit(0)
