/**
 * Envio do aviso para o app instalado pela loja: Firebase (Android) e Apple
 * (iPhone). Sem dependência de fora: só `fetch` e `crypto.subtle`, para o
 * mesmo arquivo rodar na função e no teste (scripts/testes-push/).
 *
 * As credenciais vêm das variáveis da função e nunca saem daqui:
 * - `FCM_CONTA_SERVICO`: o JSON da conta de serviço do Firebase.
 * - `APNS_CHAVE`, `APNS_CHAVE_ID`, `APNS_TIME_ID`: a chave .p8 da Apple.
 * As duas primeiras aceitam o conteúdo puro ou em base64 (arquivo `.env` não
 * guarda quebra de linha). Sem credencial, aquela plataforma só não envia.
 */

export interface AvisoNativo {
  id: string
  titulo: string
  mensagem: string | null
  link: string | null
  criada_em: string
  urgente: boolean
  nao_lidas: number | null
}

/** `removido`: o aparelho não existe mais; a inscrição deve ser apagada. */
export type ResultadoNativo = { ok: true } | { ok: false; removido: boolean; erro: string }

export interface ContaFirebase {
  project_id: string
  client_email: string
  private_key: string
  token_uri: string
}

export interface ChaveApple {
  chave: string
  chaveId: string
  timeId: string
  pacote: string
  servidor: string
}

type Buscar = typeof fetch
type Variaveis = (nome: string) => string | undefined

const PACOTE = 'br.com.tecnoarsistemas.sos'
const DIA_SEG = 60 * 60 * 24

/* ── credenciais ────────────────────────────────────────────────────────── */

function puroOuBase64(valor: string | undefined, comeco: string): string | null {
  const v = valor?.trim()
  if (!v) return null
  if (v.startsWith(comeco)) return v
  try {
    const texto = atob(v.replace(/\s+/g, '')).trim()
    return texto.startsWith(comeco) ? texto : null
  } catch {
    return null
  }
}

export function lerContaFirebase(env: Variaveis): ContaFirebase | null {
  const texto = puroOuBase64(env('FCM_CONTA_SERVICO'), '{')
  if (!texto) return null
  try {
    const c = JSON.parse(texto) as Partial<ContaFirebase>
    if (!c.project_id || !c.client_email || !c.private_key) return null
    return {
      project_id: c.project_id,
      client_email: c.client_email,
      private_key: c.private_key,
      token_uri: c.token_uri || 'https://oauth2.googleapis.com/token',
    }
  } catch {
    return null
  }
}

export function lerChaveApple(env: Variaveis): ChaveApple | null {
  const chave = puroOuBase64(env('APNS_CHAVE'), '-----BEGIN')
  const chaveId = env('APNS_CHAVE_ID')?.trim()
  const timeId = env('APNS_TIME_ID')?.trim()
  if (!chave || !chaveId || !timeId) return null
  return {
    chave,
    chaveId,
    timeId,
    pacote: env('APNS_PACOTE')?.trim() || PACOTE,
    // App instalado pelo Xcode usa o servidor de teste; loja e TestFlight, o de produção.
    servidor: env('APNS_AMBIENTE')?.trim() === 'teste' ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com',
  }
}

/* ── assinatura ─────────────────────────────────────────────────────────── */

function base64url(dado: string | Uint8Array): string {
  const bytes = typeof dado === 'string' ? new TextEncoder().encode(dado) : dado
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function bytesDoPem(pem: string): Uint8Array<ArrayBuffer> {
  const bin = atob(pem.replace(/-----[^-]+-----/g, '').replace(/\\n/g, '').replace(/\s+/g, ''))
  const bytes = new Uint8Array(new ArrayBuffer(bin.length))
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes
}

async function assinarJwt(alg: 'RS256' | 'ES256', pem: string, cabecalho: Record<string, unknown>, corpo: Record<string, unknown>): Promise<string> {
  const importar = alg === 'RS256' ? { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' } : { name: 'ECDSA', namedCurve: 'P-256' }
  const assinar = alg === 'RS256' ? { name: 'RSASSA-PKCS1-v1_5' } : { name: 'ECDSA', hash: 'SHA-256' }
  const chave = await crypto.subtle.importKey('pkcs8', bytesDoPem(pem), importar, false, ['sign'])
  const texto = `${base64url(JSON.stringify({ alg, ...cabecalho }))}.${base64url(JSON.stringify(corpo))}`
  const assinatura = await crypto.subtle.sign(assinar, chave, new TextEncoder().encode(texto))
  return `${texto}.${base64url(new Uint8Array(assinatura))}`
}

/* ── Android (Firebase) ─────────────────────────────────────────────────── */

let acessoGoogle: { conta: string; token: string; expira: number } | null = null

async function tokenGoogle(c: ContaFirebase, buscar: Buscar): Promise<string> {
  const agora = Math.floor(Date.now() / 1000)
  if (acessoGoogle && acessoGoogle.conta === c.client_email && acessoGoogle.expira > agora + 60) return acessoGoogle.token
  const jwt = await assinarJwt('RS256', c.private_key, { typ: 'JWT' }, {
    iss: c.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: c.token_uri,
    iat: agora,
    exp: agora + 3600,
  })
  const r = await buscar(c.token_uri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }).toString(),
  })
  const j = (await r.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null
  if (!r.ok || !j?.access_token) throw new Error(`firebase-acesso-${r.status}`)
  acessoGoogle = { conta: c.client_email, token: j.access_token, expira: agora + (j.expires_in ?? 3600) }
  return j.access_token
}

export async function enviarAndroid(c: ContaFirebase, token: string, a: AvisoNativo, buscar: Buscar = fetch): Promise<ResultadoNativo> {
  const acesso = await tokenGoogle(c, buscar)
  const r = await buscar(`https://fcm.googleapis.com/v1/projects/${c.project_id}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${acesso}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: {
        token,
        notification: { title: a.titulo, body: a.mensagem ?? '' },
        // No Firebase todo valor de `data` é texto.
        data: { id: a.id, titulo: a.titulo, mensagem: a.mensagem ?? '', link: a.link ?? '', criada_em: a.criada_em, urgente: a.urgente ? '1' : '' },
        android: {
          // Alta prioridade acorda o aparelho em repouso: socorro não espera.
          priority: 'HIGH',
          ttl: `${DIA_SEG}s`,
          notification: {
            channel_id: a.urgente ? 'socorro' : 'avisos',
            tag: a.id,
            ...(a.nao_lidas != null ? { notification_count: a.nao_lidas } : {}),
          },
        },
      },
    }),
  })
  if (r.ok) {
    await r.body?.cancel()
    return { ok: true }
  }
  const texto = await r.text().catch(() => '')
  return { ok: false, removido: r.status === 404 && texto.includes('UNREGISTERED'), erro: `android-${r.status}` }
}

/* ── iPhone (Apple) ─────────────────────────────────────────────────────── */

let acessoApple: { chaveId: string; token: string; feitoEm: number } | null = null

/** A Apple recusa token com mais de 1 h e também quem gera um a cada envio. */
async function tokenApple(c: ChaveApple): Promise<string> {
  const agora = Math.floor(Date.now() / 1000)
  if (acessoApple && acessoApple.chaveId === c.chaveId && agora - acessoApple.feitoEm < 45 * 60) return acessoApple.token
  const token = await assinarJwt('ES256', c.chave, { kid: c.chaveId }, { iss: c.timeId, iat: agora })
  acessoApple = { chaveId: c.chaveId, token, feitoEm: agora }
  return token
}

export async function enviarIphone(c: ChaveApple, token: string, a: AvisoNativo, buscar: Buscar = fetch): Promise<ResultadoNativo> {
  const r = await buscar(`${c.servidor}/3/device/${encodeURIComponent(token)}`, {
    method: 'POST',
    headers: {
      authorization: `bearer ${await tokenApple(c)}`,
      'apns-topic': c.pacote,
      'apns-push-type': 'alert',
      'apns-priority': '10',
      'apns-expiration': String(Math.floor(Date.now() / 1000) + DIA_SEG),
      'apns-collapse-id': a.id,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      aps: {
        alert: { title: a.titulo, body: a.mensagem ?? '' },
        sound: 'default',
        ...(a.nao_lidas != null ? { badge: a.nao_lidas } : {}),
      },
      id: a.id,
      titulo: a.titulo,
      mensagem: a.mensagem ?? '',
      link: a.link ?? '',
      criada_em: a.criada_em,
      urgente: a.urgente ? '1' : '',
    }),
  })
  if (r.ok) {
    await r.body?.cancel()
    return { ok: true }
  }
  await r.body?.cancel()
  return { ok: false, removido: r.status === 410, erro: `iphone-${r.status}` }
}
