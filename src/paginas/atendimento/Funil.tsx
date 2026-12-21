import { useState } from 'react'
import { Link } from 'react-router-dom'
import { cn, mensagemErro } from '@/lib/utils'
import { usePermissoes } from '@/permissoes/PermissoesProvider'
import { IconeWhatsApp } from '@/componentes/marca/IconeWhatsApp'
import { Selecao } from '@/componentes/ui/Campo'
import { EstadoCarregando, EstadoErro } from '@/componentes/ui/Estados'
import { rpc, useAcao, useConversas, usePessoas } from './dados'
import { ETAPAS, horaCurta, nomeContato, type Conversa, type Situacao } from './tipos'

/** As conversas abertas por etapa. Arrasta no computador; no toque, a lista "Mover para" faz o mesmo. */
export function Funil({ situacao }: { situacao: Situacao }) {
  const { pode } = usePermissoes()
  const [canal, setCanal] = useState<string | null>(null)
  const [sobre, setSobre] = useState<string | null>(null)
  const lista = useConversas({ fila: 'abertas', canal, busca: '' })
  const pessoas = usePessoas()
  const acao = useAcao()
  const canais = situacao.canais.filter((c) => c.vejo && !c.arquivado)
  const mover = (id: string, etapa: string) => acao.mutate({ fazer: () => rpc('classificar', { p_id: id, p_etapa: etapa }) })
  const atendo = (c: Conversa) => pode('atendimento', 'criar') && Boolean(canais.find((k) => k.id === c.canal_id)?.atendo)

  if (lista.isLoading) return <EstadoCarregando />
  if (!lista.data) return <EstadoErro descricao={mensagemErro(lista.error)} aoTentarNovamente={() => void lista.refetch()} />

  return (
    <div className="flex flex-col gap-4">
      {canais.length > 1 && (
        <div className="w-full sm:max-w-xs">
          <Selecao aria-label="Número" value={canal ?? ''} onChange={(e) => setCanal(e.target.value || null)}>
            <option value="">Todos os números</option>
            {canais.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </Selecao>
        </div>
      )}
      <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-3 sm:snap-none">
        {ETAPAS.map((e) => {
          const dela = lista.data.filter((c) => c.etapa === e.valor)
          return (
            <section
              key={e.valor}
              aria-label={e.rotulo}
              onDragOver={(ev) => {
                ev.preventDefault()
                setSobre(e.valor)
              }}
              onDragLeave={() => setSobre(null)}
              onDrop={(ev) => {
                ev.preventDefault()
                setSobre(null)
                const id = ev.dataTransfer.getData('text/plain')
                if (lista.data.some((c) => c.id === id && c.etapa !== e.valor && atendo(c))) mover(id, e.valor)
              }}
              className={cn(
                'flex max-h-[calc(100dvh-15rem)] min-h-64 w-[84vw] shrink-0 snap-center flex-col rounded-lg border bg-surface-2 sm:w-[270px]',
                sobre === e.valor ? 'border-cyan' : 'border-line',
              )}
            >
              <h2 className="flex items-center justify-between px-3.5 py-3 text-sm font-semibold text-ink">
                {e.rotulo}
                <span className="num font-normal text-ink-3">{dela.length}</span>
              </h2>
              <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2">
                {dela.map((c) => (
                  <li
                    key={c.id}
                    draggable={atendo(c)}
                    onDragStart={(ev) => ev.dataTransfer.setData('text/plain', c.id)}
                    className="rounded-md border border-line bg-surface p-3"
                  >
                    <Link to={`/atendimento?conversa=${c.id}`} draggable={false} className="block">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-sm font-medium text-ink">{nomeContato(c.contato)}</span>
                        <span className="num shrink-0 text-[12.5px] text-ink-3">{horaCurta(c.ultima_mensagem_em ?? c.created_at)}</span>
                      </span>
                      <span className="mt-0.5 line-clamp-2 text-[13.5px] text-ink-3">{c.resumo || c.ultima_mensagem || 'Sem mensagens'}</span>
                      <span className="mt-2 flex items-center gap-1.5 text-[12.5px] text-ink-3">
                        <IconeWhatsApp aria-hidden className="size-3.5 shrink-0" />
                        <span className="truncate">
                          {canais.find((k) => k.id === c.canal_id)?.nome}
                          {c.responsavel_id && `, com ${pessoas.data?.find((p) => p.id === c.responsavel_id)?.nome ?? 'a equipe'}`}
                        </span>
                      </span>
                      {c.prioridade === 'emergencia' && <span className="mt-1 block text-[13px] font-semibold text-accent-ink">Emergência</span>}
                    </Link>
                    {atendo(c) && (
                      <div className="mt-2 lg:hidden">
                        <Selecao aria-label={`Mover ${nomeContato(c.contato)} para`} value={c.etapa} onChange={(ev) => mover(c.id, ev.target.value)}>
                          {ETAPAS.map((x) => <option key={x.valor} value={x.valor}>{x.rotulo}</option>)}
                        </Selecao>
                      </div>
                    )}
                  </li>
                ))}
                {!dela.length && <li className="px-1.5 py-3 text-[13.5px] text-ink-3">Nenhuma conversa</li>}
              </ul>
            </section>
          )
        })}
      </div>
    </div>
  )
}
