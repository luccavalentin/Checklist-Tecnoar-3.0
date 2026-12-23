import { useRef } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { FileText, House, Menu, Siren } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useMarcador } from '@/componentes/ui/useMarcador'
import { IconeWhatsApp } from '@/componentes/marca/IconeWhatsApp'
import { usePermissoes } from '@/permissoes/PermissoesProvider'
import { useIndicadoresSOS } from '@/paginas/sos/comum'

const ATALHOS = [
  { rotulo: 'Início', rota: '/visao-geral', icone: House, recurso: null },
  { rotulo: 'OS', rota: '/operacao/ordens-de-servico', icone: FileText, recurso: 'ordens_servico' },
  { rotulo: 'SOS', rota: '/sos', icone: Siren, recurso: 'sos' },
  { rotulo: 'Conversas', rota: '/atendimento', icone: IconeWhatsApp, recurso: 'atendimento' },
]

/**
 * Atalhos do celular: o que se usa toda hora fica no alcance do polegar.
 * Some no computador, onde o menu lateral já está sempre à vista. A barra de
 * ações de uma tela (OS, recepção) passa por cima dela quando existe.
 */
export function BarraAtalhos({ aoAbrirMenu }: { aoAbrirMenu: () => void }) {
  const { podeVer } = usePermissoes()
  const sos = useIndicadoresSOS(podeVer('sos'))
  const aguardando = sos.data && sos.data.ok !== false ? (sos.data.aguardando ?? 0) : 0
  const itens = ATALHOS.filter((a) => a.recurso === null || podeVer(a.recurso))
  const { pathname } = useLocation()
  const trilho = useRef<HTMLElement>(null)
  const marcador = useMarcador({ trilho, seletor: '[aria-current="page"]', eixo: 'x', chave: pathname })
  /* O desenho afunda sob o dedo; o alvo do toque fica do mesmo tamanho. */
  const item =
    'relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[12px] transition-colors duration-150 active:bg-surface-2 [&_svg]:transition-transform [&_svg]:duration-150 [&_svg]:ease-out active:[&_svg]:scale-[0.88]'

  return (
    <nav
      ref={trilho}
      aria-label="Atalhos"
      className="fixed inset-x-0 bottom-0 pb-[env(safe-area-inset-bottom)] z-30 flex border-t border-line bg-surface lg:hidden"
    >
      <span
        ref={marcador}
        aria-hidden
        className="pointer-events-none absolute top-0 left-0 z-10 h-0.5 w-[100px] origin-left bg-accent opacity-0 transition-transform duration-[220ms] ease-out"
      />
      {itens.map((a) => (
        <NavLink
          key={a.rota}
          to={a.rota}
          className={({ isActive }) => cn(item, isActive ? 'font-semibold text-ink' : 'text-ink-3')}
        >
            <>
              <a.icone aria-hidden className="size-5" />
              {a.rotulo}
              {a.rota === '/sos' && aguardando > 0 && (
                <span
                  className="num absolute top-1.5 left-[calc(50%+6px)] min-w-4 rounded-sm bg-accent px-1 text-center text-[11px] leading-4 font-semibold text-on-accent"
                  aria-label={`${aguardando} aguardando mecânico`}
                >
                  {aguardando}
                </span>
              )}
            </>
        </NavLink>
      ))}
      <button type="button" onClick={aoAbrirMenu} className={cn(item, 'text-ink-3')}>
        <Menu aria-hidden className="size-5" />
        Menu
      </button>
    </nav>
  )
}
