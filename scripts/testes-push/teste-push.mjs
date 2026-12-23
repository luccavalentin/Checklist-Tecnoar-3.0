/**
 * Envio do aviso ao app instalado (supabase/functions/push/nativo.ts).
 *
 * Chaves geradas na hora e rede falsa: confere que a assinatura é válida, que
 * o corpo é o que o Firebase e a Apple esperam e que aparelho que não existe
 * mais é reconhecido. Não prova a entrega: isso exige as credenciais reais.
 */
import assert from 'node:assert/strict'
import { enviarAndroid, enviarIphone, lerChaveApple, lerContaFirebase } from '../../supabase/functions/push/nativo.ts'

const { subtle } = crypto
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
const pem = async (chave) => {
  const b = Buffer.from(await subtle.exportKey('pkcs8', chave)).toString('base64')
  return `-----BEGIN PRIVATE KEY-----\n${b.match(/.{1,64}/g).join('\n')}\n-----END PRIVATE KEY-----\n`
}
const partes = (jwt) => jwt.split('.').map((p) => Buffer.from(p, 'base64url'))
const conferir = (alg, chave, jwt) => {
  const [c, p] = jwt.split('.')
  return subtle.verify(alg, chave, partes(jwt)[2], new TextEncoder().encode(`${c}.${p}`))
}
const json = (corpo, status = 200) => new Response(JSON.stringify(corpo), { status })

const rsa = await subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])
const ec = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
const contaJson = JSON.stringify({ project_id: 'projeto-teste', client_email: 'teste@projeto-teste.local', private_key: await pem(rsa.privateKey) })
const p8 = await pem(ec.privateKey)
const aviso = { id: 'n1', titulo: 'Mecânico a caminho', mensagem: 'Chega em 12 min', link: '/app/chamado/1', criada_em: '2026-12-23T12:00:00Z', urgente: true, nao_lidas: 3 }

await etapa('credencial: pura e em base64 dão o mesmo; ausente ou torta dá nulo', () => {
  const env = (v) => () => v
  const pura = lerContaFirebase(env(contaJson))
  assert.equal(pura.project_id, 'projeto-teste')
  assert.deepEqual(lerContaFirebase(env(Buffer.from(contaJson).toString('base64'))), pura)
  for (const v of [undefined, '', 'qualquer coisa', '{"project_id":"x"}', '{quebrado']) assert.equal(lerContaFirebase(env(v)), null)
  const apple = (extra) => lerChaveApple((n) => ({ APNS_CHAVE: Buffer.from(p8).toString('base64'), APNS_CHAVE_ID: 'CHAVE', APNS_TIME_ID: 'TIME', ...extra })[n])
  assert.equal(apple().servidor, 'https://api.push.apple.com')
  assert.equal(apple({ APNS_AMBIENTE: 'teste' }).servidor, 'https://api.sandbox.push.apple.com')
  assert.equal(apple({ APNS_TIME_ID: '' }), null)
})

await etapa('Android: assina, pega o acesso uma vez e envia no canal certo', async () => {
  const conta = lerContaFirebase(() => contaJson)
  const pedidos = []
  const rede = async (url, op) => {
    pedidos.push({ url: String(url), op })
    return String(url).includes('oauth2') ? json({ access_token: 'acesso', expires_in: 3600 }) : json({ name: 'ok' })
  }
  assert.deepEqual(await enviarAndroid(conta, 'aparelho', aviso, rede), { ok: true })
  assert.deepEqual(await enviarAndroid(conta, 'aparelho', { ...aviso, urgente: false, mensagem: null, link: null, nao_lidas: null }, rede), { ok: true })
  assert.equal(pedidos.filter((p) => p.url.includes('oauth2')).length, 1, 'pediu acesso a cada envio')

  const jwt = new URLSearchParams(pedidos[0].op.body).get('assertion')
  assert.equal(await conferir('RSASSA-PKCS1-v1_5', rsa.publicKey, jwt), true, 'assinatura inválida')
  assert.equal(JSON.parse(partes(jwt)[1]).scope, 'https://www.googleapis.com/auth/firebase.messaging')

  const [m, comum] = [pedidos[1], pedidos[2]].map((p) => JSON.parse(p.op.body).message)
  assert.equal(pedidos[1].url, 'https://fcm.googleapis.com/v1/projects/projeto-teste/messages:send')
  assert.equal(pedidos[1].op.headers.Authorization, 'Bearer acesso')
  assert.equal(m.android.notification.channel_id, 'socorro')
  assert.equal(m.android.priority, 'HIGH')
  assert.equal(comum.android.notification.channel_id, 'avisos')
  for (const x of [m, comum]) for (const [k, v] of Object.entries(x.data)) assert.equal(typeof v, 'string', `data.${k} precisa ser texto`)
})

await etapa('Android: aparelho que não existe é removido; outra falha, não', async () => {
  const conta = lerContaFirebase(() => contaJson)
  const sumiu = await enviarAndroid(conta, 'x', aviso, async () => json({ error: { details: [{ errorCode: 'UNREGISTERED' }] } }, 404))
  assert.deepEqual(sumiu, { ok: false, removido: true, erro: 'android-404' })
  // 404 sem UNREGISTERED é projeto errado: apagar aqui limparia todos os aparelhos.
  assert.equal((await enviarAndroid(conta, 'x', aviso, async () => json({ error: { status: 'NOT_FOUND' } }, 404))).removido, false)
  assert.equal((await enviarAndroid(conta, 'x', aviso, async () => json({}, 503))).removido, false)
})

await etapa('iPhone: assina e envia com os cabeçalhos da Apple', async () => {
  const chave = lerChaveApple((n) => ({ APNS_CHAVE: p8, APNS_CHAVE_ID: 'CHAVE', APNS_TIME_ID: 'TIME' })[n])
  let pedido
  const r = await enviarIphone(chave, 'abc123', aviso, async (url, op) => ((pedido = { url, op }), new Response(null, { status: 200 })))
  assert.deepEqual(r, { ok: true })
  assert.equal(pedido.url, 'https://api.push.apple.com/3/device/abc123')
  assert.equal(pedido.op.headers['apns-topic'], 'br.com.tecnoarsistemas.sos')
  const jwt = pedido.op.headers.authorization.replace('bearer ', '')
  assert.equal(await conferir({ name: 'ECDSA', hash: 'SHA-256' }, ec.publicKey, jwt), true, 'assinatura inválida')
  assert.deepEqual([JSON.parse(partes(jwt)[0]).kid, JSON.parse(partes(jwt)[1]).iss], ['CHAVE', 'TIME'])
  const corpo = JSON.parse(pedido.op.body)
  assert.deepEqual([corpo.aps.alert.title, corpo.aps.badge, corpo.link], ['Mecânico a caminho', 3, '/app/chamado/1'])
})

await etapa('iPhone: 410 remove o aparelho; 400 não', async () => {
  const chave = lerChaveApple((n) => ({ APNS_CHAVE: p8, APNS_CHAVE_ID: 'CHAVE', APNS_TIME_ID: 'TIME' })[n])
  assert.equal((await enviarIphone(chave, 'x', aviso, async () => json({}, 410))).removido, true)
  assert.equal((await enviarIphone(chave, 'x', aviso, async () => json({}, 400))).removido, false)
})

console.log(`\nTUDO CERTO — ${passos} etapas.`)
