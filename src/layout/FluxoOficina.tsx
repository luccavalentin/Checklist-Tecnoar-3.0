import { Fragment } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { usePermissoes } from '@/permissoes/PermissoesProvider'
import { TODOS_ITENS } from './navegacao'

/** "01 Recepção" no cadastro do menu: o número é o passo do veículo na oficina. */
const PASSOS = TODOS_ITENS.flatMap((item) => {
  const passo = /^0?(\d+)\s+(.+)$/.exec(item.rotulo)
  return passo ? [{ ...item, numero: Number(passo[1]), nome: passo[2]! }] : []
}).sort((a, b) => a.numero - b.numero)

/**
 * O caminho do veículo dentro da oficina, da chegada à saída.
 *
 * Aparece só nas telas que são um passo desse caminho. Quem abre a tela vê de
 * onde o veículo vem e para onde vai, e troca de passo daqui mesmo.
 */
export function FluxoOficina() {
  const { pathname } = useLocation()
  const { podeVer } = usePermissoes()
  const passos = PASSOS.filter((p) => !p.recurso || podeVer(p.recurso))
  if (passos.length < 2 || !passos.some((p) => pathname === p.rota)) return null

  return (
    <nav aria-label="Caminho do veículo na oficina" className="border-b border-line bg-surface print:hidden">
      <ol className="mx-auto flex max-w-[1760px] items-center px-4 sm:px-6">
        {passos.map((p, i) => (
          <Fragment key={p.rota}>
            {i > 0 && <li aria-hidden className="h-px min-w-2 flex-1 bg-line-strong sm:max-w-14" />}
            <li className="shrink-0">
              <NavLink
                to={p.rota}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-11 items-center gap-2 px-1.5 text-[13.5px] whitespace-nowrap transition-colors duration-150 sm:px-2.5',
                    isActive ? 'font-semibold text-ink' : 'text-ink-3 hover:text-ink',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      aria-hidden
                      className={cn(
                        'num flex size-6 items-center justify-center rounded-sm border text-[12.5px] font-semibold',
                        isActive ? 'border-ink bg-ink text-surface' : 'border-line-strong bg-surface',
                      )}
                    >
                      {i + 1}
                    </span>
                    {/* No celular só o passo atual leva o nome; os outros são o número. */}
                    <span className={cn(!isActive && 'max-md:sr-only')}>{p.nome}</span>
                  </>
                )}
              </NavLink>
            </li>
          </Fragment>
        ))}
      </ol>
    </nav>
  )
}
