import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { useMarcador } from './useMarcador'

export interface Aba<T extends string> {
  valor: T
  rotulo: string
  contador?: number
  icone?: ReactNode
}

export function Abas<T extends string>({
  abas,
  ativa,
  aoMudar,
  className,
}: {
  abas: Array<Aba<T>>
  ativa: T
  aoMudar: (v: T) => void
  className?: string
}) {
  /**
   * Quando as abas não cabem, a borda ganha um esmaecido.
   *
   * Sem essa pista o operador no celular não descobre que há mais abas à
   * direita — o corte reto parece o fim da lista. O esmaecido só aparece do
   * lado em que realmente há conteúdo escondido.
   */
  const trilho = useRef<HTMLDivElement>(null)
  const marcador = useMarcador({ trilho, seletor: '[aria-selected="true"]', eixo: 'x', chave: ativa })
  const [borda, setBorda] = useState<'nenhuma' | 'fim' | 'inicio' | 'ambas'>('nenhuma')

  useEffect(() => {
    const el = trilho.current
    if (!el) return
    const medir = () => {
      const sobraEsquerda = el.scrollLeft > 4
      const sobraDireita = el.scrollLeft + el.clientWidth < el.scrollWidth - 4
      setBorda(
        sobraEsquerda && sobraDireita ? 'ambas' : sobraDireita ? 'fim' : sobraEsquerda ? 'inicio' : 'nenhuma',
      )
    }
    medir()
    el.addEventListener('scroll', medir, { passive: true })
    const observador = new ResizeObserver(medir)
    observador.observe(el)
    return () => {
      el.removeEventListener('scroll', medir)
      observador.disconnect()
    }
  }, [abas.length])

  // Aba escolhida fora da tela (ex.: aberta pelo menu no celular) rola para
  // dentro do trilho — só na horizontal, sem mexer na rolagem da página.
  useEffect(() => {
    const el = trilho.current
    if (!el) return
    const trazer = () => {
      const sel = el.querySelector<HTMLElement>('[aria-selected="true"]')
      if (!sel) return
      /* A ponta esmaecida também conta como escondida. */
      const folga = el.clientWidth * 0.12
      const fora =
        (el.scrollLeft > 0 && sel.offsetLeft < el.scrollLeft + folga) ||
        (el.scrollLeft + el.clientWidth < el.scrollWidth - 4 &&
          sel.offsetLeft + sel.offsetWidth > el.scrollLeft + el.clientWidth - folga)
      if (fora) el.scrollLeft = sel.offsetLeft - (el.clientWidth - sel.offsetWidth) / 2
    }
    trazer()
    /* A letra da marca chega depois e alarga as abas. */
    let vivo = true
    void document.fonts?.ready.then(() => vivo && trazer())
    return () => {
      vivo = false
    }
  }, [ativa])

  const mascara = {
    nenhuma: undefined,
    fim: 'linear-gradient(to right, #000 85%, transparent)',
    inicio: 'linear-gradient(to left, #000 85%, transparent)',
    ambas: 'linear-gradient(to right, transparent, #000 8%, #000 92%, transparent)',
  }[borda]

  return (
    <div
      ref={trilho}
      role="tablist"
      style={mascara ? { maskImage: mascara, WebkitMaskImage: mascara } : undefined}
      className={cn(
        'relative flex gap-1 overflow-x-auto border-b border-line',
        '[-webkit-overflow-scrolling:touch] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
        className,
      )}
    >
      <span
        ref={marcador}
        aria-hidden
        className="pointer-events-none absolute bottom-0 left-0 h-0.5 w-[100px] origin-left bg-accent opacity-0 transition-transform duration-[220ms] ease-out"
      />
      {abas.map((a) => {
        const sel = a.valor === ativa
        return (
          <button
            key={a.valor}
            role="tab"
            type="button"
            aria-selected={sel}
            onClick={() => aoMudar(a.valor)}
            className={cn(
              'relative flex h-11 shrink-0 items-center gap-2 px-3 whitespace-nowrap',
              'text-sm transition-[color,scale] duration-150 ease-out active:scale-[0.97] [&_svg]:size-4',
              sel ? 'font-semibold text-ink' : 'text-ink-2 hover:text-ink',
            )}
          >
            {a.icone}
            {a.rotulo}
            {typeof a.contador === 'number' && (
              <span
                className="num text-[13px] font-normal text-ink-3"
              >
                {a.contador}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
