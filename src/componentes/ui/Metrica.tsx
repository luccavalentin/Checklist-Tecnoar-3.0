import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { Esqueleto } from './Estados'

export type TomMetrica = 'neutro' | 'cyan' | 'accent' | 'ok' | 'atencao' | 'critico'

const NUMERO: Record<TomMetrica, string> = {
  neutro: 'text-ink',
  cyan: 'text-ink',
  accent: 'text-accent-ink',
  ok: 'text-ok-ink',
  atencao: 'text-warn-ink',
  critico: 'text-crit-ink',
}

export interface MetricaProps {
  rotulo: string
  /** Número, valor formatado ou texto honesto quando não há o que medir. */
  valor: ReactNode
  /** Linha de apoio: a unidade, ou a pergunta que o indicador responde. */
  glosa?: ReactNode
  tom?: TomMetrica
  /** Pinta o número no tom e reforça a borda — use só quando o número pede ação. */
  alerta?: boolean
  carregando?: boolean
  /** Torna o cartão um filtro clicável. */
  onClick?: () => void
  ativo?: boolean
  /**
   * `destaque` amplia o número para abrir uma faixa executiva no topo da tela.
   * É a mesma peça, só que maior — a hierarquia vem do tamanho, não de um
   * cartão de anatomia diferente.
   */
  tamanho?: 'padrao' | 'destaque'
  className?: string
}

/**
 * Um valor é medida quando começa por dígito, sinal ou símbolo de moeda —
 * `1.284`, `R$ 4.200,00`, `-12,4%`, `48 h`. Qualquer outra coisa é uma frase
 * ocupando o lugar do número, e não deve ser tipografada como número.
 */
export function ehMedida(valor: ReactNode): boolean {
  if (typeof valor === 'number') return true
  if (typeof valor !== 'string') return true
  return /^[\s]*[-+]?(R\$\s*)?\d/.test(valor)
}

export function Metrica({
  rotulo,
  valor,
  glosa,
  tom = 'neutro',
  alerta,
  carregando,
  onClick,
  ativo,
  tamanho = 'padrao',
  className,
}: MetricaProps) {
  const Elemento = onClick ? 'button' : 'div'

  return (
    <Elemento
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      aria-pressed={onClick ? ativo : undefined}
      className={cn(
        'flex min-w-0 flex-col gap-0.5 rounded-lg border border-line bg-surface px-4 py-3.5 text-left sm:px-5 sm:py-4',
        onClick && 'cursor-pointer transition-colors hover:bg-surface-2',
        ativo && 'bg-cyan-soft! hover:bg-cyan-soft',
        className,
      )}
    >
      <span className="text-[13.5px] leading-snug text-ink-2">{rotulo}</span>

      {carregando ? (
        <Esqueleto className="my-1 h-7" largura="3.5rem" />
      ) : ehMedida(valor) ? (
        <span
          className={cn(
            'num font-display leading-tight font-semibold whitespace-nowrap',
            tamanho === 'destaque' ? 'text-[26px] sm:text-[30px]' : 'text-[22px] sm:text-[25px]',
            alerta ? NUMERO[tom] : 'text-ink',
          )}
        >
          {valor}
        </span>
      ) : (
        /* Quando não há o que medir, o cartão explica o motivo — e explicação
           é texto, não número: sai do corpo de destaque. */
        <span className="text-[14px] leading-snug font-medium text-ink-2">{valor}</span>
      )}

      {glosa && <span className="text-[13px] leading-snug text-ink-3">{glosa}</span>}
    </Elemento>
  )
}

/** Faixa de indicadores: uma peça só, com divisórias, em vez de cartões soltos. */
export function GradeMetricas({
  children,
  colunas = 4,
  className,
}: {
  children: ReactNode
  colunas?: 2 | 3 | 4 | 5
  className?: string
}) {
  const grades = {
    2: 'grid-cols-2',
    3: 'grid-cols-2 lg:grid-cols-3',
    4: 'grid-cols-2 lg:grid-cols-4',
    5: 'grid-cols-2 md:grid-cols-3 xl:grid-cols-5',
  } as const

  return (
    <div
      className={cn(
        'grid overflow-hidden rounded-lg border border-line bg-surface',
        /* Cada célula desenha a linha da direita e a de baixo; a que cai na
           borda externa é cortada pelo overflow. */
        '*:rounded-none *:border-0 *:bg-transparent *:shadow-[1px_0_0_var(--c-line),0_1px_0_var(--c-line)]',
        /* Sobrando uma no celular, a primeira abre a faixa na largura toda. */
        'max-md:[&>:first-child:nth-last-child(odd)]:col-span-2',
        grades[colunas],
        className,
      )}
    >
      {children}
    </div>
  )
}
