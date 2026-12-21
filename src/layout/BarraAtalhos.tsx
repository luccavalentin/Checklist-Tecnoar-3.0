import { NavLink } from 'react-router-dom'
import { FileText, House, Menu, Siren } from 'lucide-react'
import { cn } from '@/lib/utils'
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
  const item = 'relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[12px]'

  return (
    <nav
      aria-label="Atalhos"
      className="fixed inset-x-0 bottom-0 pb-[env(safe-area-inset-bottom)] z-30 flex border-t border-line bg-surface lg:hidden"
    >
      {itens.map((a) => (
        <NavLink
          key={a.rota}
          to={a.rota}
          className={({ isActive }) => cn(item, isActive ? 'font-semibold text-ink' : 'text-ink-3')}
        >
          {({ isActive }) => (
            <>
              {isActive && <span aria-hidden className="absolute inset-x-4 top-0 h-0.5 bg-accent" />}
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
          )}
        </NavLink>
      ))}
      <button type="button" onClick={aoAbrirMenu} className={cn(item, 'text-ink-3')}>
        <Menu aria-hidden className="size-5" />
        Menu
      </button>
    </nav>
  )
}
