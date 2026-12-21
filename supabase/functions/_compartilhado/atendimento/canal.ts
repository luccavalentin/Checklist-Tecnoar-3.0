import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'

/** Linha de `atendimento_canais`, já com o endereço e a chave do servidor Evolution. */
export interface Channel {
  id: string
  nome: string
  tipo: 'equipe' | 'setor' | 'particular'
  dono_id: string | null
  provedor: 'meta' | 'evolution'
  instancia: string
  ia_ativa: boolean
  orientacao: string | null
  arquivado_em: string | null
  status: string
  ajustes: { url?: string; instancia?: string; numero_id?: string; versao?: string }
  segredos: Record<string, string>
  webhook_token: string
}

export type MediaKind = 'image' | 'video' | 'audio' | 'document'

export interface MediaPayload {
  /** URL assinada que o provedor busca no momento do envio */
  url: string
  mime: string
  name: string
  kind: MediaKind
}

/** Mensagem que esta sendo citada (o "responder" do WhatsApp). */
export interface QuotedMessage {
  providerMessageId: string
  chatId: string | null
  fromMe: boolean
  text: string | null
}

export interface OutboundPayload {
  to: string
  type: 'text' | MediaKind
  text: string
  media?: MediaPayload
  quoted?: QuotedMessage
}

/** Reacao de emoji sobre uma mensagem ja entregue. */
export interface ReactionPayload {
  chatId: string | null
  to: string
  providerMessageId: string
  fromMe: boolean
  /** String vazia remove a reacao, igual ao WhatsApp. */
  emoji: string
}

export interface SendResult {
  ok: boolean
  providerMessageId?: string
  error?: string
}

/** Um número, por id ou pelo token do webhook. */
export async function buscarCanal(admin: SupabaseClient, coluna: 'id' | 'webhook_token', valor: string): Promise<Channel | null> {
  const [{ data }, { data: servidor }] = await Promise.all([
    admin.from('atendimento_canais').select('*').eq(coluna, valor).maybeSingle(),
    admin.from('atendimento_servidor').select('url, api_key, webhook_segredo').eq('id', 1).single(),
  ])
  if (!data) return null
  if (data.provedor === 'meta') return data as Channel
  return {
    ...data,
    ajustes: { url: servidor?.url, instancia: data.instancia },
    segredos: { api_key: servidor?.api_key, webhook_segredo: servidor?.webhook_segredo },
  } as Channel
}

/** A resposta sai pelo número em que o cliente escreveu. */
export async function canalDaConversa(admin: SupabaseClient, conversaId: string): Promise<Channel | null> {
  const { data } = await admin.from('atendimento_conversas').select('canal_id').eq('id', conversaId).maybeSingle()
  const canal = data ? await buscarCanal(admin, 'id', data.canal_id) : null
  return canal?.arquivado_em ? null : canal
}

export function sendViaChannel(channel: Channel, payload: OutboundPayload): Promise<SendResult> {
  return channel.provedor === 'meta' ? sendViaMeta(channel, payload) : sendViaEvolution(channel, payload)
}

async function sendViaMeta(channel: Channel, payload: OutboundPayload): Promise<SendResult> {
  const token = channel.segredos?.access_token
  const phoneNumberId = channel.ajustes?.numero_id
  if (!token || !phoneNumberId) {
    return { ok: false, error: 'Credenciais da Meta Cloud API incompletas.' }
  }

  const version = channel.ajustes?.versao || 'v21.0'

  const content = payload.media
    ? metaMediaContent(payload)
    : { type: 'text', text: { preview_url: false, body: payload.text } }

  const response = await fetch(
    `https://graph.facebook.com/${version}/${phoneNumberId}/messages`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: payload.to,
        ...(payload.quoted
          ? { context: { message_id: payload.quoted.providerMessageId } }
          : {}),
        ...content,
      }),
    },
  )

  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    const code = body?.error?.code
    // 131047 / 470: janela de 24 horas encerrada — só modelo aprovado é aceito
    if (code === 131047 || code === 470) {
      return {
        ok: false,
        error:
          'Passaram-se mais de 24 horas desde a última mensagem do cliente. ' +
          'A Meta só aceita modelo (template) aprovado nesse caso.',
      }
    }
    const message = body?.error?.message ?? `Falha HTTP ${response.status} na Meta Cloud API.`
    return { ok: false, error: message }
  }
  return { ok: true, providerMessageId: body?.messages?.[0]?.id }
}

/** Monta o corpo de mídia aceito pela Meta Cloud API. */
function metaMediaContent(payload: OutboundPayload): Record<string, unknown> {
  const media = payload.media!
  const caption = payload.text?.trim() ? payload.text.trim() : undefined
  switch (media.kind) {
    case 'image':
      return { type: 'image', image: { link: media.url, caption } }
    case 'video':
      return { type: 'video', video: { link: media.url, caption } }
    case 'audio':
      // A Meta nao aceita legenda em audio.
      return { type: 'audio', audio: { link: media.url } }
    default:
      return { type: 'document', document: { link: media.url, filename: media.name, caption } }
  }
}

async function sendViaEvolution(channel: Channel, payload: OutboundPayload): Promise<SendResult> {
  const evo = credenciaisEvolution(channel)
  if ('error' in evo) return { ok: false, error: evo.error }
  const { baseUrl, instance, apiKey } = evo

  const { path, body: requestBody } = evolutionRequest(instance, payload)

  const response = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { apikey: apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify(requestBody),
  })

  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    const message = body?.message ?? body?.error ?? `Falha HTTP ${response.status} na Evolution API.`
    return { ok: false, error: typeof message === 'string' ? message : JSON.stringify(message) }
  }
  return { ok: true, providerMessageId: body?.key?.id ?? body?.messageId }
}

/** Rota e corpo da Evolution API conforme o tipo da mensagem. */
function evolutionRequest(
  instance: string,
  payload: OutboundPayload,
): { path: string; body: Record<string, unknown> } {
  const quoted = payload.quoted
    ? {
        quoted: {
          key: {
            id: payload.quoted.providerMessageId,
            remoteJid: payload.quoted.chatId ?? undefined,
            fromMe: payload.quoted.fromMe,
          },
        },
      }
    : {}

  const media = payload.media
  if (!media) {
    return {
      path: `/message/sendText/${instance}`,
      body: { number: payload.to, text: payload.text, ...quoted },
    }
  }

  if (media.kind === 'audio') {
    // Audio vai como mensagem de voz (ptt), igual ao WhatsApp nativo.
    return {
      path: `/message/sendWhatsAppAudio/${instance}`,
      body: { number: payload.to, audio: media.url, ...quoted },
    }
  }

  return {
    path: `/message/sendMedia/${instance}`,
    body: {
      number: payload.to,
      mediatype: media.kind,
      mimetype: media.mime,
      media: media.url,
      fileName: media.name,
      caption: payload.text?.trim() ? payload.text.trim() : undefined,
      ...quoted,
    },
  }
}

/* --------------------------------------------------------------- Reacoes */

/** Entrega a reacao de emoji pelo provedor do canal. */
export async function sendReaction(
  channel: Channel,
  payload: ReactionPayload,
): Promise<SendResult> {
  return channel.provedor === 'meta' ? await reactViaMeta(channel, payload) : await reactViaEvolution(channel, payload)
}

async function reactViaMeta(channel: Channel, payload: ReactionPayload): Promise<SendResult> {
  const token = channel.segredos?.access_token
  const phoneNumberId = channel.ajustes?.numero_id
  if (!token || !phoneNumberId) {
    return { ok: false, error: 'Credenciais da Meta Cloud API incompletas.' }
  }
  const version = channel.ajustes?.versao || 'v21.0'

  const response = await fetch(
    `https://graph.facebook.com/${version}/${phoneNumberId}/messages`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: payload.to,
        type: 'reaction',
        reaction: { message_id: payload.providerMessageId, emoji: payload.emoji },
      }),
    },
  )

  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    return {
      ok: false,
      error: body?.error?.message ?? `Falha HTTP ${response.status} na Meta Cloud API.`,
    }
  }
  return { ok: true, providerMessageId: body?.messages?.[0]?.id }
}

async function reactViaEvolution(
  channel: Channel,
  payload: ReactionPayload,
): Promise<SendResult> {
  const evo = credenciaisEvolution(channel)
  if ('error' in evo) return { ok: false, error: evo.error }
  const { baseUrl, instance, apiKey } = evo

  const response = await fetch(`${baseUrl}/message/sendReaction/${instance}`, {
    method: 'POST',
    headers: { apikey: apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      key: {
        id: payload.providerMessageId,
        remoteJid: payload.chatId ?? `${payload.to}@s.whatsapp.net`,
        fromMe: payload.fromMe,
      },
      reaction: payload.emoji,
    }),
  })

  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    const message = body?.message ?? body?.error ?? `Falha HTTP ${response.status} na Evolution API.`
    return { ok: false, error: typeof message === 'string' ? message : JSON.stringify(message) }
  }
  return { ok: true, providerMessageId: body?.key?.id }
}

/* ------------------------------------------------- Apagar e editar no WhatsApp */

/** Endereco de uma mensagem ja entregue, do jeito que o provedor a identifica. */
export interface MessageKeyPayload {
  chatId: string | null
  to: string
  providerMessageId: string
  fromMe: boolean
}

/**
 * Apaga a mensagem no aparelho do cliente ("apagar para todos").
 *
 * O WhatsApp so aceita isto em mensagem que NOS enviamos e dentro da janela
 * dele. Passado o prazo a propria Evolution recusa — quem decide nao somos nos,
 * e por isso o erro do provedor sobe inteiro para a tela em vez de virar um
 * "nao foi possivel" generico: "a mensagem e antiga demais" e uma explicacao
 * que o atendente entende e aceita.
 */
export async function apagarParaTodos(
  channel: Channel,
  payload: MessageKeyPayload,
): Promise<SendResult> {
  if (channel.provedor === 'meta') {
    // A Cloud API nao tem endpoint de apagar. Nao ha alternativa a oferecer.
    return { ok: false, error: 'A API oficial da Meta não permite apagar mensagens enviadas.' }
  }
  const evo = credenciaisEvolution(channel)
  if ('error' in evo) return { ok: false, error: evo.error }
  const response = await fetch(`${evo.baseUrl}/chat/deleteMessageForEveryone/${evo.instance}`, {
    method: 'DELETE',
    headers: { apikey: evo.apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: payload.providerMessageId,
      remoteJid: payload.chatId ?? `${payload.to}@s.whatsapp.net`,
      fromMe: payload.fromMe,
    }),
  })
  return await resultadoEvolution(response)
}

/**
 * Edita o texto de uma mensagem ja enviada. O WhatsApp permite dentro de ~15
 * minutos; fora disso a Evolution recusa e o motivo sobe para a tela.
 */
export async function editarMensagem(
  channel: Channel,
  payload: MessageKeyPayload & { text: string },
): Promise<SendResult> {
  if (channel.provedor === 'meta') {
    return { ok: false, error: 'A API oficial da Meta não permite editar mensagens enviadas.' }
  }
  const evo = credenciaisEvolution(channel)
  if ('error' in evo) return { ok: false, error: evo.error }
  const response = await fetch(`${evo.baseUrl}/chat/updateMessage/${evo.instance}`, {
    method: 'POST',
    headers: { apikey: evo.apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      number: payload.to,
      text: payload.text,
      key: {
        id: payload.providerMessageId,
        remoteJid: payload.chatId ?? `${payload.to}@s.whatsapp.net`,
        fromMe: payload.fromMe,
      },
    }),
  })
  return await resultadoEvolution(response)
}

/** Endereço, instância e chave da Evolution, ou o motivo de não dar. */
export function credenciaisEvolution(
  channel: Pick<Channel, 'ajustes' | 'segredos'>,
): { baseUrl: string; instance: string; apiKey: string } | { error: string } {
  const baseUrl = channel.ajustes?.url?.replace(/\/+$/, '')
  const instance = channel.ajustes?.instancia
  const apiKey = channel.segredos?.api_key
  if (!baseUrl || !instance || !apiKey) {
    return { error: 'Credenciais da Evolution API incompletas.' }
  }
  return { baseUrl, instance, apiKey }
}

async function resultadoEvolution(response: Response): Promise<SendResult> {
  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    const message = body?.message ?? body?.error ?? `Falha HTTP ${response.status} na Evolution API.`
    return { ok: false, error: typeof message === 'string' ? message : JSON.stringify(message) }
  }
  return { ok: true, providerMessageId: body?.key?.id }
}

/* --------------------------------------------------------------- Presenca */

/**
 * Mostra "digitando..." no WhatsApp do cliente.
 *
 * Faz par com as pausas entre as mensagens: a pausa sozinha e so silencio, e
 * silencio nao parece ninguem digitando — parece sistema lento. Com a presenca,
 * o cliente ve exatamente o que veria de uma pessoa do outro lado.
 *
 * So a Evolution suporta isso hoje. Na API Cloud da Meta nao existe endpoint
 * de presenca para quem envia; ali a pausa vai sozinha, e nao ha o que fazer
 * a respeito. Nunca falha o atendimento por causa disto: e enfeite, e enfeite
 * que nao sai nao pode derrubar a mensagem que importa.
 */
export async function sinalizarDigitando(
  channel: Channel,
  to: string,
  chatId: string | null,
  ligado: boolean,
): Promise<void> {
  if (channel.provedor !== 'evolution') return

  const evo = credenciaisEvolution(channel)
  if ('error' in evo) return
  const { baseUrl, instance, apiKey } = evo

  try {
    await fetch(`${baseUrl}/chat/sendPresence/${instance}`, {
      method: 'POST',
      headers: { apikey: apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        number: chatId ?? to,
        presence: ligado ? 'composing' : 'paused',
        delay: 0,
      }),
    })
  } catch (erro) {
    console.warn('[whatsapp] nao foi possivel sinalizar digitacao', erro)
  }
}

/**
 * Foto de perfil do cliente no WhatsApp.
 *
 * Devolve `undefined` quando nao deu para perguntar (provedor sem suporte,
 * rede fora, credencial faltando) e `null` quando perguntamos e a pessoa nao
 * tem foto ou mantem o perfil restrito. A diferenca importa: `undefined` deve
 * ser tentado de novo mais tarde, `null` nao.
 *
 * A Meta nao expoe foto de perfil de quem escreve para a empresa, entao la
 * isso nunca existe — nao e falha, e limite da plataforma.
 */
export async function buscarFotoPerfil(
  // Pede so o que usa: quem chama no webhook tem a linha do banco, que nao
  // carrega phone_number.
  channel: Pick<Channel, 'provedor' | 'ajustes' | 'segredos'>,
  to: string,
): Promise<string | null | undefined> {
  if (channel.provedor !== 'evolution') return undefined

  const evo = credenciaisEvolution(channel)
  if ('error' in evo) return undefined
  const { baseUrl, instance, apiKey } = evo

  try {
    const resposta = await fetch(`${baseUrl}/chat/fetchProfilePictureUrl/${instance}`, {
      method: 'POST',
      headers: { apikey: apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ number: to }),
    })

    // 404 é a resposta da Evolution para "esse número não tem foto visível".
    if (resposta.status === 404) return null
    if (!resposta.ok) return undefined

    const dados = (await resposta.json()) as { profilePictureUrl?: string | null }
    const url = dados?.profilePictureUrl
    return typeof url === 'string' && url.startsWith('http') ? url : null
  } catch (erro) {
    console.warn('[whatsapp] nao foi possivel buscar a foto de perfil', erro)
    return undefined
  }
}
