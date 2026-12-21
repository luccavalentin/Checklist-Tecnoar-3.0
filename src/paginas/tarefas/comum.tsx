import { CalendarClock, Eye, EyeOff, Hourglass, Repeat, Send } from 'lucide-react'
import { cn, iniciais, primeiroNome } from '@/lib/utils'
import { Selo } from '@/componentes/ui/Selo'
import type { Quadro } from './dados'
import { diasParada, estaParada, pendente, rotuloPrazo, situacaoPrazo, vistoAtual } from './regras'
import type { Pessoa, Prioridade, Setor, Tarefa } from './tipos'

export function Avatar({ pessoa, className }: { pessoa: Pessoa | undefined; className?: string }) {
  return (
    <span
      title={pessoa?.nome ?? 'Sem responsável'}
      className={cn(
        'inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-cyan-soft font-display text-[12px] font-semibold text-cyan-ink',
        !pessoa && 'bg-ink-3/10 text-ink-3',
        className,
      )}
    >
      <span aria-hidden>{pessoa ? iniciais(pessoa.nome) : '?'}</span>
      <span className="sr-only">{pessoa?.nome ?? 'Sem responsável'}</span>
    </span>
  )
}

export function EtiquetaSetor({ setor, className }: { setor: Setor | undefined; className?: string }) {
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-1.5 text-[12px] text-ink-2', className)}>
      <span aria-hidden className="size-2 shrink-0 rounded-full bg-ink-3" style={setor && { background: setor.cor }} />
      <span className="truncate">{setor?.nome ?? 'Sem setor'}</span>
    </span>
  )
}

export function SeloPrioridade({ prioridade }: { prioridade: Prioridade }) {
  if (prioridade === 'urgente') return <Selo tom="critico">Urgente</Selo>
  if (prioridade === 'alta') return <Selo tom="atencao">Alta</Selo>
  return null
}

export function Prazo({ t, className }: { t: Tarefa; className?: string }) {
  const s = situacaoPrazo(t)
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-[12.5px] whitespace-nowrap text-ink-2 [&_svg]:size-3.5',
        s === 'vencida' && 'font-semibold text-crit-ink',
        s === 'hoje' && t.status !== 'concluida' && 'font-semibold text-warn-ink',
        className,
      )}
    >
      <CalendarClock aria-hidden />
      {rotuloPrazo(t)}
    </span>
  )
}

export function CartaoTarefa({
  t,
  quadro,
  aoAbrir,
  arrastavel,
}: {
  t: Tarefa
  quadro: Quadro
  aoAbrir: (id: string) => void
  arrastavel?: boolean
}) {
  const pedido = pendente(t)
  const viu = vistoAtual(t)
  const quemPediu = quadro.pessoa(t.criado_por)
  return (
    <button
      type="button"
      draggable={arrastavel}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/tarefa', t.id)
        e.dataTransfer.effectAllowed = 'move'
      }}
      onClick={() => aoAbrir(t.id)}
      className={cn(
        'flex w-full flex-col gap-2.5 rounded-lg border border-line bg-surface p-3 text-left shadow-e1',
        'transition-[border-color,box-shadow] duration-150 hover:border-line-strong hover:shadow-e2',
        arrastavel && 'lg:cursor-grab lg:active:cursor-grabbing',
      )}
    >
      <span className="flex w-full items-center justify-between gap-2">
        <EtiquetaSetor setor={quadro.setor(t.setor_id)} />
        <span className="num shrink-0 text-[12.5px] text-ink-3">#{t.numero}</span>
      </span>
      <span className={cn('text-[14px] leading-snug font-semibold text-ink', t.status === 'concluida' && 'text-ink-2')}>
        {t.titulo}
      </span>
      <span className="flex flex-wrap items-center gap-1.5 empty:hidden">
        <SeloPrioridade prioridade={t.prioridade} />
        {pedido && (
          <Selo tom="atencao">
            <Hourglass aria-hidden className="size-3" /> Pediu mais prazo
          </Selo>
        )}
        {estaParada(t) && !pedido && <Selo>Parada há {diasParada(t)} dias</Selo>}
        {t.origem === 'rotina' && (
          <Selo tom="info">
            <Repeat aria-hidden className="size-3" /> Fixa
          </Selo>
        )}
        {t.origem === 'demanda' && quemPediu && (
          <Selo>
            <Send aria-hidden className="size-3" /> {primeiroNome(quemPediu.nome)} pediu
          </Selo>
        )}
      </span>
      <span className="flex w-full items-center gap-2">
        <Prazo t={t} />
        <span
          className={cn('ml-auto inline-flex items-center [&_svg]:size-4', viu ? 'text-ok-ink' : 'text-ink-3')}
          title={viu ? 'A gestão já viu' : t.vistos.length ? 'Mudou depois do visto da gestão' : 'A gestão ainda não viu'}
        >
          {viu ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
          <span className="sr-only">{viu ? 'A gestão já viu' : 'Sem visto da gestão'}</span>
        </span>
        <Avatar pessoa={quadro.pessoa(t.responsavel_id)} />
      </span>
    </button>
  )
}

/** Pessoas agrupadas por setor, para os seletores de responsável. */
export function OpcoesPessoas({ quadro, permitir = () => true }: { quadro: Quadro; permitir?: (p: Pessoa) => boolean }) {
  const pessoas = quadro.pessoas.filter((p) => p.ativa && permitir(p))
  const grupos = [
    ...quadro.setores
      .filter((s) => s.ativo)
      .map((s) => ({ nome: s.nome, pessoas: pessoas.filter((p) => p.setor_id === s.id) })),
    {
      nome: 'Sem setor',
      pessoas: pessoas.filter((p) => !quadro.setores.some((s) => s.ativo && s.id === p.setor_id)),
    },
  ]
  return (
    <>
      {grupos
        .filter((g) => g.pessoas.length)
        .map((g) => (
          <optgroup key={g.nome} label={g.nome}>
            {g.pessoas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.id === quadro.eu?.id ? `Eu (${p.nome})` : p.nome}
                {p.funcao ? `, ${p.funcao}` : ''}
              </option>
            ))}
          </optgroup>
        ))}
    </>
  )
}
