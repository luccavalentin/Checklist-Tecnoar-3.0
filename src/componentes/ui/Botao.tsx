import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

export type VarianteBotao = 'primario' | 'secundario' | 'neutro' | 'destrutivo' | 'fantasma'
export type TamanhoBotao = 'sm' | 'md' | 'lg'

const VARIANTES: Record<VarianteBotao, string> = {
  primario:
    'bg-accent text-on-accent border border-transparent font-semibold hover:bg-accent-hover',
  secundario:
    'bg-surface text-cyan-ink border border-line-strong hover:bg-cyan-soft',
  neutro:
    'bg-surface text-ink border border-line-strong hover:bg-surface-2',
  destrutivo:
    'bg-surface text-crit-ink border border-crit/45 hover:bg-crit-soft',
  fantasma: 'bg-transparent text-ink-2 border border-transparent hover:bg-surface-2 hover:text-ink',
}

const TAMANHOS: Record<TamanhoBotao, string> = {
  sm: 'h-8 px-3 text-[13px] gap-1.5 max-lg:min-h-10',
  md: 'h-[38px] px-4 text-sm gap-2 max-lg:min-h-11',
  lg: 'h-12 px-6 text-[15px] gap-2.5',
}

export interface BotaoProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: VarianteBotao
  tamanho?: TamanhoBotao
  carregando?: boolean
  iconeInicio?: ReactNode
  iconeFim?: ReactNode
  larguraTotal?: boolean
}

export const Botao = forwardRef<HTMLButtonElement, BotaoProps>(function Botao(
  {
    variante = 'neutro',
    tamanho = 'md',
    carregando = false,
    iconeInicio,
    iconeFim,
    larguraTotal,
    className,
    children,
    disabled,
    type = 'button',
    ...props
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || carregando}
      aria-busy={carregando || undefined}
      className={cn(
        'inline-flex items-center justify-center rounded-md font-medium',
        'transition-colors duration-150 select-none whitespace-nowrap',
        'disabled:cursor-not-allowed disabled:opacity-45',
        VARIANTES[variante],
        TAMANHOS[tamanho],
        larguraTotal && 'w-full',
        className,
      )}
      {...props}
    >
      {carregando ? (
        <Loader2 aria-hidden className="size-4 animate-spin" />
      ) : (
        iconeInicio && <span aria-hidden className="[&_svg]:size-4 inline-flex">{iconeInicio}</span>
      )}
      {children}
      {!carregando && iconeFim && <span aria-hidden className="[&_svg]:size-4 inline-flex">{iconeFim}</span>}
    </button>
  )
})

export interface BotaoIconeProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  rotulo: string
  tamanho?: TamanhoBotao
  variante?: VarianteBotao
  children: ReactNode
}

export const BotaoIcone = forwardRef<HTMLButtonElement, BotaoIconeProps>(function BotaoIcone(
  { rotulo, tamanho = 'md', variante = 'fantasma', className, children, type = 'button', ...props },
  ref,
) {
  const dim = tamanho === 'sm' ? 'size-8' : tamanho === 'lg' ? 'size-12' : 'size-10'
  return (
    <button
      ref={ref}
      type={type}
      title={rotulo}
      aria-label={rotulo}
      className={cn(
        'inline-flex items-center justify-center rounded-md transition-colors duration-150',
        'disabled:cursor-not-allowed disabled:opacity-45',
        variante === 'fantasma'
          ? 'text-ink-2 hover:bg-surface-2 hover:text-ink border border-transparent'
          : VARIANTES[variante],
        dim,
        '[&_svg]:size-[1.05rem]',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  )
})
