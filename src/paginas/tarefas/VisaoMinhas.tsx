import { useState } from 'react'
import { Abas } from '@/componentes/ui/Abas'
import { EstadoVazio } from '@/componentes/ui/Estados'
import type { Quadro } from './dados'
import { CartaoTarefa } from './comum'
import * as R from './regras'
import type { Tarefa } from './tipos'

/** O dia de cada pessoa: o que está com ela e o que ela pediu para os outros. */
export function VisaoMinhas({ quadro, abrir }: { quadro: Quadro; abrir: (id: string) => void }) {
  const [aba, setAba] = useState<'fazer' | 'pedi'>('fazer')
  const eu = quadro.eu!
  const abertas = quadro.tarefas.filter((t) => t.status !== 'concluida').sort(R.porPrazo)
  const minhas = abertas.filter((t) => t.responsavel_id === eu.id)
  const pedi = abertas.filter((t) => t.criado_por === eu.id && t.origem === 'demanda')
  const doPrazo = (...s: R.SituacaoPrazo[]) =>
    minhas.filter((t) => t.status !== 'entregue' && s.includes(R.situacaoPrazo(t)))

  const grupos: Array<[string, Tarefa[]]> =
    aba === 'fazer'
      ? [
          ['Atrasadas', doPrazo('vencida')],
          ['Para hoje', doPrazo('hoje')],
          ['Próximos 7 dias', doPrazo('semana')],
          ['Mais para a frente', doPrazo('depois', 'sem')],
          ['Entregues, esperando o ok', minhas.filter((t) => t.status === 'entregue')],
        ]
      : [
          ['Esperando o seu ok', pedi.filter((t) => t.status === 'entregue')],
          ['Pediram mais prazo', pedi.filter((t) => t.status !== 'entregue' && R.pendente(t))],
          ['Em andamento', pedi.filter((t) => t.status !== 'entregue' && !R.pendente(t))],
        ]
  const cheios = grupos.filter(([, lista]) => lista.length)

  return (
    <div className="flex flex-col gap-6">
      <Abas
        className="max-w-full self-start"
        ativa={aba}
        aoMudar={setAba}
        abas={[
          { valor: 'fazer', rotulo: 'Para eu fazer', contador: minhas.length },
          { valor: 'pedi', rotulo: 'Que eu pedi', contador: pedi.length },
        ]}
      />
      {cheios.map(([titulo, lista]) => (
        <section key={titulo} className="flex flex-col gap-3">
          <h2 className="font-display text-[16px] font-semibold text-ink">
            {titulo} <span className="num text-[14px] font-normal text-ink-3">{lista.length}</span>
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {lista.map((t) => (
              <CartaoTarefa key={t.id} t={t} quadro={quadro} aoAbrir={abrir} />
            ))}
          </div>
        </section>
      ))}
      {!cheios.length && (
        <EstadoVazio
          titulo={aba === 'fazer' ? 'Nada pendente com você' : 'Nenhuma demanda sua em aberto'}
          descricao={
            aba === 'fazer'
              ? 'Demandas dos colegas e atividades fixas aparecem aqui.'
              : 'Crie uma atividade para outra pessoa e acompanhe o retorno por aqui.'
          }
        />
      )}
    </div>
  )
}
