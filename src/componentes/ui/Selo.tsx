import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export type TomSelo = 'neutro' | 'ok' | 'atencao' | 'critico' | 'info' | 'destaque'

/* Só o ponto leva a cor: numa lista com dez linhas, dez pastilhas coloridas
   disputam atenção com o dado. O neutro é vazado, para não depender só da cor. */
const PONTO: Record<TomSelo, string> = {
  neutro: 'border-2 border-ink-3',
  ok: 'bg-ok',
  atencao: 'bg-warn',
  critico: 'bg-crit',
  info: 'bg-cyan',
  destaque: 'bg-accent',
}

export function Selo({
  children,
  tom = 'neutro',
  className,
}: {
  children: ReactNode
  tom?: TomSelo
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 text-[13px] whitespace-nowrap',
        tom === 'critico' ? 'text-crit-ink' : 'text-ink-2',
        className,
      )}
    >
      <span aria-hidden className={cn('size-2 shrink-0 rounded-full', PONTO[tom])} />
      {children}
    </span>
  )
}

export function Etiqueta({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-sm bg-surface-2 px-1.5 py-0.5 text-[12.5px] text-ink-2',
        className,
      )}
    >
      {children}
    </span>
  )
}
