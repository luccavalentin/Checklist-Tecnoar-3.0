import { cn } from '@/lib/utils'
import type { TomSelo } from './Selo'

const COR: Record<TomSelo, string> = {
  neutro: 'bg-ink-3',
  info: 'bg-cyan',
  destaque: 'bg-accent',
  atencao: 'bg-warn',
  ok: 'bg-ok',
  critico: 'bg-crit',
}

const TEXTO: Record<TomSelo, string> = {
  neutro: 'text-ink',
  info: 'text-ink',
  destaque: 'text-accent-ink',
  atencao: 'text-warn-ink',
  ok: 'text-ok-ink',
  critico: 'text-crit-ink',
}

/**
 * O caminho da OS: um segmento por status cadastrado, da entrada ao fim.
 *
 * Quem bate o olho vê onde o caminhão está sem precisar ler. A quantidade de
 * segmentos vem do cadastro de Status da OS, não é fixa: se a oficina criar
 * uma etapa, o trilho ganha um segmento.
 */
export function TrilhoOS({
  atual,
  total,
  tom = 'neutro',
  rotulo,
  nomes,
  tamanho = 'linha',
  className,
}: {
  /** Posição do status atual, começando em 1. Zero ou nulo: sem posição conhecida. */
  atual: number | null
  total: number
  tom?: TomSelo
  rotulo?: string
  /** Nome de cada etapa, para o trilho grande da OS aberta. */
  nomes?: string[]
  tamanho?: 'linha' | 'grande'
  className?: string
}) {
  const n = Math.max(1, total)
  const pos = atual && atual > 0 ? Math.min(atual, n) : 0
  const descricao = pos ? `Etapa ${pos} de ${n}${rotulo ? `, ${rotulo}` : ''}` : rotulo ?? 'Sem etapa'

  if (tamanho === 'grande') {
    return (
      <div className={cn('flex flex-col gap-2.5', className)}>
        <div role="img" aria-label={descricao} className="grid gap-1" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
          {Array.from({ length: n }).map((_, i) => (
            <span
              key={i}
              className={cn('h-2 rounded-[2px]', i + 1 < pos ? 'bg-ink-3' : i + 1 === pos ? COR[tom] : 'bg-trilho-vazio')}
            />
          ))}
        </div>
        {nomes && nomes.length === n && (
          <div aria-hidden className="grid gap-1 max-md:hidden" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
            {nomes.map((nome, i) => (
              <span
                key={i}
                className={cn(
                  'truncate text-[13px]',
                  i + 1 === pos ? cn('font-semibold', TEXTO[tom]) : i + 1 < pos ? 'text-ink-2' : 'text-ink-3',
                )}
              >
                {nome}
              </span>
            ))}
          </div>
        )}
      </div>
    )
  }

  return (
    <span className={cn('inline-flex min-w-0 flex-col gap-1', className)}>
      <span role="img" aria-label={descricao} className="inline-flex gap-0.5">
        {Array.from({ length: n }).map((_, i) => (
          <span
            key={i}
            className={cn('h-1.5 w-3 rounded-[1px]', i < pos ? COR[tom] : 'bg-trilho-vazio', n > 10 && 'w-2')}
          />
        ))}
      </span>
      {rotulo && <span className={cn('truncate text-[13.5px] font-medium', TEXTO[tom])}>{rotulo}</span>}
    </span>
  )
}
