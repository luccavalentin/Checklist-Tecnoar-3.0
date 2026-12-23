import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Botao, BotaoIcone } from './Botao'
import './popup-sistema.css'

function MarcaPopup() {
  return <div className="tec-marca-popup"><img src="/brand/tecnoar-positivo.svg" alt="Tecnoar" className="tec-marca-clara" /><img src="/brand/tecnoar-negativo.svg" alt="Tecnoar" className="tec-marca-escura" /></div>
}

/**
 * Fecha no Esc, trava a rolagem de fundo e devolve o foco ao fechar.
 *
 * O efeito depende apenas de `aberto`. As telas passam `aoFechar` como função
 * anônima, recriada a cada render — se ela entrasse nas dependências, cada
 * tecla digitada rodaria a limpeza, que devolve o foco ao elemento de origem
 * e tira o cursor do campo. A referência mantém a função sempre atual sem
 * reexecutar o efeito.
 *
 * Com uma sobreposição aberta por cima de outra (confirmação sobre o painel
 * do chamado, por exemplo), o Esc fecha só a de cima: a pilha guarda a ordem
 * de abertura e apenas o topo responde à tecla.
 */
const pilha: symbol[] = []

function useSobreposicao(aberto: boolean, aoFechar: () => void) {
  const anterior = useRef<HTMLElement | null>(null)
  const fechar = useRef(aoFechar)
  fechar.current = aoFechar

  useEffect(() => {
    if (!aberto) return
    anterior.current = document.activeElement as HTMLElement | null
    const eu = Symbol()
    pilha.push(eu)

    const onKey = (e: KeyboardEvent) => {
      if (pilha[pilha.length - 1] !== eu) return
      if (e.key === 'Tab') {
        const painel = document.activeElement?.closest('[role=dialog], [role=alertdialog]')
        const alvos = painel ? [...painel.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex="0"]')].filter(el => el.getClientRects().length) : []
        const primeiro = alvos[0], ultimo = alvos[alvos.length - 1]
        if (primeiro && e.shiftKey && document.activeElement === primeiro) { e.preventDefault(); ultimo.focus() }
        else if (ultimo && !e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro.focus() }
        return
      }
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation()
      fechar.current()
    }
    document.addEventListener('keydown', onKey)

    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    return () => {
      document.removeEventListener('keydown', onKey)
      const i = pilha.indexOf(eu)
      if (i >= 0) pilha.splice(i, 1)
      document.body.style.overflow = overflow
      anterior.current?.focus?.()
    }
  }, [aberto])
}

/** Move o foco para dentro da sobreposição ao abrir. */
function useFocoInicial(aberto: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!aberto) return
    const alvo = ref.current?.querySelector<HTMLElement>(
      'input:not([type="hidden"]), textarea, select, button, [href], [tabindex]:not([tabindex="-1"])',
    )
    ;(alvo ?? ref.current)?.focus?.()
  }, [aberto])
  return ref
}

/**
 * Rodapé de ações das sobreposições.
 *
 * No celular as ações empilham em largura total — duas delas lado a lado em
 * 360px dão alvos de ~150px que a mão de luva erra, e rótulos como "Registrar
 * assinatura" ainda estouravam a linha. A ordem é invertida para a ação
 * primária (sempre a última no código) ficar em cima, como no padrão de
 * folha de ação do celular. A partir de `sm` volta a ser uma linha à direita.
 */
const RODAPE_ACOES = cn(
  'area-segura flex flex-col-reverse gap-2 border-t border-line px-5 py-4 sm:px-6 sm:py-4',
  'sm:flex-row sm:flex-wrap sm:items-center sm:justify-end',
  '[&>*]:w-full sm:[&>*]:w-auto',
)

/** Cabeçalho e corpo compartilham o medianiz para os campos não desalinharem. */
const MEDIANIZ = 'px-5 sm:px-6'

/* ----------------------------------------------------------------- Modal */

export function Modal({
  aberto,
  aoFechar,
  titulo,
  descricao,
  children,
  rodape,
  largura = 'md',
}: {
  aberto: boolean
  aoFechar: () => void
  titulo: string
  descricao?: string
  children?: ReactNode
  rodape?: ReactNode
  largura?: 'sm' | 'md' | 'lg'
}) {
  useSobreposicao(aberto, aoFechar)
  const ref = useFocoInicial(aberto)
  if (!aberto) return null

  const larguras = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-3xl' }

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      <div className="absolute inset-0 bg-overlay" onClick={aoFechar} aria-hidden />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        tabIndex={-1}
        className={cn(
          'entrada-suave relative flex max-h-[92dvh] w-full flex-col overflow-hidden bg-surface shadow-e3',
          /* Diálogo central com margem segura também no celular. */
          'rounded-2xl border border-line-strong',
          'sm:rounded-2xl sm:border',
          larguras[largura],
        )}
      >
        <div className={cn('flex items-start justify-between gap-4 border-b border-line bg-surface pt-5 pb-4', MEDIANIZ)}>
          <div className="flex min-w-0 flex-col gap-1">
            <MarcaPopup />
            <h2 className="estreita font-display text-[21px] leading-tight font-semibold text-ink">{titulo}</h2>
            {descricao && <p className="text-sm leading-relaxed text-ink-2">{descricao}</p>}
          </div>
          <BotaoIcone rotulo="Fechar" tamanho="sm" onClick={aoFechar} className="shrink-0 max-lg:-mt-1.5 max-lg:-mr-2 max-lg:size-11">
            <X />
          </BotaoIcone>
        </div>
        {children && <div className={cn('flex-1 overflow-y-auto py-5', MEDIANIZ)}>{children}</div>}
        {rodape && (
          <div className={RODAPE_ACOES}>{rodape}</div>
        )}
      </div>
    </div>,
    document.body,
  )
}

/* ------------------------------------------------------------ Painel */

/**
 * Painel de formulário — um diálogo centralizado.
 *
 * Mantém o nome e a assinatura de sempre para não mexer nas dezenas de telas
 * que já o usam. No celular ocupa a tela inteira; a partir de `sm` vira um
 * cartão centrado que nunca passa da altura da janela: cabeçalho e rodapé
 * ficam fixos e só o miolo rola.
 */
export function PainelLateral({
  aberto,
  aoFechar,
  titulo,
  descricao,
  children,
  rodape,
  largura = 'md',
}: {
  aberto: boolean
  aoFechar: () => void
  titulo: string
  descricao?: string
  children: ReactNode
  rodape?: ReactNode
  largura?: 'sm' | 'md' | 'lg' | 'xl'
}) {
  useSobreposicao(aberto, aoFechar)
  const ref = useFocoInicial(aberto)
  if (!aberto) return null

  const larguras = {
    sm: 'max-w-md',
    md: 'max-w-xl',
    lg: 'max-w-3xl',
    xl: 'max-w-5xl',
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      <div className="absolute inset-0 bg-overlay" onClick={aoFechar} aria-hidden />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        tabIndex={-1}
        className={cn(
          'entrada-suave relative flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-2xl bg-surface shadow-e3',
          /* Tela cheia no celular: o título não pode ficar sob o relógio. */
          'pt-0',
          'border border-line-strong',
          larguras[largura],
        )}
      >
        <div className={cn('flex shrink-0 items-start justify-between gap-4 border-b border-line bg-surface pt-5 pb-4', MEDIANIZ)}>
          <div className="flex min-w-0 flex-col gap-1">
            <MarcaPopup />
            <h2 className="estreita font-display text-[21px] leading-tight font-semibold text-ink">{titulo}</h2>
            {descricao && <p className="text-sm leading-relaxed text-ink-2">{descricao}</p>}
          </div>
          <BotaoIcone rotulo="Fechar" tamanho="sm" onClick={aoFechar} className="shrink-0 max-lg:-mt-1.5 max-lg:-mr-2 max-lg:size-11">
            <X />
          </BotaoIcone>
        </div>
        <div className={cn('min-h-0 flex-1 overflow-y-auto py-5', MEDIANIZ)}>{children}</div>
        {rodape && (
          <div className={cn(RODAPE_ACOES, 'shrink-0')}>{rodape}</div>
        )}
      </div>
    </div>,
    document.body,
  )
}

/* ---------------------------------------------------------- Confirmação */

export function Confirmacao({
  aberto,
  aoFechar,
  aoConfirmar,
  titulo,
  descricao,
  rotuloConfirmar = 'Confirmar',
  rotuloCancelar = 'Cancelar',
  destrutivo = false,
  carregando = false,
}: {
  aberto: boolean
  aoFechar: () => void
  aoConfirmar: () => void
  titulo: string
  descricao: ReactNode
  rotuloConfirmar?: string
  rotuloCancelar?: string
  destrutivo?: boolean
  carregando?: boolean
}) {
  useSobreposicao(aberto, aoFechar)
  const ref = useFocoInicial(aberto)
  if (!aberto) return null

  return createPortal(
    <div className="fixed inset-0 z-60 flex items-center justify-center p-4 sm:p-6">
      <div className="absolute inset-0 bg-overlay" onClick={aoFechar} aria-hidden />
      <div
        ref={ref}
        role="alertdialog"
        aria-modal="true"
        aria-label={titulo}
        tabIndex={-1}
        className={cn(
          'entrada-suave relative max-h-[90dvh] w-full max-w-md overflow-y-auto bg-surface shadow-e3',
          'rounded-2xl border border-line-strong',
          'px-5 pb-5 pt-6 sm:rounded-2xl sm:border sm:px-6 sm:pb-6',
        )}
      >
        <div className="flex items-start gap-3.5">
          <div className="flex flex-col gap-1.5">
            <MarcaPopup />
            <h2 className="estreita font-display text-[21px] leading-tight font-semibold text-ink">{titulo}</h2>
            <div className="text-sm leading-relaxed text-ink-2">{descricao}</div>
          </div>
        </div>
        <div className="area-segura mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end [&>*]:w-full sm:[&>*]:w-auto">
          <Botao variante="neutro" onClick={aoFechar} disabled={carregando}>
            {rotuloCancelar}
          </Botao>
          <Botao variante={destrutivo ? 'destrutivo' : 'primario'} onClick={aoConfirmar} carregando={carregando}>
            {rotuloConfirmar}
          </Botao>
        </div>
      </div>
    </div>,
    document.body,
  )
}
