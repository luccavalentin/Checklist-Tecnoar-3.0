/**
 * As funções `sos-ia` e `push` inteiras, com banco e rede de mentira.
 *
 * Prova o que as lojas cobram e que só o código da função garante: sem a
 * permissão do cliente nada sai para o provedor de IA; com ela, vão só os
 * dados que a tela disse; o aviso segue para o serviço certo de cada aparelho.
 */
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const RAIZ = fileURLToPath(new URL('../../', import.meta.url))
let passos = 0
async function etapa(nome, fn) {
  try {
    await fn()
    passos++
    console.log('✔', nome)
  } catch (e) {
    console.log('✘', nome, '→', e.message)
    process.exit(1)
  }
}

/** Carrega a função trocando o que só existe no Deno. Devolve quem atende o pedido. */
async function carregar(nome) {
  const { outputFiles } = await build({
    entryPoints: [`${RAIZ}supabase/functions/${nome}/index.ts`],
    bundle: true, write: false, format: 'esm', platform: 'neutral',
    plugins: [{
      name: 'deno-de-mentira',
      setup(b) {
        b.onResolve({ filter: /^(jsr|npm):/ }, (a) => ({ path: a.path, namespace: 'falso' }))
        b.onLoad({ filter: /.*/, namespace: 'falso' }, () => ({
          contents: 'export const createClient = (...a) => globalThis.__banco(...a); export default { generateVAPIDKeys: () => ({}), setVapidDetails() {}, sendNotification: (...a) => globalThis.__web(...a) }',
        }))
      },
    }],
  })
  let atende
  globalThis.Deno = { env: { get: (n) => ambiente[n] }, serve: (f) => (atende = f) }
  await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`)
  return async (corpo, cab = { Authorization: 'Bearer x' }) => {
    const r = await atende(new Request('http://local/', { method: 'POST', headers: cab, body: JSON.stringify(corpo) }))
    return { status: r.status, json: await r.json() }
  }
}

const ambiente = { SUPABASE_URL: 'http://local', SUPABASE_ANON_KEY: 'a', SUPABASE_SERVICE_ROLE_KEY: 's' }
const rpcs = {}
const linhas = {}
const apagadas = []
const usuario = { id: 'u1' }
/** Consulta que aceita qualquer encadeamento e, no fim, devolve as linhas da tabela. */
function consulta(tabela) {
  let apagando = false
  const alvo = {
    then: (ok, erro) => Promise.resolve({ data: linhas[tabela] ?? [], count: 0, error: null }).then(ok, erro),
    maybeSingle: async () => ({ data: (linhas[tabela] ?? [])[0] ?? null }),
    delete: () => ((apagando = true), p),
    eq: (_c, v) => (apagando && apagadas.push(v), p),
  }
  const p = new Proxy(alvo, { get: (t, k) => t[k] ?? (() => p) })
  return p
}
globalThis.__banco = () => ({
  auth: { getUser: async () => ({ data: { user: usuario } }) },
  rpc: async (f) => ({ data: typeof rpcs[f] === 'function' ? rpcs[f]() : (rpcs[f] ?? null) }),
  from: consulta,
})

let rede = []
globalThis.fetch = async (url, op) => {
  rede.push({ url: String(url), corpo: String(op?.body ?? '') })
  if (String(url).includes('oauth2')) return Response.json({ access_token: 'x', expires_in: 3600 })
  if (String(url).includes('fcm.')) return url.includes('projeto') && op.body.includes('codigo-morto') ? Response.json({ e: 'UNREGISTERED' }, { status: 404 }) : Response.json({ name: 'ok' })
  return Response.json({ content: [{ type: 'text', text: 'Pare em local seguro.' }], usage: { input_tokens: 1, output_tokens: 1 } })
}

/* ── sos-ia ─────────────────────────────────────────────────────────────── */
Object.assign(rpcs, {
  sos_ia_credencial: { ativa: true, atendimento: true, kit: true, resumo: true, foto: true, provedor: 'anthropic', modelo: 'modelo', chave: 'chave' },
  sos_meu_papel: { papel: 'cliente' },
  sos_home_cliente: { nome: 'Joana Pereira Lima', veiculo: { placa: 'TST2B34', modelo: 'Truck' } },
  sos_historico_cliente: [],
  sos_ia_permissao: { provedor: 'anthropic', permitida: false },
  sos_detalhe_chamado: {
    chamado: { protocolo: 'SOS-1', descricao: 'perdeu ar', endereco: 'Rua Secreta, 10' },
    veiculo: { placa: 'TST2B34', modelo: 'Truck' }, cliente: { nome: 'Joana Pereira Lima', telefone: '11987654321' }, mensagens: [],
  },
})
const ia = await carregar('sos-ia')
const pergunta = { acao: 'atendimento', mensagens: [{ papel: 'usuario', texto: 'o freio está baixo' }] }

await etapa('IA: sem permissão, a resposta é "sem_permissao" e nada sai para o provedor', async () => {
  const r = await ia(pergunta)
  assert.equal(r.json.status, 'sem_permissao')
  assert.equal(rede.length, 0)
})
await etapa('IA: banco sem resposta sobre a permissão também bloqueia', async () => {
  rpcs.sos_ia_permissao = null
  assert.equal((await ia(pergunta)).json.status, 'sem_permissao')
  assert.equal(rede.length, 0)
})
await etapa('IA: com permissão, responde e manda só o primeiro nome', async () => {
  rpcs.sos_ia_permissao = { provedor: 'anthropic', permitida: true }
  const r = await ia(pergunta)
  assert.equal(r.json.texto, 'Pare em local seguro.')
  assert.equal(rede.length, 1)
  assert.match(rede[0].corpo, /Joana/)
  assert.doesNotMatch(rede[0].corpo, /Pereira/)
})
await etapa('IA do mecânico: placa, endereço, nome e telefone do cliente não vão', async () => {
  rpcs.sos_meu_papel = { papel: 'mecanico' }
  for (const corpo of [{ ...pergunta, perfil: 'tecnico', chamado_id: 'c1' }, { acao: 'resumo', chamado_id: 'c1' }, { acao: 'kit', chamado_id: 'c1' }]) {
    rede = []
    await ia(corpo)
    assert.ok(rede.length >= 1, `${corpo.acao}: não chamou o provedor`)
    assert.match(rede[0].corpo, /perdeu ar/)
    assert.doesNotMatch(rede[0].corpo, /TST2B34|Rua Secreta|Pereira|11987654321/, corpo.acao)
  }
})

/* ── push ───────────────────────────────────────────────────────────────── */
const { privateKey } = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])
const pem = `-----BEGIN PRIVATE KEY-----\n${Buffer.from(await crypto.subtle.exportKey('pkcs8', privateKey)).toString('base64')}\n-----END PRIVATE KEY-----`
Object.assign(rpcs, { push_vapid: { vapid_publica: 'p', vapid_privada: 'p' }, push_segredo: 'segredo' })
linhas.notificacoes = [{ id: 'n1', usuario_id: 'u1', titulo: 'Mecânico a caminho', mensagem: 'x', link: '/app', urgente: true, created_at: '2026-12-23T12:00:00Z' }]
linhas.push_inscricoes = [
  { id: 'web', endpoint: 'https://web', p256dh: 'a', auth: 'b', plataforma: 'web' },
  { id: 'droid', endpoint: 'codigo-bom', plataforma: 'android' },
  { id: 'morto', endpoint: 'codigo-morto', plataforma: 'android' },
  { id: 'iphone', endpoint: 'codigo-ios', plataforma: 'ios' },
]
let web = 0
globalThis.__web = async () => void web++
const push = await carregar('push')
const segredo = { 'x-push-segredo': 'segredo' }

await etapa('push: sem o segredo do banco, recusa', async () => {
  assert.equal((await push({ notificacao_id: 'n1' })).status, 401)
})
await etapa('push: sem credencial das lojas, o navegador recebe e a falta aparece', async () => {
  const r = await push({ notificacao_id: 'n1' }, segredo)
  assert.deepEqual([r.json.enviadas, r.json.falhas.sort()], [1, ['android-sem-credencial', 'android-sem-credencial', 'iphone-sem-credencial']])
  assert.equal(apagadas.length, 0)
})
await etapa('push: com o Firebase, envia ao aparelho e apaga o que não existe mais', async () => {
  ambiente.FCM_CONTA_SERVICO = JSON.stringify({ project_id: 'projeto', client_email: 'a@b', private_key: pem })
  const r = await push({ notificacao_id: 'n1' }, segredo)
  assert.deepEqual(r.json, { enviadas: 2, removidas: 1, falhas: ['iphone-sem-credencial'] })
  assert.deepEqual(apagadas, ['morto'])
  assert.equal(web, 2)
})
await etapa('push: o teste diz a verdade sobre quantos aparelhos recebeu', async () => {
  linhas.push_inscricoes = [{ id: 'iphone', endpoint: 'codigo-ios', plataforma: 'ios' }]
  assert.deepEqual((await push({ acao: 'teste' })).json, { enviadas: 0, falhas: ['iphone-sem-credencial'] })
})

console.log(`\nTUDO CERTO — ${passos} etapas.`)
