import { useCallback, useEffect, useRef, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Bell, HelpCircle, Menu, Moon, PanelLeftClose, PanelLeftOpen, Search, Sun } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useAuth } from '@/auth/AuthProvider'
import { useTema } from '@/tema/TemaProvider'
import { useTrocarTema } from '@/tema/useTrocarTema'
import { BotaoIcone } from '@/componentes/ui/Botao'
import { BarraAtalhos } from './BarraAtalhos'
import { BarraLateral } from './BarraLateral'
import { BuscaGlobal } from './BuscaGlobal'
import { CentralAjuda } from './CentralAjuda'
import { MenuConta } from './MenuConta'
import { PainelNotificacoes, useNaoLidas } from './PainelNotificacoes'
import { IndicadorOffline } from './StatusApp'
import { EnviosPendentes } from './EnviosPendentes'
import { FluxoOficina } from './FluxoOficina'
import { AlertaSOS, IndicadorSOS } from './AlertaSOS'
import { ConviteNotificacoes, useNotificacoesDoAparelho } from '@/notificacoes/NotificacoesDoAparelho'
import '@/busca/fonteNavegacao'

const CHAVE_MENU_RECOLHIDO = 'tecnoar.menu.recolhido'

function lerMenuRecolhido(): boolean {
  try {
    const guardado = localStorage.getItem(CHAVE_MENU_RECOLHIDO)
    /* Sem escolha da pessoa, tela estreita começa com o menu em ícones. */
    return guardado === null ? window.innerWidth < 1280 : guardado === '1'
  } catch {
    return false
  }
}

export function AppShell() {
  const { usuario } = useAuth()
  const { tema, definirTema } = useTema()
  const { escuro, trocar } = useTrocarTema()
  const { pathname } = useLocation()

  const [gaveta, setGaveta] = useState<'fechada' | 'aberta' | 'saindo'>('fechada')
  const [menuRecolhido, setMenuRecolhido] = useState(lerMenuRecolhido)
  const [buscaAberta, setBuscaAberta] = useState(false)
  const [notificacoesAbertas, setNotificacoesAbertas] = useState(false)
  const [ajudaAberta, setAjudaAberta] = useState(false)

  const naoLidas = useNaoLidas(usuario?.id)
  useNotificacoesDoAparelho(usuario?.id, naoLidas.data)
  const temaSincronizado = useRef(false)

  // Na primeira carga do perfil, a preferência salva no servidor prevalece.
  useEffect(() => {
    if (!usuario || temaSincronizado.current) return
    temaSincronizado.current = true
    if (usuario.tema !== tema) definirTema(usuario.tema)
  }, [usuario, tema, definirTema])

  // Atalho global de busca.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setBuscaAberta(true)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  /* A gaveta sai antes de sumir: sem a volta, parece que a tela piscou. */
  const fecharGaveta = useCallback(() => setGaveta((g) => (g === 'aberta' ? 'saindo' : g)), [])

  useEffect(fecharGaveta, [pathname, fecharGaveta])

  useEffect(() => {
    if (gaveta === 'fechada') return
    if (gaveta === 'saindo') {
      const t = setTimeout(() => setGaveta('fechada'), 180)
      return () => clearTimeout(t)
    }
    const aoTeclar = (e: KeyboardEvent) => e.key === 'Escape' && fecharGaveta()
    document.addEventListener('keydown', aoTeclar)
    return () => document.removeEventListener('keydown', aoTeclar)
  }, [gaveta, fecharGaveta])

  useEffect(() => {
    try {
      localStorage.setItem(CHAVE_MENU_RECOLHIDO, menuRecolhido ? '1' : '0')
    } catch {
      /* ignora */
    }
  }, [menuRecolhido])

  return (
    <div className="flex min-h-dvh bg-canvas">
      {/* Navegação — fixa no desktop, gaveta no mobile */}
      <aside
        className={cn(
          'hidden shrink-0 transition-[width] duration-200 lg:block',
          menuRecolhido ? 'w-[64px]' : 'w-[248px]',
        )}
      >
        <div
          className={cn(
            'fixed inset-y-0 z-30 transition-[width] duration-200',
            menuRecolhido ? 'w-[64px]' : 'w-[248px]',
          )}
        >
          <BarraLateral recolhido={menuRecolhido} />
        </div>
      </aside>

      {gaveta !== 'fechada' && (
        <div className="fixed inset-0 z-50 overflow-hidden lg:hidden">
          <div
            className={cn('absolute inset-0 bg-overlay', gaveta === 'saindo' ? 'fundo-saindo' : 'fundo-entrando')}
            onClick={fecharGaveta}
            aria-hidden
          />
          <div
            className={cn(
              'relative h-dvh w-72 max-w-[85vw] shadow-e3',
              gaveta === 'saindo' ? 'gaveta-saindo' : 'gaveta-entrando',
            )}
          >
            <BarraLateral aoNavegar={fecharGaveta} />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* No app instalado do iPhone a tela começa sob o relógio e a bateria:
            o cabeçalho cresce essa faixa para os botões ficarem abaixo dela. */}
        <header className="topo-seguro sticky top-0 z-30 flex h-[calc(3.75rem+env(safe-area-inset-top))] shrink-0 items-center gap-2 border-b border-line bg-surface px-3 sm:gap-3 sm:px-5">
          <div className="lg:hidden">
            <BotaoIcone rotulo="Abrir menu" onClick={() => setGaveta('aberta')}>
              <Menu />
            </BotaoIcone>
          </div>
          <div className="hidden lg:block">
            <BotaoIcone
              rotulo={menuRecolhido ? 'Abrir menu lateral' : 'Recolher menu lateral'}
              onClick={() => setMenuRecolhido((v) => !v)}
            >
              {menuRecolhido ? <PanelLeftOpen /> : <PanelLeftClose />}
            </BotaoIcone>
          </div>

          <button
            type="button"
            onClick={() => setBuscaAberta(true)}
            className={cn(
              'flex h-[38px] min-w-0 flex-1 items-center gap-2.5 rounded-md border border-line-strong bg-inset px-3 text-left max-lg:h-11 max-[359px]:justify-center max-[359px]:px-0',
              'transition-[border-color,background-color] duration-150 hover:border-ink-3 active:bg-surface-2 sm:max-w-xl',
            )}
          >
            <Search aria-hidden className="size-[15px] shrink-0 text-ink-3" />
            <span className="hidden truncate text-sm text-ink-3 sm:block">
              Buscar placa, OS, cliente ou produto
            </span>
            <span className="truncate text-sm text-ink-3 max-[359px]:sr-only sm:hidden">Buscar…</span>
            <kbd className="num ml-auto hidden shrink-0 rounded border border-line px-1.5 py-0.5 text-[12.5px] text-ink-3 sm:block">
              Ctrl K
            </kbd>
          </button>

          <div className="ml-auto flex items-center gap-1 sm:gap-1.5">
            <IndicadorOffline />
            {usuario && <IndicadorSOS />}

            <div className="relative">
              <BotaoIcone rotulo="Notificações" onClick={() => setNotificacoesAbertas(true)}>
                <Bell />
              </BotaoIcone>
              {(naoLidas.data ?? 0) > 0 && (
                <span
                  aria-hidden
                  className="num absolute -top-0.5 -right-0.5 flex min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[12px] leading-4 font-semibold text-on-accent"
                >
                  {naoLidas.data! > 99 ? '99+' : naoLidas.data}
                </span>
              )}
            </div>

            {/* No celular a troca fica no menu da conta: aqui em cima não cabe. */}
            <span className="hidden sm:block">
              <BotaoIcone rotulo={escuro ? 'Usar modo claro' : 'Usar modo escuro'} onClick={() => trocar(escuro ? 'claro' : 'escuro')}>
                {escuro ? <Sun /> : <Moon />}
              </BotaoIcone>
            </span>

            <BotaoIcone rotulo="Central de Ajuda" onClick={() => setAjudaAberta(true)}>
              <HelpCircle />
            </BotaoIcone>

            <span aria-hidden className="mx-1 hidden h-6 w-px bg-line sm:block" />

            <MenuConta />
          </div>
        </header>

        <FluxoOficina />

        {/* Medida máxima do conteúdo: acima de ~1760px a linha de leitura e as
            tabelas esticariam sem ganho nenhum. O teto centraliza em monitores
            ultralargos e não altera nada nas larguras usuais da oficina. */}
        <main className="mx-auto w-full min-w-0 max-w-[1760px] flex-1 px-4 pt-5 pb-24 sm:px-6 sm:pt-6 lg:pb-8">
          {/* Fotos presas por falta de sinal: some sozinho quando a fila zera. */}
          <div className="mb-4 empty:mb-0">
            <EnviosPendentes />
          </div>
          <Outlet />
        </main>
      </div>

      <BarraAtalhos aoAbrirMenu={() => setGaveta('aberta')} />

      {usuario && <ConviteNotificacoes usuarioId={usuario.id} />}
      {/* SOS novo avisa em qualquer tela — o componente só aparece para quem vê o SOS. */}
      {usuario && <AlertaSOS />}

      <BuscaGlobal aberto={buscaAberta} aoFechar={() => setBuscaAberta(false)} />
      {usuario && (
        <PainelNotificacoes
          aberto={notificacoesAbertas}
          aoFechar={() => {
            setNotificacoesAbertas(false)
            void naoLidas.refetch()
          }}
          usuarioId={usuario.id}
        />
      )}
      <CentralAjuda aberto={ajudaAberta} aoFechar={() => setAjudaAberta(false)} />
    </div>
  )
}
