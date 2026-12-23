import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { ChevronRight, LogOut, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { LogoNegativo } from '@/componentes/marca/Logo'
import { Confirmacao } from '@/componentes/ui/Sobreposicoes'
import { useAuth } from '@/auth/AuthProvider'
import { NAVEGACAO, grupoDaRota, type ItemMenu } from './navegacao'
import { usePermissoes } from '@/permissoes/PermissoesProvider'
import { useAtendimentosEsperando } from '@/paginas/atendimento/dados'
import { useIndicadoresSOS } from '@/paginas/sos/comum'

const CHAVE_GRUPOS = 'tecnoar.menu.grupos'

function lerGruposAbertos(): string[] {
  try {
    const bruto = localStorage.getItem(CHAVE_GRUPOS)
    if (bruto) {
      const v = JSON.parse(bruto)
      if (Array.isArray(v)) return v.filter((x) => typeof x === 'string')
    }
  } catch {
    /* ignora */
  }
  return ['inicio', 'cadastros', 'operacao']
}

export function BarraLateral({
  aoNavegar,
  recolhido = false,
}: {
  aoNavegar?: () => void
  recolhido?: boolean
}) {
  const { pathname } = useLocation()
  const navegar = useNavigate()
  const { sair } = useAuth()
  const { podeVer, carregando } = usePermissoes()
  // Mesma consulta do alerta global (mesmo cache): não gera requisição a mais.
  const indicadoresSos = useIndicadoresSOS(podeVer('sos'))
  const sosAguardando = indicadoresSos.data && indicadoresSos.data.ok !== false ? indicadoresSos.data.aguardando ?? 0 : 0
  const conversasEsperando = useAtendimentosEsperando(podeVer('atendimento'))
  const [abertos, setAbertos] = useState<string[]>(lerGruposAbertos)
  const [confirmandoSaida, setConfirmandoSaida] = useState(false)
  const [saindo, setSaindo] = useState(false)

  async function confirmarSaida() {
    setSaindo(true)
    await sair()
    setSaindo(false)
    setConfirmandoSaida(false)
    navegar('/entrar', { replace: true })
  }

  const grupoAtivo = useMemo(() => grupoDaRota(pathname)?.id, [pathname])

  /** `recurso: null` é público; senão vale o recurso ou qualquer alternativa. */
  const liberado = useCallback(
    (i: ItemMenu) =>
      i.recurso === null || podeVer(i.recurso) || (i.recursosAlternativos?.some((r) => podeVer(r)) ?? false),
    [podeVer],
  )

  const grupos = useMemo(
    () =>
      NAVEGACAO.map((g) => ({
        ...g,
        itens: g.itens
          .map((i) => ({
            ...i,
            subitens: i.subitens?.filter(liberado),
          }))
          .filter((i) => liberado(i) || (i.subitens?.length ?? 0) > 0),
      }))
        .filter((g) => g.itens.length > 0)
        .sort((a, b) => posicaoGrupo(a.id) - posicaoGrupo(b.id)),
    [liberado],
  )

  useEffect(() => {
    try {
      localStorage.setItem(CHAVE_GRUPOS, JSON.stringify(abertos))
    } catch {
      /* ignora */
    }
  }, [abertos])

  /* O item da tela aberta fica sempre à vista: aceso fora da área visível não
     diz a ninguém onde ele está. Rola só o menu, nunca a página. */
  const menu = useRef<HTMLElement>(null)
  useEffect(() => {
    const nav = menu.current
    const item = nav?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!nav || !item) return
    const n = nav.getBoundingClientRect()
    const i = item.getBoundingClientRect()
    if (i.top < n.top + 40 || i.bottom > n.bottom - 24) nav.scrollTop += i.top - n.top - n.height / 2
  }, [pathname, recolhido, grupos])

  function alternar(id: string) {
    setAbertos((atual) => (atual.includes(id) ? atual.filter((g) => g !== id) : [...atual, id]))
  }

  const linha = (isActive: boolean) =>
    cn(
      'flex items-center rounded-md transition-colors',
      isActive
        ? 'bg-menu-ativo font-medium text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]'
        : 'text-menu-tinta hover:bg-menu-ativo/60 hover:text-white',
    )

  const contador = (rota: string) =>
    rota === '/sos' ? { n: sosAguardando, dica: `${sosAguardando} aguardando mecânico` }
    : rota === '/atendimento' ? { n: conversasEsperando, dica: `${conversasEsperando} conversas aguardando a equipe` }
    : null

  if (recolhido) {
    const itens = grupos.flatMap((g) => achatarMenu(g.itens))

    return (
      <div className="topo-seguro flex h-full flex-col bg-menu">
        <div className="flex h-15 shrink-0 items-center justify-center px-2">
          <NavLink to="/visao-geral" aria-label="Tecnoar — Visão Geral">
            <LogoNegativo altura={20} />
          </NavLink>
        </div>

        <nav ref={menu} aria-label="Navegação principal recolhida" className="menu-rolagem flex-1 overflow-y-auto px-2.5 pb-4">
          {grupos.map((g, i) => (
            <ul key={g.id} className={cn('flex flex-col items-center gap-0.5 py-2', i > 0 && 'border-t border-white/10')}>
              {achatarMenu(g.itens).map((item) => {
                const conta = contador(item.rota)
                return (
                  <li key={item.rota}>
                    <NavLink
                      to={item.rota}
                      end={itens.some((o) => o.rota.startsWith(`${item.rota}/`))}
                      title={semNumeracao(item.rotulo)}
                      aria-label={conta?.n ? `${semNumeracao(item.rotulo)}, ${conta.dica}` : semNumeracao(item.rotulo)}
                      className={({ isActive }) => cn(linha(isActive), 'relative size-10 justify-center')}
                    >
                      <item.icone aria-hidden className="size-[18px]" strokeWidth={1.75} />
                      {Boolean(conta?.n) && (
                        <span aria-hidden className="absolute top-1.5 right-1.5 size-2 rounded-full bg-accent" />
                      )}
                    </NavLink>
                  </li>
                )
              })}
            </ul>
          ))}
        </nav>
      </div>
    )
  }

  return (
    /* No app instalado do iPhone o topo fica sob o relógio e a bateria. */
    <div className="topo-seguro flex h-full flex-col bg-menu">
      <div className="flex h-15 shrink-0 items-center justify-between px-5">
        <NavLink to="/visao-geral" onClick={aoNavegar} aria-label="Tecnoar — Visão Geral">
          <LogoNegativo altura={34} />
        </NavLink>
        {aoNavegar && (
          <button
            type="button"
            aria-label="Fechar menu"
            onClick={aoNavegar}
            className="-mr-2 flex size-11 items-center justify-center rounded-md text-menu-tinta hover:text-white lg:hidden"
          >
            <X className="size-5" />
          </button>
        )}
      </div>

      <nav ref={menu} aria-label="Navegação principal" className="menu-rolagem flex-1 overflow-y-auto px-3 pt-2 pb-4">
        <ul className="flex flex-col gap-3">
          {grupos.map((grupo) => {
            // A rota em uso nunca some por causa do estado do menu.
            const aberto = abertos.includes(grupo.id) || grupo.id === grupoAtivo
            const fixo = grupo.id === 'inicio'

            return (
              <li key={grupo.id} className="flex flex-col gap-0.5">
                {!fixo && (
                  <button
                    type="button"
                    onClick={() => alternar(grupo.id)}
                    aria-expanded={aberto}
                    className={cn(
                      'flex min-h-8 items-center justify-between rounded-md px-2.5 text-[12.5px] transition-colors hover:text-white max-lg:min-h-11',
                      grupo.id === grupoAtivo ? 'text-white' : 'text-menu-apagado',
                    )}
                  >
                    {grupo.rotulo}
                    <ChevronRight
                      aria-hidden
                      className={cn('size-3.5 transition-transform duration-150', aberto && 'rotate-90')}
                    />
                  </button>
                )}

                {(aberto || fixo) && (
                  <ul className="flex flex-col gap-0.5">
                    {grupo.itens.map((item) => {
                      const conta = contador(item.rota)
                      return (
                        <li key={item.rota}>
                          <NavLink
                            to={item.rota}
                            onClick={aoNavegar}
                            // "/sos" não fica aceso junto com "/sos/relatorios" e irmãos.
                            end={[...grupo.itens, ...(item.subitens ?? [])].some((o) => o.rota.startsWith(`${item.rota}/`))}
                            /* 44px no toque: a gaveta é usada de luva no pátio. */
                            className={({ isActive }) =>
                              cn(linha(isActive), 'min-h-9 gap-3 px-2.5 py-1.5 text-sm max-lg:min-h-11')
                            }
                          >
                            <item.icone aria-hidden className="size-[17px] shrink-0 opacity-80" strokeWidth={1.75} />
                            <span className="min-w-0 truncate">{semNumeracao(item.rotulo)}</span>
                            {conta && conta.n > 0 && (
                              /* Contagem em texto, não pastilha: o laranja fica só para a ação principal. */
                              <span
                                className={cn(
                                  'num ml-auto font-mono text-[12.5px] font-semibold',
                                  item.rota === '/sos' ? 'text-[#ff8a4c]' : 'text-white',
                                )}
                                aria-label={conta.dica}
                              >
                                {conta.n}
                              </span>
                            )}
                          </NavLink>
                          {item.subitens && item.subitens.length > 0 && (
                            <ul className="mt-0.5 flex flex-col gap-0.5">
                              {item.subitens.map((subitem) => (
                                <li key={subitem.rota}>
                                  <NavLink
                                    to={subitem.rota}
                                    onClick={aoNavegar}
                                    className={({ isActive }) =>
                                      cn(linha(isActive), 'min-h-8 py-1 pr-2.5 pl-[39px] text-[13.5px] max-lg:min-h-11')
                                    }
                                  >
                                    <span className="truncate">{semNumeracao(subitem.rotulo)}</span>
                                  </NavLink>
                                </li>
                              ))}
                            </ul>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
      </nav>

      {carregando && <p className="px-5 pb-2 text-[13px] text-menu-apagado">Carregando permissões…</p>}

      <div className="area-segura shrink-0 border-t border-white/10 px-3 py-2">
        <button
          type="button"
          onClick={() => setConfirmandoSaida(true)}
          className="flex min-h-9 w-full items-center gap-3 rounded-md px-2.5 text-sm text-menu-tinta transition-colors hover:bg-menu-ativo/60 hover:text-white max-lg:min-h-11"
        >
          <LogOut aria-hidden className="size-[17px] shrink-0 opacity-80" strokeWidth={1.75} />
          Sair
        </button>
      </div>

      <Confirmacao
        aberto={confirmandoSaida}
        aoFechar={() => setConfirmandoSaida(false)}
        aoConfirmar={() => void confirmarSaida()}
        titulo="Sair do sistema?"
        descricao="Você voltará para a tela de login. Nada em andamento será perdido."
        rotuloConfirmar="Sair"
        carregando={saindo}
      />
    </div>
  )
}

/**
 * O cadastro do menu numera os passos da operação ("01 Recepção") para dar a
 * ordem do fluxo. Na tela a ordem já se vê pela posição; o número na frente
 * de cada item só repete isso e vira ruído de leitura.
 */
/**
 * Ordem do menu pelo uso do dia: primeiro o que a oficina toca toda hora
 * (pátio e OS), depois o socorro, a gestão e, por último, os cadastros e o
 * sistema, que se abrem de vez em quando. Grupo novo vai para antes do Sistema.
 */
const ORDEM_GRUPOS = ['inicio', 'operacao', 'sos', 'relacionamento', 'comercial', 'gestao', 'inteligencia', 'cadastros', 'sistema']
function posicaoGrupo(id: string): number {
  const i = ORDEM_GRUPOS.indexOf(id)
  return i === -1 ? ORDEM_GRUPOS.length - 1.5 : i
}

function semNumeracao(rotulo: string): string {
  return rotulo.replace(/^\d{2}\s+/, '')
}

function achatarMenu(itens: ItemMenu[]): ItemMenu[] {
  return itens.flatMap((item) => [item, ...(item.subitens ? achatarMenu(item.subitens) : [])])
}
