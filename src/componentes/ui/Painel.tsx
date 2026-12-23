import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export function Painel({
  children,
  className,
  semPadding,
}: {
  children: ReactNode
  className?: string
  semPadding?: boolean
}) {
  return (
    <section
      className={cn(
        'relative rounded-lg border border-line bg-surface',
        !semPadding && 'p-5',
        className,
      )}
    >
      {children}
    </section>
  )
}

export function CabecalhoPainel({
  titulo,
  descricao,
  acao,
  className,
}: {
  titulo: string
  descricao?: string
  acao?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-wrap items-start justify-between gap-4 border-b border-line px-5 py-3.5', className)}>
      <div className="flex min-w-0 flex-col gap-0.5">
        <h2 className="text-[15px] font-semibold text-ink">{titulo}</h2>
        {descricao && <p className="text-[13.5px] text-ink-3">{descricao}</p>}
      </div>
      {/* pode encolher e quebrar: em telas estreitas os botões descem de linha */}
      {acao && <div className="min-w-0">{acao}</div>}
    </div>
  )
}

export function CabecalhoPagina({
  titulo,
  meta,
  acoes,
  className,
}: {
  titulo: string
  meta?: ReactNode
  acoes?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-wrap items-center justify-between gap-x-4 gap-y-3', className)}>
      <div className="flex min-w-0 flex-col gap-1.5">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="estreita font-display text-[26px] leading-[1.08] font-semibold text-ink sm:text-[30px]">
            {titulo}
          </h1>
          {meta}
        </div>
      </div>
      {acoes && <div className="flex flex-wrap items-center gap-2">{acoes}</div>}
    </div>
  )
}
