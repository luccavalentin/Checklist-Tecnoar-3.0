import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { ehAppNativo } from '@/sos/geoNativo'

/**
 * Avisos no app instalado pela loja (Android e iPhone, via Capacitor).
 *
 * Dentro do app nativo não existem `Notification` nem `PushManager`: quem
 * entrega é o Firebase ou a Apple, para um código do aparelho guardado em
 * `push_inscricoes`. `sistema.ts` decide entre este caminho e o do navegador;
 * as telas não precisam saber em qual estão.
 *
 * O plugin só é carregado dentro do app nativo: o site não baixa nada disso.
 */

/** Avisa as telas que a permissão foi lida ou mudou (no nativo ela é assíncrona). */
export const EVENTO_PERMISSAO = 'tecnoar:permissao-avisos'
/** Aviso que chegou com o app aberto. O conteúdo vai em `detail`. */
export const EVENTO_AVISO = 'tecnoar:aviso-nativo'
/** Aviso tocado na barra do celular. Quem trata chama `consumirToque()`. */
export const EVENTO_TOQUE = 'tecnoar:aviso-tocado'

export interface DadosAvisoNativo {
  id: string
  titulo: string
  mensagem: string | null
  link: string | null
  criada_em: string
  urgente: boolean
}

const db = supabase as unknown as SupabaseClient
const plugin = () => import('@capacitor/push-notifications').then((m) => ({ push: m.PushNotifications }))

function plataforma(): 'android' | 'ios' {
  const cap = (window as { Capacitor?: { getPlatform?: () => string } }).Capacitor
  return cap?.getPlatform?.() === 'ios' ? 'ios' : 'android'
}

/**
 * No Android, pedir o registro sem o `google-services.json` do Firebase dentro
 * do pacote derruba o app. O build confere o arquivo e avisa aqui
 * (vite.app.config.ts); sem ele, os avisos aparecem como indisponíveis.
 */
export function avisosNativosPossiveis(): boolean {
  return ehAppNativo() && (plataforma() === 'ios' || import.meta.env.VITE_AVISOS_ANDROID === '1')
}

let permissao: NotificationPermission = 'default'
let codigo: string | null = null
/** Já gravado no banco para a conta atual. */
let registrado = false
let registrando: Promise<void> | null = null
let toque: DadosAvisoNativo | null = null
let esperando: Array<{ ok: (c: string) => void; falha: (e: Error) => void }> = []
let preparo: Promise<void> | null = null

export const permissaoNativaDeAviso = () => permissao

function guardarPermissao(estado: string) {
  permissao = estado === 'granted' ? 'granted' : estado === 'denied' ? 'denied' : 'default'
  window.dispatchEvent(new Event(EVENTO_PERMISSAO))
}

function ler(dados: unknown, titulo?: string, corpo?: string): DadosAvisoNativo | null {
  const d = (dados ?? {}) as Record<string, unknown>
  const texto = (v: unknown) => (typeof v === 'string' && v ? v : null)
  const id = texto(d.id)
  if (!id) return null
  return {
    id,
    titulo: texto(d.titulo) ?? titulo ?? 'SOS Tecnoar',
    mensagem: texto(d.mensagem) ?? corpo ?? null,
    link: texto(d.link),
    criada_em: texto(d.criada_em) ?? new Date().toISOString(),
    urgente: d.urgente === '1',
  }
}

/** Devolve, uma vez só, o aviso que abriu o app. */
export function consumirToque(): DadosAvisoNativo | null {
  const t = toque
  toque = null
  return t
}

async function relerPermissao() {
  const { push } = await plugin()
  guardarPermissao((await push.checkPermissions()).receive)
}

/** Liga os ouvintes e lê a permissão. Chamado uma vez, na abertura do app. */
export function prepararAvisosNativos(): Promise<void> {
  if (!avisosNativosPossiveis()) return Promise.resolve()
  preparo ??= (async () => {
    const { push } = await plugin()
    await push.addListener('registration', ({ value }) => {
      codigo = value
      esperando.forEach((e) => e.ok(value))
      esperando = []
    })
    await push.addListener('registrationError', ({ error }) => {
      esperando.forEach((e) => e.falha(new Error(error)))
      esperando = []
    })
    await push.addListener('pushNotificationReceived', (n) => {
      const detail = ler(n.data, n.title, n.body)
      if (detail) window.dispatchEvent(new CustomEvent(EVENTO_AVISO, { detail }))
    })
    await push.addListener('pushNotificationActionPerformed', ({ notification: n }) => {
      toque = ler(n.data, n.title, n.body)
      if (toque) window.dispatchEvent(new Event(EVENTO_TOQUE))
    })
    if (plataforma() === 'android') {
      // Dois canais: a pessoa pode calar os lembretes sem calar o socorro.
      await push.createChannel({ id: 'socorro', name: 'Socorro em andamento', description: 'Chamado novo, mecânico a caminho e mudanças no atendimento', importance: 5, visibility: 1, vibration: true })
      await push.createChannel({ id: 'avisos', name: 'Outros avisos', description: 'Mensagens, orçamentos e lembretes de revisão', importance: 4, visibility: 1, vibration: true })
    }
    // Liberou nas configurações do celular e voltou: relê.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void relerPermissao().catch(() => {})
    })
    await relerPermissao()
  })()
  return preparo
}

export async function pedirPermissaoNativa(): Promise<NotificationPermission> {
  await prepararAvisosNativos()
  const { push } = await plugin()
  guardarPermissao((await push.requestPermissions()).receive)
  return permissao
}

/**
 * Pede o código do aparelho e liga à conta logada. Pode ser chamada à vontade:
 * depois de dar certo não faz mais nada até a pessoa sair da conta.
 */
export function inscreverAparelhoNativo(): Promise<void> {
  if (registrado) return Promise.resolve()
  registrando ??= registrar().finally(() => (registrando = null))
  return registrando
}

async function registrar(): Promise<void> {
  await prepararAvisosNativos()
  if (permissao !== 'granted') return
  const { push } = await plugin()
  const recebido = await new Promise<string>((ok, falha) => {
    const relogio = window.setTimeout(() => falha(new Error('O celular não respondeu ao registro de avisos.')), 20_000)
    esperando.push({
      ok: (c) => (window.clearTimeout(relogio), ok(c)),
      falha: (e) => (window.clearTimeout(relogio), falha(e)),
    })
    push.register().catch((e: Error) => falha(e))
  })
  const { error } = await db.rpc('push_registrar_aparelho', {
    p_token: recebido,
    p_plataforma: plataforma(),
    p_agente: navigator.userAgent.slice(0, 200),
  })
  if (error) throw error
  registrado = true
}

/**
 * Ao sair da conta: o celular não recebe mais os avisos dela. Tira do banco e
 * também cancela no aparelho, para valer mesmo sem internet. Nunca segura a
 * saída por mais de 4 segundos.
 */
export async function esquecerAparelhoNativo(): Promise<void> {
  if (!avisosNativosPossiveis()) return
  const atual = codigo
  codigo = null
  registrado = false
  const tarefa = (async () => {
    if (atual) await db.rpc('push_esquecer_aparelho', { p_token: atual }).then(undefined, () => {})
    const { push } = await plugin()
    await push.unregister().catch(() => {})
  })().catch(() => {})
  await Promise.race([tarefa, new Promise((ok) => window.setTimeout(ok, 4000))])
}

/** Aviso de teste pelo servidor: prova o caminho inteiro, não só a permissão. */
export async function testarAvisoNativo(): Promise<boolean> {
  const { data, error } = await supabase.functions.invoke<{ enviadas?: number }>('push', { body: { acao: 'teste' } })
  return !error && (data?.enviadas ?? 0) > 0
}
