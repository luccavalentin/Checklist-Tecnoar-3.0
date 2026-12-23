import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Check } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { mensagemErro } from '@/lib/utils'
import { Botao } from '@/componentes/ui/Botao'
import { CabecalhoPainel, Painel } from '@/componentes/ui/Painel'
import { useToast } from '@/componentes/ui/Toast'
import { sosIaResolverDenuncia, type MotivoDenunciaIa } from '@/sos/api'
import { haQuanto } from '@/sos/rotulos'

/**
 * Respostas da Tecno IA que clientes e mecânicos denunciaram no app. Serve
 * para ajustar as instruções da IA, logo acima nesta tela.
 */
const db = supabase as unknown as SupabaseClient
const CHAVE = ['sos', 'ia-denuncias'] as const
const MOTIVO: Record<MotivoDenunciaIa, string> = {
  errada: 'Informação errada',
  perigosa: 'Orientação perigosa',
  ofensiva: 'Conteúdo ofensivo',
  outro: 'Outro motivo',
}

interface Denuncia {
  id: string
  motivo: MotivoDenunciaIa
  resposta: string
  detalhe: string | null
  created_at: string
}

export function DenunciasIA() {
  const qc = useQueryClient()
  const toast = useToast()
  const lista = useQuery({
    queryKey: CHAVE,
    queryFn: async (): Promise<Denuncia[]> => {
      const { data, error } = await db
        .from('sos_ia_denuncias')
        .select('id, motivo, resposta, detalhe, created_at')
        .is('resolvida_em', null)
        .order('created_at', { ascending: false })
        .limit(50)
      if (error) throw error
      return (data ?? []) as Denuncia[]
    },
  })
  const resolver = useMutation({
    mutationFn: sosIaResolverDenuncia,
    onSuccess: () => {
      toast.ok('Denúncia resolvida')
      void qc.invalidateQueries({ queryKey: CHAVE })
    },
    onError: (e) => toast.erro('Não foi possível resolver', mensagemErro(e)),
  })
  const itens = lista.data ?? []

  return (
    <Painel semPadding>
      <CabecalhoPainel titulo={itens.length ? `Respostas denunciadas (${itens.length})` : 'Respostas denunciadas'} />
      {lista.isLoading ? (
        <p className="p-5 text-[13px] text-ink-3">Carregando…</p>
      ) : lista.isError ? (
        <div className="flex flex-wrap items-center gap-3 p-5 text-[13px] text-ink-2">
          <span>Não foi possível carregar as denúncias.</span>
          <Botao tamanho="sm" variante="neutro" onClick={() => void lista.refetch()}>
            Tentar de novo
          </Botao>
        </div>
      ) : itens.length === 0 ? (
        <p className="p-5 text-[13px] text-ink-3">Nenhuma denúncia em aberto.</p>
      ) : (
        <ul className="divide-y divide-line">
          {itens.map((d) => (
            <li key={d.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start">
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-semibold text-ink">
                  {MOTIVO[d.motivo] ?? d.motivo} <span className="ml-1 text-[12px] font-normal text-ink-3">{haQuanto(d.created_at)}</span>
                </p>
                {d.detalhe && <p className="mt-1 text-[13px] leading-relaxed break-words text-ink">{d.detalhe}</p>}
                <blockquote className="mt-2 max-h-40 overflow-y-auto border-l-2 border-line-strong pl-3 text-[13px] leading-relaxed break-words whitespace-pre-line text-ink-2">
                  {d.resposta}
                </blockquote>
              </div>
              <Botao
                tamanho="sm"
                variante="neutro"
                iconeInicio={<Check />}
                carregando={resolver.isPending && resolver.variables === d.id}
                disabled={resolver.isPending}
                onClick={() => resolver.mutate(d.id)}
                className="shrink-0 max-lg:h-11"
              >
                Marcar como resolvida
              </Botao>
            </li>
          ))}
        </ul>
      )}
    </Painel>
  )
}
