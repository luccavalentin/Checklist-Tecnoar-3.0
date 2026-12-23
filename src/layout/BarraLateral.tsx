import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { ChevronRight, LogOut, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { LogoNegativo } from '@/componentes/marca/Logo'
import { Confirmacao } from '@/componentes/ui/Sobreposicoes'
import { useMarcador } from '@/componentes/ui/useMarcador'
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
  const grupoAtivo = useMemo(() => grupoDaRota(pathname)?.id, [pathname])
  const [abertos, setAbertos] = useState<string[]>(lerGruposAbertos)
  /** Grupo que o menu abriu sozinho, para acompanhar a tela. */
  const abertoSozinho = useRef<string | null>(null)
  /** Grupo que a pessoa acabou de abrir: só os itens dele entram com movimento. */
  const [recemAberto, setRecemAberto] = useState<string | null>(null)
  const [dica, setDica] = useState<{ texto: string; y: number } | null>(null)
  const [confirmandoSaida, setConfirmandoSaida] = useState(false)
  const [saindo, setSaindo] = useState(false)

  async function confirmarSaida() {
    setSaindo(true)
    await sair()
    setSaindo(false)
    setConfirmandoSaida(false)
    navegar('/entrar', { replace: true })
  }

  /* Entrou numa tela: o grupo dela abre. O que tinha sido aberto por esse mesmo
     motivo fecha, senão o menu cresce a cada visita. Escolha da pessoa fica. */
  useLayoutEffect(() => {
    if (!grupoAtivo) return
    const anterior = abertoSozinho.current
    const jaAberto = abertos.includes(grupoAtivo)
    if (anterior === grupoAtivo || (jaAberto && !anterior)) return
    abertoSozinho.current = jaAberto ? null : grupoAtivo
    setAbertos((atual) => {
      const base = atual.filter((g) => g !== anterior)
      return base.includes(grupoAtivo) ? base : [...base, grupoAtivo]
    })
    // Só a troca de tela decide; abrir e fechar à mão não passa por aqui.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grupoAtivo])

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
      /* O que o menu abriu sozinho não vira escolha da pessoa. */
      localStorage.setItem(CHAVE_GRUPOS, JSON.stringify(abertos.filter((g) => g !== abertoSozinho.current)))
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

  const marcador = useMarcador({
    trilho: menu,
    seletor: '[aria-current="page"]',
    eixo: 'y',
    chave: `${recolhido}${pathname}`,
  })

  /* A ponta esmaece só do lado em que há item escondido. */
  useEffect(() => {
    const nav = menu.current
    if (!nav) return
    const medir = () => {
      nav.style.setProperty('--menu-topo', nav.scrollTop > 4 ? '28px' : '0px')
      nav.style.setProperty('--menu-fim', nav.scrollTop + nav.clientHeight < nav.scrollHeight - 4 ? '28px' : '0px')
    }
    medir()
    nav.addEventListener('scroll', medir, { passive: true })
    const observador = new ResizeObserver(medir)
    observador.observe(nav)
    for (const filho of nav.children) observador.observe(filho)
    return () => {
      nav.removeEventListener('scroll', medir)
      observador.disconnect()
    }
  }, [recolhido])

  function alternar(id: string) {
    if (abertoSozinho.current === id) abertoSozinho.current = null
    setRecemAberto(abertos.includes(id) ? null : id)
    setAbertos((atual) => (atual.includes(id) ? atual.filter((g) => g !== id) : [...atual, id]))
  }

  const linha = (isActive: boolean) =>
    cn(
      'relative flex items-center rounded-md transition-[background-color,color,scale] duration-150 ease-out',
      'origin-left active:scale-[0.975] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan',
      isActive
        ? 'font-semibold text-menu-aba-tinta'
        : 'text-menu-tinta hover:bg-menu-ativo hover:text-white active:bg-menu-ativo',
    )

  /** A aba do item aberto: uma peça só, que anda até a tela escolhida. */
  const aba = (
    <span
      ref={marcador}
      aria-hidden
      className={cn(
        'pointer-events-none absolute top-0 right-0 rounded-l-md bg-menu-aba opacity-0',
        'transition-transform duration-[220ms] ease-out',
        recolhido ? 'left-2.5' : 'left-3',
      )}
    />
  )

  const contador = (rota: string) =>
    rota === '/sos' ? { n: sosAguardando, dica: `${sosAguardando} aguardando mecânico` }
    : rota === '/atendimento' ? { n: conversasEsperando, dica: `${conversasEsperando} conversas aguardando a equipe` }
    : null

  function mostrarDica(alvo: HTMLElement, rotulo: string) {
    const r = alvo.getBoundingClientRect()
    setDica({ texto: semNumeracao(rotulo), y: r.top + r.height / 2 })
  }

  if (recolhido) {
    const itens = grupos.flatMap((g) => achatarMenu(g.itens))

    return (
      <div className="topo-seguro flex h-full flex-col bg-menu">
        <div className="flex h-15 shrink-0 items-center justify-center px-2">
          <NavLink to="/visao-geral" aria-label="Tecnoar — Visão Geral">
            <LogoNegativo altura={20} />
          </NavLink>
        </div>

        <nav
          ref={menu}
          aria-label="Navegação principal recolhida"
          onScroll={() => setDica(null)}
          className="menu-rolagem relative flex-1 overflow-y-auto px-2.5 pb-4"
        >
          {aba}
          {grupos.map((g, i) => (
            <ul key={g.id} className={cn('flex flex-col items-center gap-0.5 py-2', i > 0 && 'border-t border-white/10')}>
              {achatarMenu(g.itens).map((item) => {
                const conta = contador(item.rota)
                return (
                  <li key={item.rota}>
                    <NavLink
                      to={item.rota}
                      end={itens.some((o) => o.rota.startsWith(`${item.rota}/`))}
                      onMouseEnter={(e) => mostrarDica(e.currentTarget, item.rotulo)}
                      onFocus={(e) => mostrarDica(e.currentTarget, item.rotulo)}
                      onMouseLeave={() => setDica(null)}
                      onBlur={() => setDica(null)}
                      aria-label={conta?.n ? `${semNumeracao(item.rotulo)}, ${conta.dica}` : semNumeracao(item.rotulo)}
                      className={({ isActive }) => cn(linha(isActive), 'relative size-10 justify-center')}
                    >
                      <item.icone aria-hidden className="size-[18px]" strokeWidth={1.75} />
                      {Boolean(conta?.n) && (
                        <span aria-hidden className="absolute top-1.5 right-1.5 size-2 rounded-full bg-accent in-aria-[current=page]:bg-menu-aba-tinta" />
                      )}
                    </NavLink>
                  </li>
                )
              })}
            </ul>
          ))}
        </nav>

        {/* O nome aparece na hora, ao lado do ícone; quem lê a tela já o tem no link. */}
        {dica && (
          <span
            aria-hidden
            style={{ top: dica.y }}
            className="pointer-events-none fixed left-[72px] z-40 -translate-y-1/2 rounded-md bg-menu px-3 py-1.5 text-[13.5px] font-medium whitespace-nowrap text-white shadow-e2 ring-1 ring-white/15"
          >
            {dica.texto}
          </span>
        )}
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

      <nav ref={menu} aria-label="Navegação principal" className="menu-rolagem relative flex-1 overflow-y-auto px-3 pt-2 pb-4">
        {aba}
        <ul className="flex flex-col gap-3">
          {grupos.map((grupo) => {
            const fixo = grupo.id === 'inicio'
            const aberto = fixo || abertos.includes(grupo.id)
            /* Grupo fechado guarda a tela em uso à vista: só ela continua na lista. */
            const itens = aberto ? grupo.itens : grupo.id === grupoAtivo ? soOAberto(grupo.itens, pathname) : []
            /* Fechado, o grupo responde pelo que espera lá dentro. */
            const esperando = aberto ? 0 : grupo.itens.reduce((n, i) => n + (contador(i.rota)?.n ?? 0), 0)

            return (
              <li key={grupo.id} className="flex flex-col gap-0.5">
                {!fixo && (
                  <button
                    type="button"
                    onClick={() => alternar(grupo.id)}
                    aria-expanded={aberto}
                    className={cn(
                      'group/nome flex min-h-9 items-center gap-2 rounded-md px-2.5 text-[13px] font-medium max-lg:min-h-11',
                      'origin-left transition-[background-color,color,scale] duration-150 ease-out hover:bg-menu-ativo hover:text-white active:scale-[0.975]',
                      'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan',
                      aberto || grupo.id === grupoAtivo ? 'text-white' : 'text-menu-apagado',
                    )}
                  >
                    {grupo.rotulo}
                    {esperando > 0 && (
                      <span className="num ml-auto font-mono text-[12.5px] font-semibold text-[#ff8a4c]" aria-label={`${esperando} aguardando`}>
                        {esperando}
                      </span>
                    )}
                    <ChevronRight
                      aria-hidden
                      className={cn(
                        'size-3.5 text-menu-apagado transition-[rotate,color] duration-200 ease-out group-hover/nome:text-white',
                        !esperando && 'ml-auto',
                        aberto && 'rotate-90',
                      )}
                    />
                  </button>
                )}

                {itens.length > 0 && (
                  <ul className={cn('flex flex-col gap-0.5', recemAberto === grupo.id && 'grupo-abrindo')}>
                    {itens.map((item) => {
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
                            <item.icone aria-hidden className="size-[17px] shrink-0" strokeWidth={1.75} />
                            <span className="min-w-0 truncate">{semNumeracao(item.rotulo)}</span>
                            {conta && conta.n > 0 && (
                              /* Contagem em texto, não pastilha: o laranja fica só para a ação principal. */
                              <span
                                className={cn(
                                  'num ml-auto font-mono text-[12.5px] font-semibold',
                                  /* Sobre a aba laranja o número laranja sumiria: ali vale a cor do texto. */
                                  item.rota === '/sos' && pathname !== '/sos' && 'text-[#ff8a4c]',
                                )}
                                aria-label={conta.dica}
                              >
                                {conta.n}
                              </span>
                            )}
                          </NavLink>
                          {item.subitens && item.subitens.length > 0 && (
                            <ul className="mt-0.5 flex flex-col">
                              {item.subitens.map((subitem) => (
                                /* O fio desce do ícone de cima e se interrompe sob a aba laranja. */
                                <li
                                  key={subitem.rota}
                                  className="relative pt-0.5 before:absolute before:inset-y-0 before:left-[18px] before:w-px before:bg-white/15 has-aria-[current=page]:before:hidden"
                                >
                                  <NavLink
                                    to={subitem.rota}
                                    onClick={aoNavegar}
                                    className={({ isActive }) =>
                                      cn(linha(isActive), 'ml-7 min-h-8 px-[11px] py-1 text-[13.5px] max-lg:min-h-11')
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
          className="flex min-h-9 w-full items-center origin-left gap-3 rounded-md px-2.5 text-sm text-menu-tinta transition-[background-color,color,scale] duration-150 ease-out hover:bg-menu-ativo hover:text-white active:scale-[0.975] max-lg:min-h-11"
        >
          <LogOut aria-hidden className="size-[17px] shrink-0" strokeWidth={1.75} />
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

/** Só o caminho até a tela em uso, para o grupo fechado. */
function soOAberto(itens: ItemMenu[], pathname: string): ItemMenu[] {
  const dentro = (rota: string) => pathname === rota || pathname.startsWith(`${rota}/`)
  const candidatos = achatarMenu(itens).filter((i) => dentro(i.rota))
  /* A rota mais comprida é a mais exata: "/sos/chamados" ganha de "/sos". */
  const atual = candidatos.sort((a, b) => b.rota.length - a.rota.length)[0]
  if (!atual) return []
  const pai = itens.find((i) => i.rota === atual.rota || i.subitens?.some((s) => s.rota === atual.rota))
  return pai ? [{ ...pai, subitens: pai.subitens?.filter((s) => s.rota === atual.rota) }] : []
}

function semNumeracao(rotulo: string): string {
  return rotulo.replace(/^\d{2}\s+/, '')
}

function achatarMenu(itens: ItemMenu[]): ItemMenu[] {
  return itens.flatMap((item) => [item, ...(item.subitens ? achatarMenu(item.subitens) : [])])
}
