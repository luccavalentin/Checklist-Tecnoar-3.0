import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { mensagemErro } from '@/lib/utils'
import { useToast } from '@/componentes/ui/Toast'
import type { Conversa, Etiqueta, Evento, Mensagem, Pessoa, Setor, Situacao } from './tipos'

/*
 * As tabelas `atendimento_*` são novas e `src/tipos/supabase.ts` é gerado do
 * banco em produção: enquanto a migração não estiver lá, o tipo não as conhece.
 */
export const db = supabase as unknown as SupabaseClient
export const CHAVE = 'atendimento'

/** O módulo existe no código antes de existir no banco: diz isso com todas as letras. */
export class ModuloNaoAtivado extends Error {}

export function conferir<T>(r: { data: T; error: { code?: string; message: string } | null }): T {
  if (r.error) {
    if (/PGRST202|PGRST205|42P01|42883/.test(r.error.code ?? '')) throw new ModuloNaoAtivado('O atendimento ainda não foi ativado no banco de dados.')
    throw new Error(r.error.message)
  }
  return r.data
}

export async function rpc<T = unknown>(nome: string, args: Record<string, unknown> = {}): Promise<T> {
  return conferir(await db.rpc(`atendimento_${nome}`, args)) as T
}

/** Edge function `atendimento-<nome>`. A mensagem de erro dela já vem pronta para a pessoa. */
export async function funcao<T = Record<string, unknown>>(nome: 'canal' | 'ia' | 'mensagens', corpo: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke(`atendimento-${nome}`, { body: corpo })
  if (error) {
    const resposta = (error as { context?: Response }).context
    const b = typeof resposta?.json === 'function' ? await resposta.json().catch(() => null) : null
    throw new Error(b?.erro ?? 'O serviço de atendimento não respondeu. Tente de novo.')
  }
  return data as T
}

export function useSituacao() {
  return useQuery({
    queryKey: [CHAVE, 'situacao'],
    queryFn: () => rpc<Situacao>('situacao'),
    refetchInterval: 60_000,
    retry: (n, e) => !(e instanceof ModuloNaoAtivado) && n < 2,
  })
}

const CAMPOS_CONVERSA =
  'id, numero, canal_id, contato_id, status, prioridade, responsavel_id, ia_ligada, etapa, resumo, nao_lidas, ultima_mensagem_em, ultima_mensagem, ultimo_autor, created_at, contato:atendimento_contatos!inner ( id, telefone, nome, nome_whatsapp, foto_url, cliente_id ), etiquetas:atendimento_conversa_etiquetas ( etiqueta_id )'

export type Fila = 'abertas' | 'minhas' | 'sem_dono' | 'concluidas'

export function useConversas(f: { fila: Fila; canal: string | null; busca: string; eu?: string }) {
  return useQuery({
    queryKey: [CHAVE, 'conversas', f],
    placeholderData: (a: Conversa[] | undefined) => a,
    refetchInterval: 30_000,
    queryFn: async () => {
      let q = db.from('atendimento_conversas').select(CAMPOS_CONVERSA)
      q = f.fila === 'concluidas' ? q.eq('status', 'concluido') : q.neq('status', 'concluido')
      if (f.fila === 'minhas') q = q.eq('responsavel_id', f.eu ?? '')
      if (f.fila === 'sem_dono') q = q.is('responsavel_id', null).neq('status', 'ia')
      if (f.canal) q = q.eq('canal_id', f.canal)
      const t = f.busca.replace(/[,()%*\\]/g, ' ').trim()
      if (t.length >= 2) {
        const digitos = t.replace(/\D/g, '')
        const partes = [`nome.ilike.%${t}%`, `nome_whatsapp.ilike.%${t}%`]
        if (digitos.length >= 3) partes.push(`telefone.ilike.%${digitos}%`)
        q = q.or(partes.join(','), { referencedTable: 'atendimento_contatos' })
      }
      return conferir(await q.order('ultima_mensagem_em', { ascending: false, nullsFirst: false }).limit(200)) as unknown as Conversa[]
    },
  })
}

export function useConversa(id: string | null) {
  return useQuery({
    queryKey: [CHAVE, 'conversa', id],
    enabled: Boolean(id),
    queryFn: async () => conferir(await db.from('atendimento_conversas').select(CAMPOS_CONVERSA).eq('id', id!).maybeSingle()) as unknown as Conversa | null,
  })
}

export function useHistorico(id: string, quantas: number) {
  return useQuery({
    queryKey: [CHAVE, 'historico', id, quantas],
    placeholderData: (a: { mensagens: Mensagem[]; eventos: Evento[] } | undefined) => a,
    refetchInterval: 20_000,
    queryFn: async () => {
      const [m, e] = await Promise.all([
        db.from('atendimento_mensagens').select('*').eq('conversa_id', id).order('sequencia', { ascending: false }).limit(quantas),
        db.from('atendimento_eventos').select('*').eq('conversa_id', id).order('created_at', { ascending: false }).limit(quantas),
      ])
      return { mensagens: (conferir(m) as Mensagem[]).reverse(), eventos: (conferir(e) as Evento[]).reverse() }
    },
  })
}

export const usePessoas = () =>
  useQuery({ queryKey: [CHAVE, 'pessoas'], staleTime: 5 * 60_000, queryFn: () => rpc<Pessoa[]>('pessoas') })
export const useSetores = () =>
  useQuery({ queryKey: [CHAVE, 'setores'], staleTime: 5 * 60_000, queryFn: () => rpc<Setor[]>('setores') })
export const useEtiquetas = () =>
  useQuery({
    queryKey: [CHAVE, 'etiquetas'],
    staleTime: 60_000,
    queryFn: async () => conferir(await db.from('atendimento_etiquetas').select('*').order('nome')) as Etiqueta[],
  })

/** Relê o atendimento quando algo muda no banco. O atraso junta as mudanças de uma mesma ação. */
export function useAoVivo(ativo: boolean) {
  const qc = useQueryClient()
  useEffect(() => {
    if (!ativo) return
    let espera: ReturnType<typeof setTimeout> | undefined
    const reler = () => {
      clearTimeout(espera)
      espera = setTimeout(() => void qc.invalidateQueries({ queryKey: [CHAVE] }), 300)
    }
    let canal = supabase.channel(`atendimento-${crypto.randomUUID()}`)
    for (const table of ['atendimento_conversas', 'atendimento_mensagens', 'atendimento_eventos', 'atendimento_duvidas'])
      canal = canal.on('postgres_changes', { event: '*', schema: 'public', table }, reler)
    canal.subscribe()
    return () => {
      clearTimeout(espera)
      void supabase.removeChannel(canal)
    }
  }, [qc, ativo])
}

/** Uma ação qualquer: executa, avisa o que deu errado e relê o atendimento. */
export function useAcao() {
  const qc = useQueryClient()
  const toast = useToast()
  return useMutation({
    mutationFn: async (a: { fazer: () => Promise<unknown>; feito?: string }) => {
      await a.fazer()
      return a.feito
    },
    onSuccess: (feito) => {
      if (feito) toast.ok(feito)
    },
    onError: (e) => toast.erro('Não foi possível', mensagemErro(e)),
    onSettled: () => void qc.invalidateQueries({ queryKey: [CHAVE] }),
  })
}

/** Conversas esperando alguém da equipe: o número do menu. */
export function useAtendimentosEsperando(ativo: boolean): number {
  const q = useQuery({
    queryKey: [CHAVE, 'esperando'],
    enabled: ativo,
    refetchInterval: 30_000,
    retry: false,
    queryFn: async () => {
      const r = await db.from('atendimento_conversas').select('id', { count: 'exact', head: true }).in('status', ['novo', 'aguardando_humano'])
      return r.error ? 0 : (r.count ?? 0)
    },
  })
  return q.data ?? 0
}
