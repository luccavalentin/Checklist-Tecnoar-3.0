import { useEffect, useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { mensagemErro } from '@/lib/utils'
import { useAuth } from '@/auth/AuthProvider'
import { useToast } from '@/componentes/ui/Toast'
import type { EventoTarefa, Pessoa, Rotina, Setor, Tarefa } from './tipos'

/*
 * As tabelas `tarefas*` são novas e `src/tipos/supabase.ts` é gerado do banco
 * em produção: enquanto a migração não estiver lá, o tipo não as conhece.
 */
const db = supabase as unknown as SupabaseClient
const CHAVE = ['tarefas'] as const

/** O módulo existe no código antes de existir no banco: diz isso com todas as letras. */
export class ModuloNaoAtivado extends Error {}

function falhar(e: { code?: string; message: string }): never {
  if (/PGRST202|PGRST205|42P01|42883/.test(e.code ?? '')) {
    throw new ModuloNaoAtivado('As tarefas da equipe ainda não foram ativadas no banco de dados.')
  }
  throw new Error(e.message)
}

async function rpc<T = void>(nome: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await db.rpc(nome, args)
  if (error) falhar(error)
  return data as T
}

const inicioDoMes = () => {
  const d = new Date()
  // Cobre o mês corrente (painel) e os últimos 7 dias (coluna Concluído).
  return new Date(Math.min(new Date(d.getFullYear(), d.getMonth(), 1).getTime(), Date.now() - 8 * 864e5)).toISOString()
}

async function carregar() {
  const [pessoas, setores, tarefas] = await Promise.all([
    db.rpc('tarefas_pessoas'),
    db.from('tarefas_setores').select('*').order('ordem'),
    db
      .from('tarefas')
      .select('*, vistos:tarefas_vistos ( usuario_id, visto_em ), prorrogacoes:tarefas_prorrogacoes ( * )')
      .or(`status.neq.concluida,concluida_em.gte.${inicioDoMes()}`)
      .order('numero', { ascending: false })
      .limit(1000),
  ])
  for (const r of [pessoas, setores, tarefas]) if (r.error) falhar(r.error)
  return { pessoas: pessoas.data as Pessoa[], setores: setores.data as Setor[], tarefas: tarefas.data as Tarefa[] }
}

/** Quadro inteiro, atualizado ao vivo quando alguém mexe em qualquer atividade. */
export function useTarefas() {
  const { usuario } = useAuth()
  const qc = useQueryClient()
  const consulta = useQuery({
    queryKey: [...CHAVE, 'quadro'],
    queryFn: carregar,
    refetchInterval: 60_000,
    retry: (n, e) => !(e instanceof ModuloNaoAtivado) && n < 2,
  })

  useEffect(() => {
    // Uma ação grava em mais de uma tabela; o atraso junta tudo numa releitura.
    let espera: ReturnType<typeof setTimeout> | undefined
    const reler = () => {
      clearTimeout(espera)
      espera = setTimeout(() => void qc.invalidateQueries({ queryKey: CHAVE }), 250)
    }
    let canal = supabase.channel(`tarefas-${crypto.randomUUID()}`)
    for (const table of ['tarefas', 'tarefas_eventos', 'tarefas_vistos', 'tarefas_prorrogacoes', 'tarefas_setores', 'tarefas_equipe', 'tarefas_rotinas'])
      canal = canal.on('postgres_changes', { event: '*', schema: 'public', table }, reler)
    canal.subscribe()
    return () => {
      clearTimeout(espera)
      void supabase.removeChannel(canal)
    }
  }, [qc])

  return useMemo(() => {
    const d = consulta.data
    const pessoas = new Map((d?.pessoas ?? []).map((p) => [p.id, p]))
    const setores = new Map((d?.setores ?? []).map((s) => [s.id, s]))
    return {
      consulta,
      pessoas: d?.pessoas ?? [],
      setores: d?.setores ?? [],
      tarefas: d?.tarefas ?? [],
      eu: usuario ? pessoas.get(usuario.id) : undefined,
      pessoa: (id: string | null) => (id ? pessoas.get(id) : undefined),
      setor: (id: string | null) => (id ? setores.get(id) : undefined),
    }
  }, [consulta, usuario])
}
export type Quadro = ReturnType<typeof useTarefas>

export function useEventos(tarefaId: string) {
  return useQuery({
    queryKey: [...CHAVE, 'eventos', tarefaId],
    queryFn: async () => {
      const { data, error } = await db.from('tarefas_eventos').select('*').eq('tarefa_id', tarefaId).order('created_at')
      if (error) falhar(error)
      return data as EventoTarefa[]
    },
  })
}

/** Atividade fora do quadro (concluída há mais tempo) aberta por um aviso antigo. */
export function useTarefaAvulsa(id: string | null, noQuadro: boolean) {
  return useQuery({
    queryKey: [...CHAVE, 'avulsa', id],
    enabled: Boolean(id) && !noQuadro,
    queryFn: async () => {
      const { data, error } = await db
        .from('tarefas')
        .select('*, vistos:tarefas_vistos ( usuario_id, visto_em ), prorrogacoes:tarefas_prorrogacoes ( * )')
        .eq('id', id!)
        .maybeSingle()
      if (error) falhar(error)
      return data as Tarefa | null
    },
  })
}

export function useRotinas() {
  return useQuery({
    queryKey: [...CHAVE, 'rotinas'],
    queryFn: async () => {
      const { data, error } = await db.from('tarefas_rotinas').select('*').order('titulo')
      if (error) falhar(error)
      return data as Rotina[]
    },
  })
}

/** Executa uma ação, avisa o resultado e relê o quadro. Devolve se deu certo. */
export function useAgir() {
  const qc = useQueryClient()
  const toast = useToast()
  return async (acao: () => Promise<unknown>, sucesso?: string) => {
    try {
      await acao()
      if (sucesso) toast.ok(sucesso)
      return true
    } catch (e) {
      toast.erro('Não foi possível concluir', mensagemErro(e))
      return false
    } finally {
      await qc.invalidateQueries({ queryKey: CHAVE })
    }
  }
}

export const api = {
  criar: (p: { titulo: string; descricao: string; responsavel: string; prazo: string | null; prioridade: string }) =>
    rpc<string>('tarefas_criar', { p_titulo: p.titulo, p_descricao: p.descricao, p_responsavel: p.responsavel, p_prazo: p.prazo, p_prioridade: p.prioridade }),
  editar: (id: string, p: { titulo: string; descricao: string; responsavel: string; prioridade: string }) =>
    rpc('tarefas_editar', { p_id: id, p_titulo: p.titulo, p_descricao: p.descricao, p_prioridade: p.prioridade, p_responsavel: p.responsavel }),
  mover: (id: string, status: string) => rpc('tarefas_mover', { p_id: id, p_status: status }),
  entregar: (id: string, retorno: string) => rpc('tarefas_entregar', { p_id: id, p_retorno: retorno }),
  concluir: (id: string, texto: string | null = null) => rpc('tarefas_concluir', { p_id: id, p_texto: texto }),
  devolver: (id: string, motivo: string) => rpc('tarefas_devolver', { p_id: id, p_motivo: motivo }),
  comentar: (id: string, texto: string, cobranca: boolean) => rpc('tarefas_comentar', { p_id: id, p_texto: texto, p_cobranca: cobranca }),
  alterarPrazo: (id: string, prazo: string | null, motivo: string) => rpc('tarefas_alterar_prazo', { p_id: id, p_prazo: prazo, p_motivo: motivo }),
  pedirProrrogacao: (id: string, prazo: string, motivo: string) => rpc('tarefas_pedir_prorrogacao', { p_id: id, p_prazo: prazo, p_motivo: motivo }),
  decidirProrrogacao: (id: string, aprovar: boolean, resposta: string | null = null) =>
    rpc('tarefas_decidir_prorrogacao', { p_id: id, p_aprovar: aprovar, p_resposta: resposta }),
  darVisto: (id: string) => rpc('tarefas_dar_visto', { p_id: id }),
  salvarRotina: (r: Omit<Rotina, 'id' | 'setor_id' | 'criado_por' | 'inicio'> & { id: string | null }) =>
    rpc<string>('tarefas_salvar_rotina', {
      p_id: r.id, p_titulo: r.titulo, p_descricao: r.descricao, p_responsavel: r.responsavel_id, p_frequencia: r.frequencia,
      p_dias_semana: r.dias_semana, p_dia_mes: r.dia_mes, p_mes: r.mes, p_prioridade: r.prioridade, p_ativa: r.ativa,
    }),
  salvarSetor: (id: string | null, nome: string, cor: string, ativo = true) =>
    rpc<string>('tarefas_salvar_setor', { p_id: id, p_nome: nome, p_cor: cor, p_ativo: ativo }),
  salvarPessoa: (usuario: string, setor: string | null, lidera: string[]) =>
    rpc('tarefas_salvar_pessoa', { p_usuario: usuario, p_setor: setor, p_lidera: lidera }),
}
