import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import { credenciaisEvolution, type Channel } from './canal.ts'
import type { AiProviderRow } from './motor.ts'

/**
 * Áudio e foto viram texto antes de chegarem na IA.
 *
 * Motorista na beira da estrada, de mãos sujas, manda áudio — não digita. E
 * quando o problema é visível, manda foto do freio. Sem esta etapa a IA
 * simplesmente não enxerga nenhuma das duas coisas: a mensagem entra no banco
 * com o arquivo guardado e o texto vazio, some do histórico e o atendimento
 * fica mudo.
 *
 * O resultado é gravado em `transcricao` da própria mensagem, então
 * cada arquivo é lido uma vez só: se a conversa continuar, as respostas
 * seguintes reaproveitam o texto em vez de pagar a leitura de novo.
 */

const BUCKET = 'atendimento'

/** Acima disto o arquivo não é lido: custo e espera não compensam. */
const MAX_BYTES = 12 * 1024 * 1024

/** Leitura de mídia é acessória — não pode segurar a resposta ao cliente. */
const TIMEOUT_MS = 25_000

export interface MediaMessage {
  id: string
  tipo: string
  texto: string | null
  transcricao: string | null
  arquivo: string | null
  arquivo_mime: string | null
}

/** A mensagem tem arquivo que valeria a pena ler e ainda não foi lido. */
export const precisaDeLeitura = (m: MediaMessage) =>
  !m.texto?.trim() && !m.transcricao && Boolean(m.arquivo) && (m.tipo === 'audio' || m.tipo === 'imagem')

function comLimiteDeTempo(): { signal: AbortSignal; cancel: () => void } {
  const controller = new AbortController()
  const id = setTimeout(() => controller.abort(), TIMEOUT_MS)
  return { signal: controller.signal, cancel: () => clearTimeout(id) }
}

function paraBase64(bytes: Uint8Array): string {
  // Em pedaços: `String.fromCharCode(...bytes)` de uma vez estoura a pilha
  // num áudio de poucos megabytes.
  let binario = ''
  const passo = 0x8000
  for (let i = 0; i < bytes.length; i += passo) {
    binario += String.fromCharCode(...bytes.subarray(i, i + passo))
  }
  return btoa(binario)
}

/** Quem consegue ler o quê. Anthropic lê imagem, mas não áudio. */
function sabeLer(provider: AiProviderRow, tipo: 'audio' | 'image'): boolean {
  if (provider.provider === 'gemini') return true
  if (provider.provider === 'openai') return true
  return tipo === 'image'
}

function escolherProvedor(
  provedores: Array<AiProviderRow | null>,
  tipo: 'audio' | 'image',
): AiProviderRow | null {
  for (const p of provedores) {
    if (p?.api_key && sabeLer(p, tipo)) return p
  }
  return null
}

const PROMPT_AUDIO =
  'Transcreva este áudio em português do Brasil, literalmente, sem resumir e sem comentar. ' +
  'Devolva apenas a transcrição. Se não houver fala audível, devolva exatamente: (áudio sem fala)'

const PROMPT_IMAGEM =
  'Você é assistente de uma oficina de freios de caminhão. Descreva objetivamente esta ' +
  'imagem enviada por um cliente, em português do Brasil, em no máximo duas frases. ' +
  'Diga o que aparece (peça, painel, documento, placa, local) e qualquer texto legível. ' +
  'Não faça diagnóstico e não invente o que não dá para ver.'

/**
 * Lê o arquivo de uma mensagem e devolve o texto.
 * Devolve null quando não deu — a conversa segue com o aviso de que veio
 * um arquivo, nunca com um conteúdo inventado.
 */
export async function lerMidia(
  admin: SupabaseClient,
  provedores: Array<AiProviderRow | null>,
  message: MediaMessage,
): Promise<string | null> {
  const tipo = message.tipo === 'audio' ? 'audio' : 'image'
  const provider = escolherProvedor(provedores, tipo)
  if (!provider || !message.arquivo) return null

  try {
    const { data: arquivo, error } = await admin.storage.from(BUCKET).download(message.arquivo)
    if (error || !arquivo) return null

    const bytes = new Uint8Array(await arquivo.arrayBuffer())
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_BYTES) return null

    const mime = (message.arquivo_mime || arquivo.type || '').split(';')[0].trim() ||
      (tipo === 'audio' ? 'audio/ogg' : 'image/jpeg')

    const texto =
      provider.provider === 'gemini'
        ? await lerComGemini(provider, bytes, mime, tipo)
        : provider.provider === 'openai'
          ? await lerComOpenAI(provider, bytes, mime, tipo)
          : await lerComAnthropic(provider, bytes, mime)

    const limpo = texto?.trim()
    if (!limpo || limpo === '(áudio sem fala)') return null
    return limpo.slice(0, 2000)
  } catch (erro) {
    console.error('[ia] falha ao ler midia', erro)
    return null
  }
}

async function lerComGemini(
  provider: AiProviderRow,
  bytes: Uint8Array,
  mime: string,
  tipo: 'audio' | 'image',
): Promise<string | null> {
  const { signal, cancel } = comLimiteDeTempo()
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${provider.model}:generateContent`,
      {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': provider.api_key! },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { text: tipo === 'audio' ? PROMPT_AUDIO : PROMPT_IMAGEM },
                { inlineData: { mimeType: mime, data: paraBase64(bytes) } },
              ],
            },
          ],
          generationConfig: { temperature: 0, maxOutputTokens: 900 },
        }),
      },
    )
    if (!response.ok) {
      console.error('[ia] Gemini recusou a leitura da midia', response.status)
      return null
    }
    const body = await response.json()
    return ((body?.candidates?.[0]?.content?.parts ?? []) as Array<{ text?: string }>)
      .map((p) => p.text ?? '')
      .join('')
  } finally {
    cancel()
  }
}

async function lerComOpenAI(
  provider: AiProviderRow,
  bytes: Uint8Array,
  mime: string,
  tipo: 'audio' | 'image',
): Promise<string | null> {
  const { signal, cancel } = comLimiteDeTempo()
  try {
    // Áudio tem endpoint próprio; o modelo de conversa configurado pela
    // empresa não serve aqui.
    if (tipo === 'audio') {
      const form = new FormData()
      form.append('file', new Blob([bytes as unknown as BlobPart], { type: mime }), 'audio.ogg')
      form.append('model', 'whisper-1')
      form.append('language', 'pt')

      const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
        method: 'POST',
        signal,
        headers: { Authorization: `Bearer ${provider.api_key}` },
        body: form,
      })
      if (!response.ok) {
        console.error('[ia] OpenAI recusou a transcricao', response.status)
        return null
      }
      const body = await response.json()
      return typeof body?.text === 'string' ? body.text : null
    }

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      signal,
      headers: {
        Authorization: `Bearer ${provider.api_key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: provider.model,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: PROMPT_IMAGEM },
              {
                type: 'image_url',
                image_url: { url: `data:${mime};base64,${paraBase64(bytes)}` },
              },
            ],
          },
        ],
        max_completion_tokens: 400,
      }),
    })
    if (!response.ok) {
      console.error('[ia] OpenAI recusou a leitura da imagem', response.status)
      return null
    }
    const body = await response.json()
    return body?.choices?.[0]?.message?.content ?? null
  } finally {
    cancel()
  }
}

async function lerComAnthropic(
  provider: AiProviderRow,
  bytes: Uint8Array,
  mime: string,
): Promise<string | null> {
  const { signal, cancel } = comLimiteDeTempo()
  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal,
      headers: {
        'x-api-key': provider.api_key!,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: provider.model,
        max_tokens: 2000,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'image', source: { type: 'base64', media_type: mime, data: paraBase64(bytes) } },
              { type: 'text', text: PROMPT_IMAGEM },
            ],
          },
        ],
      }),
    })
    if (!response.ok) {
      console.error('[ia] Anthropic recusou a leitura da imagem', response.status)
      return null
    }
    const body = await response.json()
    return ((body?.content ?? []) as Array<{ type: string; text?: string }>)
      .filter((p) => p.type === 'text')
      .map((p) => p.text ?? '')
      .join('\n')
  } finally {
    cancel()
  }
}

/**
 * Lê os arquivos pendentes de um lote de mensagens e grava o texto apurado.
 *
 * Só as mais recentes: histórico antigo não muda a resposta de agora e cada
 * leitura custa tempo e dinheiro. Todas em paralelo — o cliente já está
 * esperando.
 */
export async function lerMidiasPendentes(
  admin: SupabaseClient,
  provedores: Array<AiProviderRow | null>,
  mensagens: MediaMessage[],
  limite = 3,
): Promise<Map<string, string>> {
  const pendentes = mensagens.filter(precisaDeLeitura).slice(-limite)
  const resultado = new Map<string, string>()
  if (pendentes.length === 0) return resultado

  await Promise.all(
    pendentes.map(async (message) => {
      const texto = await lerMidia(admin, provedores, message)
      if (!texto) return
      resultado.set(message.id, texto)

      await admin.from('atendimento_mensagens').update({ transcricao: texto }).eq('id', message.id)
    }),
  )

  return resultado
}

/* ------------------------------------------------ Arquivo que o cliente mandou */

/** O que o provedor informou sobre o anexo, antes de baixarmos o arquivo. */
export interface InboundMediaRef {
  /** Meta: id da mídia na Graph API. Evolution: não usado. */
  mediaId?: string
  mime?: string | null
  name?: string | null
  kind: 'imagem' | 'video' | 'audio' | 'documento' | 'figurinha'
}

export interface StoredMedia {
  path: string
  mime: string
  name: string
}

/** Limite de segurança: arquivos maiores não são baixados. */
const MAX_ENTRADA = 64 * 1024 * 1024

const EXTENSION: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/3gpp': '3gp',
  'video/quicktime': 'mov',
  'audio/ogg': 'ogg',
  'audio/ogg; codecs=opus': 'ogg',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/aac': 'aac',
  'audio/amr': 'amr',
  'audio/wav': 'wav',
  'application/pdf': 'pdf',
}

function extensionFor(mime: string, fallbackName?: string | null): string {
  const clean = mime.split(';')[0].trim().toLowerCase()
  if (EXTENSION[clean]) return EXTENSION[clean]
  const fromName = fallbackName?.includes('.') ? fallbackName.split('.').pop() : null
  if (fromName && /^[a-z0-9]{1,8}$/i.test(fromName)) return fromName.toLowerCase()
  return 'bin'
}

/**
 * Baixa o anexo do provedor e guarda no bucket privado da empresa.
 * Devolve null quando não foi possível — a mensagem é gravada mesmo assim,
 * apenas sem o arquivo, nunca com um link inventado.
 */
export async function storeInboundMedia(
  admin: SupabaseClient,
  channel: Channel,
  conversationId: string,
  providerMessageId: string,
  ref: InboundMediaRef,
): Promise<StoredMedia | null> {
  try {
    const file =
      channel.provedor === 'meta'
        ? await downloadFromMeta(channel, ref)
        : await downloadFromEvolution(channel, providerMessageId)

    if (!file) return null
    if (file.bytes.byteLength === 0 || file.bytes.byteLength > MAX_ENTRADA) return null

    const mime = file.mime || ref.mime || 'application/octet-stream'
    const name = ref.name || file.name || `${ref.kind}.${extensionFor(mime, ref.name)}`
    const path = `${conversationId}/${crypto.randomUUID()}.${extensionFor(mime, name)}`

    const { error } = await admin.storage.from(BUCKET).upload(path, file.bytes, {
      contentType: mime,
      upsert: false,
    })
    if (error) {
      console.error('[webhook] falha ao guardar anexo', error.message)
      return null
    }

    return { path, mime, name }
  } catch (error) {
    console.error('[webhook] erro inesperado ao baixar anexo', error)
    return null
  }
}

interface DownloadedFile {
  bytes: Uint8Array
  mime: string
  name: string | null
}

/** Meta Cloud API: primeiro pega a URL temporária, depois o arquivo. */
async function downloadFromMeta(
  channel: Channel,
  ref: InboundMediaRef,
): Promise<DownloadedFile | null> {
  const token = channel.segredos?.access_token
  if (!token || !ref.mediaId) return null

  const version = channel.ajustes?.versao || 'v21.0'
  const metaResponse = await fetch(`https://graph.facebook.com/${version}/${ref.mediaId}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!metaResponse.ok) {
    console.error('[webhook] Meta recusou os dados do anexo', metaResponse.status)
    return null
  }

  const info = (await metaResponse.json()) as { url?: string; mime_type?: string }
  if (!info.url) return null

  const fileResponse = await fetch(info.url, { headers: { Authorization: `Bearer ${token}` } })
  if (!fileResponse.ok) {
    console.error('[webhook] Meta recusou o download do anexo', fileResponse.status)
    return null
  }

  return {
    bytes: new Uint8Array(await fileResponse.arrayBuffer()),
    mime: info.mime_type ?? fileResponse.headers.get('content-type') ?? '',
    name: null,
  }
}

/** Evolution API: devolve o arquivo em base64 a partir do id da mensagem. */
async function downloadFromEvolution(
  channel: Channel,
  providerMessageId: string,
): Promise<DownloadedFile | null> {
  const evo = credenciaisEvolution(channel)
  if ('error' in evo) return null
  const { baseUrl, instance, apiKey } = evo

  const response = await fetch(`${baseUrl}/chat/getBase64FromMediaMessage/${instance}`, {
    method: 'POST',
    headers: { apikey: apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: { key: { id: providerMessageId } }, convertToMp4: false }),
  })

  if (!response.ok) {
    console.error('[webhook] Evolution recusou o anexo', response.status)
    return null
  }

  const body = (await response.json()) as {
    base64?: string
    mimetype?: string
    fileName?: string
  }
  if (!body.base64) return null

  const binary = atob(body.base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)

  return { bytes, mime: body.mimetype ?? '', name: body.fileName ?? null }
}
