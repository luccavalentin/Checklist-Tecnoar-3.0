import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2'

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
}

export function json(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
}

/** Erro com mensagem que a tela pode mostrar. */
export class Recusa extends Error {
  constructor(mensagem: string, readonly status = 400) {
    super(mensagem)
  }
}

export const servico = (): SupabaseClient =>
  createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

/**
 * Endereço do sistema visto de fora. Com o banco no nosso servidor, SUPABASE_URL
 * é um nome interno que o WhatsApp não alcança.
 */
export const enderecoPublico = () => Deno.env.get('SUPABASE_PUBLIC_URL') || Deno.env.get('SUPABASE_URL')!

/** Chamada de uma função nossa para outra, com a chave de serviço. */
export const ehInterna = (req: Request) =>
  req.headers.get('Authorization') === `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`

export interface Pessoa {
  id: string
  /** Cliente com a sessão de quem chamou: RLS e `auth.uid()` valem. */
  banco: SupabaseClient
}

export type Acao = 'visualizar' | 'criar' | 'aprovar' | 'configurar'

export async function pode(pessoa: Pessoa, acao: Acao): Promise<boolean> {
  const { data } = await pessoa.banco.rpc('tem_permissao', { p_recurso: 'atendimento', p_acao: acao })
  return data === true
}

export async function exigir(req: Request, acao: Acao): Promise<Pessoa> {
  const autorizacao = req.headers.get('Authorization') ?? ''
  const banco = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: autorizacao } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data } = await banco.auth.getUser(autorizacao.replace(/^Bearer /, ''))
  if (!data.user) throw new Recusa('Sua sessão terminou. Entre de novo.', 401)
  const pessoa = { id: data.user.id, banco }
  if (!(await pode(pessoa, acao))) throw new Recusa('Seu perfil não permite esta ação no atendimento.', 403)
  return pessoa
}

/** CORS, corpo e erros iguais em todas as funções do atendimento. */
export function atender(tratar: (corpo: Record<string, unknown>, req: Request) => Promise<unknown>) {
  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
    if (req.method !== 'POST') return json({ erro: 'Método não permitido.' }, 405)
    try {
      return json(await tratar(await req.json(), req))
    } catch (erro) {
      if (erro instanceof Recusa) return json({ erro: erro.message }, erro.status)
      if (erro instanceof SyntaxError) return json({ erro: 'Corpo inválido.' }, 400)
      console.error('[atendimento]', erro)
      return json({ erro: 'Não foi possível concluir agora. Tente de novo.' }, 500)
    }
  })
}

/** Lança o erro do PostgREST com a mensagem que o banco escreveu para a tela. */
export function conferir<T>(r: { data: T; error: { message: string; code?: string } | null }): T {
  if (r.error) {
    if (r.error.code === 'P0001') throw new Recusa(r.error.message)
    throw new Error(r.error.message)
  }
  return r.data
}

/** Segue depois da resposta quando a plataforma permite; senão espera. */
export async function emSegundoPlano(tarefa: Promise<unknown>): Promise<void> {
  const segura = tarefa.catch((erro) => console.error('[atendimento] em segundo plano', erro))
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil: (p: Promise<unknown>) => void } }).EdgeRuntime
  if (runtime?.waitUntil) runtime.waitUntil(segura)
  else await segura
}

export const chamarIa = (conversaId: string) =>
  fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/atendimento-ia`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ acao: 'responder', conversaId }),
  }).then((r) => r.body?.cancel())

/** Aviso no sino. Sem conversa e com `configurar`, vai para quem cuida da integração; com `usuario`, só para ele. */
export async function avisar(
  admin: SupabaseClient, conversa: string | null, titulo: string, mensagem: string, acao: Acao = 'criar', usuario: string | null = null,
) {
  const { error } = await admin.rpc('atendimento_avisar', {
    p_conversa: conversa, p_titulo: titulo, p_mensagem: mensagem, p_acao: acao, p_usuario: usuario,
  })
  if (error) console.error('[atendimento] aviso não gravado', error.message)
}
