import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { MoreHorizontal } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface AcaoMenu {
  rotulo: string
  icone?: ReactNode
  aoClicar: () => void
  /** Ação que apaga ou desliga algo: vai para o fim, separada e em vermelho. */
  perigo?: boolean
  desabilitado?: boolean
  /** Some do menu quando falso (ex.: sem permissão). */
  visivel?: boolean
}

/**
 * Menu "⋯" das ações de uma linha.
 *
 * Três botões de texto em cada linha (Editar, Inativar, Excluir) repetem a
 * mesma pergunta dez vezes na tela e deixam o "Excluir" a um clique errado.
 * Aqui a linha mostra um botão só; as ações perigosas ficam no fim, separadas.
 * Com uma única ação, ela continua como botão direto: menu de um item é passo
 * a mais à toa. Menos a perigosa: sozinha na linha, "Excluir" pareceria ser o
 * que se faz ali.
 */
export function MenuAcoes({
  acoes,
  rotulo = 'Mais ações',
  className,
}: {
  acoes: AcaoMenu[]
  rotulo?: string
  className?: string
}) {
  const visiveis = acoes.filter((a) => a.visivel !== false)
  const [aberto, setAberto] = useState(false)
  const [pos, setPos] = useState<{ top: number; right: number; acima: boolean } | null>(null)
  const botao = useRef<HTMLButtonElement>(null)
  const lista = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (!aberto || !botao.current) return
    const r = botao.current.getBoundingClientRect()
    const altura = visiveis.length * 40 + 24
    const acima = r.bottom + altura > window.innerHeight - 8
    setPos({ top: acima ? r.top - 6 : r.bottom + 6, right: Math.max(8, window.innerWidth - r.right), acima })
  }, [aberto, visiveis.length])

  useEffect(() => {
    if (!aberto) return
    lista.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
    const fechar = (e: Event) => {
      if (lista.current?.contains(e.target as Node) || botao.current?.contains(e.target as Node)) return
      setAberto(false)
    }
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAberto(false)
        botao.current?.focus()
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const itens = [...(lista.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])]
        const i = itens.indexOf(document.activeElement as HTMLButtonElement)
        const prox = e.key === 'ArrowDown' ? (i + 1) % itens.length : (i - 1 + itens.length) % itens.length
        itens[prox]?.focus()
      }
    }
    const rolar = () => setAberto(false)
    document.addEventListener('pointerdown', fechar)
    document.addEventListener('keydown', tecla)
    window.addEventListener('scroll', rolar, true)
    window.addEventListener('resize', rolar)
    return () => {
      document.removeEventListener('pointerdown', fechar)
      document.removeEventListener('keydown', tecla)
      window.removeEventListener('scroll', rolar, true)
      window.removeEventListener('resize', rolar)
    }
  }, [aberto])

  if (visiveis.length === 0) return null

  if (visiveis.length === 1 && !visiveis[0]!.perigo) {
    const a = visiveis[0]!
    return (
      <button
        type="button"
        disabled={a.desabilitado}
        onClick={(e) => {
          e.stopPropagation()
          a.aoClicar()
        }}
        className={cn(
          'inline-flex h-9 items-center rounded-md px-3 text-[13.5px] font-medium transition-colors duration-150 disabled:opacity-45 max-lg:h-11',
          a.perigo ? 'text-crit-ink hover:bg-crit-soft' : 'text-ink-2 hover:bg-surface-2 hover:text-ink',
          className,
        )}
      >
        {a.rotulo}
      </button>
    )
  }

  const comuns = visiveis.filter((a) => !a.perigo)
  const perigosas = visiveis.filter((a) => a.perigo)

  const item = (a: AcaoMenu) => (
    <button
      key={a.rotulo}
      type="button"
      role="menuitem"
      disabled={a.desabilitado}
      onClick={(e) => {
        e.stopPropagation()
        setAberto(false)
        a.aoClicar()
      }}
      className={cn(
        'flex h-9 w-full items-center gap-2.5 rounded-[5px] px-2.5 text-left text-sm transition-colors duration-100 outline-none',
        'disabled:cursor-not-allowed disabled:opacity-45 max-lg:h-11 [&_svg]:size-4 [&_svg]:shrink-0',
        a.perigo
          ? 'text-crit-ink hover:bg-crit-soft focus-visible:bg-crit-soft active:bg-crit/20'
          : 'text-ink hover:bg-surface-2 focus-visible:bg-surface-2 active:bg-line/70 [&_svg]:text-ink-3',
      )}
    >
      {a.icone}
      {a.rotulo}
    </button>
  )

  return (
    <>
      <button
        ref={botao}
        type="button"
        aria-label={rotulo}
        title={rotulo}
        aria-haspopup="menu"
        aria-expanded={aberto}
        onClick={(e) => {
          e.stopPropagation()
          setAberto((v) => !v)
        }}
        onDoubleClick={(e) => e.stopPropagation()}
        className={cn(
          'inline-flex size-9 items-center justify-center rounded-md text-ink-3 transition-[background-color,color,scale] duration-150 ease-out',
          'hover:bg-surface-2 hover:text-ink active:scale-95 aria-expanded:bg-surface-2 aria-expanded:text-ink max-lg:size-11',
          className,
        )}
      >
        <MoreHorizontal aria-hidden className="size-[18px]" />
      </button>
      {aberto &&
        pos &&
        createPortal(
          <div
            ref={lista}
            role="menu"
            aria-label={rotulo}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              right: pos.right,
              top: pos.acima ? undefined : pos.top,
              bottom: pos.acima ? window.innerHeight - pos.top : undefined,
              transformOrigin: pos.acima ? 'bottom right' : 'top right',
              animation: 'tec-menu .14s cubic-bezier(.23,1,.32,1) both',
            }}
            className="z-[80] flex w-56 flex-col rounded-lg border border-line bg-surface p-1.5 shadow-e3"
          >
            {comuns.map(item)}
            {comuns.length > 0 && perigosas.length > 0 && <hr className="mx-1 my-1.5 border-line" />}
            {perigosas.map(item)}
          </div>,
          document.body,
        )}
    </>
  )
}
