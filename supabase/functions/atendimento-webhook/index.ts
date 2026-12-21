import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import { buscarCanal, buscarFotoPerfil, type Channel } from '../_compartilhado/atendimento/canal.ts'
import { chamarIa, conferir, CORS, emSegundoPlano, json, servico } from '../_compartilhado/atendimento/http.ts'
import { storeInboundMedia, type InboundMediaRef } from '../_compartilhado/atendimento/midia.ts'

/**
 * Entrada do WhatsApp.
 *
 *   /atendimento-webhook/evolution/<token>
 *   /atendimento-webhook/meta/<token>
 *
 * Publicada SEM verificação de JWT: quem chama é o provedor. O token na URL diz
 * qual dos números recebeu; a Meta ainda assina o corpo, e a Evolution manda no
 * cabeçalho o segredo que demos a ela ao ligar o número.
 */

type StatusEntrega = 'enviada' | 'entregue' | 'lida' | 'falhou'

interface Conteudo {
  tipo: string
  texto: string | null
  midia?: InboundMediaRef
  local?: { lat: number; lng: number; nome: string | null; endereco: string | null } | null
}

interface Entrada extends Conteudo {
  id: string
  telefone: string
  nome: string | null
  chat: string
  citada: string | null
  /** Escrita no próprio aparelho do número. */
  nossa?: boolean
}

// deno-lint-ignore no-explicit-any
type Json = any

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const url = new URL(req.url)
  const [provedor, token] = url.pathname.split('/').filter(Boolean).slice(-2)
  const admin = servico()
  const canal = await buscarCanal(admin, 'webhook_token', token ?? '')
  if (!canal || canal.provedor !== provedor) return new Response('not found', { status: 404 })

  if (req.method === 'GET') {
    // Verificação que a Meta faz ao cadastrar o endereço.
    const esperado = canal.segredos.verify_token
    if (provedor === 'meta' && esperado && iguais(url.searchParams.get('hub.verify_token') ?? '', esperado))
      return new Response(url.searchParams.get('hub.challenge') ?? '')
    return new Response('forbidden', { status: 403 })
  }
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405 })

  const bruto = await req.text()
  const autentica = provedor === 'meta'
    ? await assinaturaConfere(req, bruto, canal.segredos.app_secret)
    : Boolean(canal.segredos.webhook_segredo) && iguais(req.headers.get('apikey') ?? '', canal.segredos.webhook_segredo)
  if (!autentica) return new Response('invalid signature', { status: 401 })

  // Número já desligado daqui: aceita e ignora, para o provedor não insistir.
  if (canal.arquivado_em) return json({ recebido: true, ignorado: 'numero_desligado' })

  let corpo: Json
  try {
    corpo = JSON.parse(bruto)
  } catch {
    return json({ erro: 'Corpo inválido.' }, 400)
  }
  try {
    await (provedor === 'meta' ? daMeta(admin, canal, corpo) : daEvolution(admin, canal, corpo))
  } catch (erro) {
    // 500 faz o provedor entregar de novo; o controle de repetição cuida do resto.
    console.error('[atendimento-webhook]', erro)
    return json({ erro: 'Falha ao gravar.' }, 500)
  }
  return json({ recebido: true })
})

/** Compara sem entregar, pelo tempo, quantos caracteres bateram. */
function iguais(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diferenca = 0
  for (let i = 0; i < a.length; i++) diferenca |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diferenca === 0
}

async function assinaturaConfere(req: Request, corpo: string, segredo?: string): Promise<boolean> {
  // Sem o app secret não há como saber quem mandou: recusa em vez de confiar.
  if (!segredo) return false
  const chave = await crypto.subtle.importKey('raw', new TextEncoder().encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const assinado = new Uint8Array(await crypto.subtle.sign('HMAC', chave, new TextEncoder().encode(corpo)))
  return iguais(req.headers.get('x-hub-signature-256') ?? '', 'sha256=' + [...assinado].map((b) => b.toString(16).padStart(2, '0')).join(''))
}

/* --------------------------------------------------------------- entrada */

async function receber(admin: SupabaseClient, canal: Channel, e: Entrada): Promise<void> {
  // Mandada pela tela ou pela IA, volta como eco; do celular da oficina, é nova.
  if (e.nossa ? await jaRegistrada(admin, canal, e) : await registrada(admin, canal, e.id)) return

  const r = conferir(await admin.rpc('atendimento_receber', {
    p_canal: canal.id, p_telefone: e.telefone, p_nome: e.nome, p_nossa: e.nossa ?? false,
  })) as { conversa_id: string; contato_id: string; ia_ligada: boolean } | null
  if (!r) return

  // Se o arquivo não baixar, a mensagem entra sem ele, nunca com link inventado.
  const [arquivo, { data: citada }] = await Promise.all([
    e.midia ? storeInboundMedia(admin, canal, r.conversa_id, e.id, e.midia) : null,
    e.citada ? admin.from('atendimento_mensagens').select('id').eq('canal_id', canal.id).eq('provedor_id', e.citada).maybeSingle() : { data: null },
  ])

  const { error } = await admin.from('atendimento_mensagens').insert({
    conversa_id: r.conversa_id, ...(e.nossa ? { direcao: 'saida', autor: 'equipe' } : { direcao: 'entrada', autor: 'cliente' }), tipo: e.tipo, texto: e.texto,
    arquivo: arquivo?.path ?? null, arquivo_mime: arquivo?.mime ?? null, arquivo_nome: arquivo?.name ?? null,
    local: e.local ?? null, responde_a: citada?.id ?? null, status: e.nossa ? 'enviada' : 'entregue',
    provedor: canal.provedor, provedor_id: e.id, provedor_chat: e.chat,
  })
  if (error?.code === '23505') return
  if (error) throw new Error(error.message)

  await admin.from('atendimento_canais').update({ ultima_entrada: new Date().toISOString(), status: 'conectado', ultimo_erro: null }).eq('id', canal.id)
  await emSegundoPlano(Promise.all([
    r.ia_ligada && !e.nossa ? chamarIa(r.conversa_id) : null,
    atualizarFoto(admin, canal, r.contato_id, e.telefone),
  ]))
}

const registrada = async (admin: SupabaseClient, canal: Channel, id: string) =>
  Boolean((await admin.from('atendimento_mensagens').select('id').eq('canal_id', canal.id).eq('provedor_id', id).maybeSingle()).data)

/**
 * O eco pode chegar antes de gravarmos o id que o WhatsApp devolveu. Enquanto
 * houver envio em curso neste número, espera; sem nenhum, foi digitada no celular.
 */
async function jaRegistrada(admin: SupabaseClient, canal: Channel, e: Entrada): Promise<boolean> {
  // Aviso ao plantão sai por aqui e não é conversa.
  const { data: plantao } = await admin.from('atendimento_plantao').select('telefone')
  if (plantao?.some((p) => String(p.telefone).replace(/\D/g, '').slice(-8) === e.telefone.slice(-8))) return true
  for (let i = 0; i < 8; i++) {
    if (await registrada(admin, canal, e.id)) return true
    const { count } = await admin.from('atendimento_mensagens').select('id', { count: 'exact', head: true })
      .eq('canal_id', canal.id).eq('status', 'enviando').gte('created_at', new Date(Date.now() - 60_000).toISOString())
    if (!count) return await registrada(admin, canal, e.id)
    await new Promise((r) => setTimeout(r, 1_000))
  }
  return false
}

/** Pergunta a foto no máximo uma vez por semana; ela muda pouco e a Evolution limita. */
async function atualizarFoto(admin: SupabaseClient, canal: Channel, contatoId: string, telefone: string) {
  const { data } = await admin.from('atendimento_contatos').select('foto_conferida_em').eq('id', contatoId).single()
  if (data?.foto_conferida_em && Date.now() - Date.parse(data.foto_conferida_em) < 7 * 86_400_000) return
  const foto = await buscarFotoPerfil(canal, telefone)
  // undefined = não deu para perguntar; tenta na próxima mensagem.
  if (foto !== undefined)
    await admin.from('atendimento_contatos').update({ foto_url: foto, foto_conferida_em: new Date().toISOString() }).eq('id', contatoId)
}

const reagir = (admin: SupabaseClient, canal: Channel, alvo: string, emoji: string, nossa = false) =>
  admin.from('atendimento_mensagens').update({ [nossa ? 'reacao_equipe' : 'reacao_cliente']: emoji.trim() || null })
    .eq('canal_id', canal.id).eq('provedor_id', alvo)

const ANTERIORES: Record<StatusEntrega, string[]> = {
  enviada: ['enviando'],
  entregue: ['enviando', 'enviada'],
  lida: ['enviando', 'enviada', 'entregue'],
  falhou: ['enviando', 'enviada'],
}

/** Os avisos chegam fora de ordem: só anda para a frente. */
const situar = (admin: SupabaseClient, canal: Channel, id: string, status: StatusEntrega, erro: string | null) =>
  admin.from('atendimento_mensagens').update({ status, ...(status === 'falhou' ? { erro: erro ?? 'O WhatsApp recusou a mensagem.' } : {}) })
    .eq('canal_id', canal.id).eq('provedor_id', id).eq('direcao', 'saida').in('status', ANTERIORES[status])

const local = (lat: unknown, lng: unknown, nome?: string, endereco?: string): Conteudo['local'] =>
  Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))
    ? { lat: Number(lat), lng: Number(lng), nome: nome?.trim() || null, endereco: endereco?.trim() || null }
    : null

/* ------------------------------------------------------------- Evolution */

const STATUS_EVOLUTION: Record<string, StatusEntrega> = {
  SERVER_ACK: 'enviada', DELIVERY_ACK: 'entregue', READ: 'lida', PLAYED: 'lida', ERROR: 'falhou',
}

async function daEvolution(admin: SupabaseClient, canal: Channel, corpo: Json) {
  const evento = String(corpo.event ?? '').toLowerCase().replace('_', '.')
  const itens: Json[] = Array.isArray(corpo.data) ? corpo.data : [corpo.data]

  if (evento === 'messages.update') {
    for (const i of itens) {
      const status = STATUS_EVOLUTION[String(i?.status ?? i?.update?.status ?? '').toUpperCase()]
      const id = i?.key?.id ?? i?.keyId
      if (id && status) await situar(admin, canal, id, status, null)
    }
    return
  }
  if (evento !== 'messages.upsert') return

  for (const i of itens) {
    if (!i?.key?.id) continue
    const nossa = i.key.fromMe === true
    const chat = String(i.key.remoteJid ?? '')
    if (chat.endsWith('@g.us') || chat.endsWith('@newsletter') || chat.endsWith('@broadcast')) continue
    // Conta com número oculto: o telefone vem ao lado, não no endereço.
    const comNumero = chat.endsWith('@lid') ? String(i.key.remoteJidAlt ?? i.key.senderPn ?? '') : chat
    const telefone = comNumero.split('@')[0].split(':')[0]
    if (!/^\d{8,20}$/.test(telefone)) {
      console.warn('[atendimento-webhook] mensagem sem telefone reconhecível')
      continue
    }
    const m = desembrulhar(i.message)
    if (m.reactionMessage?.key?.id) {
      await reagir(admin, canal, m.reactionMessage.key.id, m.reactionMessage.text ?? '', nossa)
      continue
    }
    const conteudo = conteudoEvolution(m)
    if (!conteudo) continue
    const contexto = Object.values(m).map((v: Json) => v?.contextInfo?.stanzaId).find(Boolean) ?? i.contextInfo?.stanzaId ?? null
    await receber(admin, canal, { ...conteudo, id: i.key.id, telefone, nome: nossa ? null : (i.pushName ?? null), chat, citada: contexto, nossa })
  }
}

/** Mensagem temporária, de visualização única e documento com legenda vêm embrulhados. */
function desembrulhar(m: Json): Json {
  const dentro = m?.ephemeralMessage?.message ?? m?.viewOnceMessage?.message ?? m?.viewOnceMessageV2?.message ?? m?.documentWithCaptionMessage?.message
  return dentro ? desembrulhar(dentro) : (m ?? {})
}

function conteudoEvolution(m: Json): Conteudo | null {
  const texto = m.conversation ?? m.extendedTextMessage?.text ?? m.buttonsResponseMessage?.selectedDisplayText ?? m.listResponseMessage?.title
  if (texto) return { tipo: 'texto', texto }
  if (m.imageMessage) return { tipo: 'imagem', texto: m.imageMessage.caption || null, midia: { kind: 'imagem', mime: m.imageMessage.mimetype } }
  if (m.videoMessage) return { tipo: 'video', texto: m.videoMessage.caption || null, midia: { kind: 'video', mime: m.videoMessage.mimetype } }
  if (m.audioMessage) return { tipo: 'audio', texto: null, midia: { kind: 'audio', mime: m.audioMessage.mimetype } }
  if (m.documentMessage)
    return { tipo: 'documento', texto: m.documentMessage.caption || null, midia: { kind: 'documento', mime: m.documentMessage.mimetype, name: m.documentMessage.fileName } }
  if (m.stickerMessage) return { tipo: 'figurinha', texto: null, midia: { kind: 'figurinha', mime: m.stickerMessage.mimetype } }
  const l = m.locationMessage ?? m.liveLocationMessage
  if (l) return { tipo: 'localizacao', texto: [l.name, l.address ?? l.caption].filter(Boolean).join(' - ') || null, local: local(l.degreesLatitude, l.degreesLongitude, l.name, l.address) }
  if (m.contactMessage) return { tipo: 'contato', texto: m.contactMessage.displayName ?? null }
  // Aviso interno do WhatsApp (edição, chave, enquete): não é conversa.
  return null
}

/* ------------------------------------------------------------------ Meta */

const STATUS_META: Record<string, StatusEntrega> = { sent: 'enviada', delivered: 'entregue', read: 'lida', failed: 'falhou' }

async function daMeta(admin: SupabaseClient, canal: Channel, corpo: Json) {
  for (const mudanca of (corpo.entry ?? []).flatMap((e: Json) => e.changes ?? [])) {
    const v = mudanca.value ?? {}
    // O mesmo app pode receber por mais de um número.
    if (v.metadata?.phone_number_id && canal.ajustes.numero_id && v.metadata.phone_number_id !== canal.ajustes.numero_id) continue
    for (const m of v.messages ?? []) {
      if (m.type === 'reaction') {
        if (m.reaction?.message_id) await reagir(admin, canal, m.reaction.message_id, m.reaction.emoji ?? '')
        continue
      }
      const conteudo = conteudoMeta(m)
      if (!conteudo) continue
      const nome = (v.contacts ?? []).find((c: Json) => c.wa_id === m.from)?.profile?.name ?? null
      await receber(admin, canal, { ...conteudo, id: m.id, telefone: m.from, nome, chat: m.from, citada: m.context?.id ?? null })
    }
    for (const s of v.statuses ?? [])
      if (STATUS_META[s.status]) await situar(admin, canal, s.id, STATUS_META[s.status], s.errors?.[0]?.title ?? s.errors?.[0]?.message ?? null)
  }
}

function conteudoMeta(m: Json): Conteudo | null {
  const midia = (tipo: InboundMediaRef['kind'], x: Json): Conteudo => ({
    tipo, texto: x?.caption || null, midia: { kind: tipo, mediaId: x?.id, mime: x?.mime_type, name: x?.filename },
  })
  switch (m.type) {
    case 'text': return { tipo: 'texto', texto: m.text?.body ?? null }
    case 'button': return { tipo: 'texto', texto: m.button?.text ?? null }
    case 'interactive': return { tipo: 'texto', texto: m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? null }
    case 'image': return midia('imagem', m.image)
    case 'audio': return midia('audio', m.audio)
    case 'video': return midia('video', m.video)
    case 'document': return midia('documento', m.document)
    case 'sticker': return midia('figurinha', m.sticker)
    case 'location': {
      const l = m.location
      return { tipo: 'localizacao', texto: [l?.name, l?.address].filter(Boolean).join(' - ') || null, local: local(l?.latitude, l?.longitude, l?.name, l?.address) }
    }
    case 'contacts': return { tipo: 'contato', texto: m.contacts?.[0]?.name?.formatted_name ?? null }
    default: return null
  }
}
