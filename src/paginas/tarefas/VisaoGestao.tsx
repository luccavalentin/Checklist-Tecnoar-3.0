import type { ReactNode } from 'react'
import { cn, primeiroNome, tempoRelativo } from '@/lib/utils'
import { Botao } from '@/componentes/ui/Botao'
import { GradeMetricas, Metrica } from '@/componentes/ui/Metrica'
import { Painel } from '@/componentes/ui/Painel'
import { api, useAgir, type Quadro } from './dados'
import { Avatar, EtiquetaSetor } from './comum'
import * as R from './regras'
import type { Tarefa } from './tipos'

/** O que está atrasado, parado ou esperando decisão. Líder vê só os setores dele. */
export function VisaoGestao({ quadro, abrir }: { quadro: Quadro; abrir: (id: string) => void }) {
  const agir = useAgir()
  const eu = quadro.eu!
  const tarefas = quadro.tarefas.filter((t) => R.gere(eu, t.setor_id))
  const abertas = tarefas.filter((t) => t.status !== 'concluida')
  const vencida = (t: Tarefa) => R.situacaoPrazo(t) === 'vencida'
  const paradas = abertas.filter(R.estaParada).sort((a, b) => R.diasParada(b) - R.diasParada(a))
  const pedidos = abertas.flatMap((t) => R.pendente(t) ?? []).sort((a, b) => a.created_at.localeCompare(b.created_at))
  const agora = new Date()
  const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1).getTime()
  const feitas = tarefas.filter((t) => t.concluida_em && t.status === 'concluida' && Date.parse(t.concluida_em) >= inicioMes)
  const pontualidade = R.noPrazo(feitas)

  const equipe = quadro.pessoas
    .map((p) => {
      const minhas = abertas.filter((t) => t.responsavel_id === p.id)
      const concluidas = feitas.filter((t) => t.responsavel_id === p.id)
      return {
        p,
        abertas: minhas.length,
        vencidas: minhas.filter(vencida).length,
        paradas: minhas.filter(R.estaParada).length,
        feitas: concluidas.length,
        pct: R.noPrazo(concluidas),
      }
    })
    .filter((x) => x.abertas || x.feitas)
    .sort((a, b) => b.vencidas - a.vencidas || b.abertas - a.abertas)

  return (
    <div className="flex flex-col gap-6">
      <GradeMetricas colunas={5}>
        <Metrica rotulo="Em aberto" valor={abertas.length} />
        <Metrica rotulo="Vencidas" valor={abertas.filter(vencida).length} tom="critico" alerta={abertas.some(vencida)} />
        <Metrica rotulo="Paradas há 3 dias ou mais" valor={paradas.length} tom="atencao" />
        <Metrica rotulo="Sem o seu visto" valor={abertas.filter((t) => !R.vistoAtual(t, eu.id)).length} />
        <Metrica
          rotulo="Concluídas no mês"
          valor={feitas.length}
          tom="ok"
          glosa={pontualidade === null ? undefined : `${pontualidade}% no prazo original`}
        />
      </GradeMetricas>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Painel semPadding className="min-w-0">
          <h2 className="px-5 pt-4 pb-3 font-display text-[16px] font-semibold text-ink">Por pessoa</h2>
          {equipe.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-[13.5px]">
                <thead>
                  <tr className="border-b border-line text-right text-[12px] text-ink-3">
                    <th className="px-5 py-2 text-left font-medium">Pessoa</th>
                    {['Abertas', 'Vencidas', 'Paradas', 'Feitas no mês', 'No prazo'].map((c) => (
                      <th key={c} className="px-3 py-2 font-medium last:pr-5">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="num text-right text-ink-2">
                  {equipe.map((x) => (
                    <tr key={x.p.id} className="border-b border-line last:border-0">
                      <td className="px-5 py-2.5 text-left font-sans">
                        <span className="flex items-center gap-2.5">
                          <Avatar pessoa={x.p} />
                          <span className="flex min-w-0 flex-col">
                            <span className="font-semibold text-ink">{x.p.nome}</span>
                            <EtiquetaSetor setor={quadro.setor(x.p.setor_id)} />
                          </span>
                        </span>
                      </td>
                      <td className="px-3">{x.abertas}</td>
                      <td className={cn('px-3', x.vencidas && 'font-semibold text-crit-ink')}>{x.vencidas}</td>
                      <td className={cn('px-3', x.paradas && 'font-semibold text-warn-ink')}>{x.paradas}</td>
                      <td className="px-3">{x.feitas}</td>
                      <td className="px-3 pr-5">{x.pct === null ? '—' : `${x.pct}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="px-5 pb-5 text-[13.5px] text-ink-3">Nenhuma atividade em aberto ou concluída neste mês.</p>
          )}
        </Painel>

        <div className="flex min-w-0 flex-col gap-6">
          <Lista titulo="Pedidos de mais prazo" vazio="Nenhum pedido esperando resposta.">
            {pedidos.map((p) => {
              const t = abertas.find((x) => x.id === p.tarefa_id)!
              return (
                <li key={p.id} className="flex flex-col gap-2 border-t border-line py-3 first:border-0">
                  <button type="button" onClick={() => abrir(t.id)} className="group flex flex-col gap-0.5 text-left">
                    <span className="text-[13.5px] font-semibold text-ink group-hover:underline">{t.titulo}</span>
                    <span className="text-[13px] text-ink-2">
                      {primeiroNome(quadro.pessoa(p.solicitante_id)?.nome)} pede até {R.dataCurta(p.prazo_novo)}: {p.motivo}
                    </span>
                    <span className="text-[12px] text-ink-3">{tempoRelativo(p.created_at)}</span>
                  </button>
                  {R.podeDecidir(t, p, eu) && (
                    <span className="flex gap-2">
                      <Botao
                        tamanho="sm"
                        variante="primario"
                        onClick={() => void agir(() => api.decidirProrrogacao(p.id, true), 'Novo prazo aprovado')}
                      >
                        Aprovar
                      </Botao>
                      <Botao tamanho="sm" onClick={() => void agir(() => api.decidirProrrogacao(p.id, false), 'Pedido recusado')}>
                        Recusar
                      </Botao>
                    </span>
                  )}
                </li>
              )
            })}
          </Lista>
          <Lista titulo="Entregues, esperando ok" vazio="Nada esperando confirmação.">
            {abertas
              .filter((t) => t.status === 'entregue')
              .map((t) => (
                <Linha key={t.id} t={t} quadro={quadro} abrir={abrir} extra={`entregue ${tempoRelativo(t.updated_at)}`} />
              ))}
          </Lista>
          <Lista titulo="Paradas há mais tempo" vazio="Tudo andando.">
            {paradas.slice(0, 8).map((t) => (
              <Linha key={t.id} t={t} quadro={quadro} abrir={abrir} extra={`${R.diasParada(t)} dias sem movimento`} />
            ))}
          </Lista>
        </div>
      </div>
    </div>
  )
}

function Lista({ titulo, vazio, children }: { titulo: string; vazio: string; children: ReactNode[] }) {
  return (
    <Painel>
      <h2 className="pb-1 font-display text-[16px] font-semibold text-ink">
        {titulo} {children.length > 0 && <span className="num text-[14px] font-normal text-ink-3">{children.length}</span>}
      </h2>
      {children.length ? <ul className="flex flex-col">{children}</ul> : <p className="text-[13.5px] text-ink-3">{vazio}</p>}
    </Painel>
  )
}

function Linha({ t, quadro, abrir, extra }: { t: Tarefa; quadro: Quadro; abrir: (id: string) => void; extra: string }) {
  const pessoa = quadro.pessoa(t.responsavel_id)
  return (
    <li className="border-t border-line first:border-0">
      <button type="button" onClick={() => abrir(t.id)} className="group flex w-full items-center gap-3 py-2.5 text-left">
        <Avatar pessoa={pessoa} />
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-[13.5px] font-semibold text-ink group-hover:underline">{t.titulo}</span>
          <span className="text-[12.5px] text-ink-3">
            {primeiroNome(pessoa?.nome) || 'Sem responsável'}, {extra}
          </span>
        </span>
      </button>
    </li>
  )
}
