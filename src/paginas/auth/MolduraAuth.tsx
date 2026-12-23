import { useRef, type ReactNode } from 'react'
import { Monitor, Moon, Sun } from 'lucide-react'
import { Logo } from '@/componentes/marca/Logo'
import { useTema } from '@/tema/TemaProvider'
import { cn } from '@/lib/utils'
import { CircuitoPneumatico } from './CircuitoPneumatico'
import { usePalcoVivo } from './usePalcoVivo'
import './acesso.css'
import type { TemaInterface } from '@/tipos/db'

/** O seletor acompanha o palco: claro no tema claro, marinho no escuro. */
function SeletorTema() {
  const { tema, definirTema } = useTema()
  const opcoes: Array<{ v: TemaInterface; rotulo: string; icone: ReactNode }> = [
    { v: 'claro', rotulo: 'Tema claro', icone: <Sun /> },
    { v: 'escuro', rotulo: 'Tema escuro', icone: <Moon /> },
    { v: 'sistema', rotulo: 'Seguir o sistema', icone: <Monitor /> },
  ]

  return (
    <div
      role="radiogroup"
      aria-label="Tema da interface"
      className="flex gap-0.5 rounded-full bg-surface/70 p-1 ring-1 ring-line backdrop-blur-sm dark:bg-white/10 dark:ring-white/10"
    >
      {opcoes.map((o) => (
        <button
          key={o.v}
          type="button"
          role="radio"
          aria-checked={tema === o.v}
          aria-label={o.rotulo}
          title={o.rotulo}
          onClick={() => definirTema(o.v)}
          className={cn(
            'flex size-7 items-center justify-center rounded-full transition-colors [&_svg]:size-3.5',
            tema === o.v
              ? 'bg-surface text-ink shadow-e2 dark:bg-menu-ativo dark:text-menu-tinta dark:shadow-none'
              : 'text-ink-3 hover:text-ink dark:text-menu-apagado dark:hover:text-menu-tinta',
          )}
        >
          {o.icone}
        </button>
      ))}
    </div>
  )
}

/** Modulos realmente implantados — nada aqui e promessa de tela futura. */
const MODULOS = [
  'Recepção',
  'Ordens de Serviço',
  'Painel do Pátio',
  'Checklists técnicos',
  'Peças em Teste',
  'Garantias e Retornos',
]

/**
 * Moldura das telas de acesso.
 *
 * Duas tentativas ficaram pelo caminho e vale registrar por que.
 *
 * A primeira era um painel partido: marca a esquerda, formulario a direita,
 * borda entre os dois e uma fita em degrade na costura. Divisoria comunica
 * "duas coisas diferentes", e aqui so existe uma — entrar. Saiu.
 *
 * A segunda tirou a divisoria mas deixou o cartao sozinho sobre o fundo claro
 * do sistema, e a tela virou um formulario boiando no vazio: sem a metade da
 * marca, nada mais sustentava a largura.
 *
 * O que sustenta e o palco inteiro, que acompanha o tema: no escuro, o
 * marinho #0D1C33 em que a folha oficial da marca apresenta o logo negativo;
 * no claro, o fundo claro do sistema com o logo positivo (`<Logo>` escolhe a
 * versao; as cores do palco estao em acesso.css). Sobre ele, em camadas:
 * luz da marca, piso tecnico, circuito de ar, malha que so aparece sob o
 * ponteiro e um grao fino. Todo o movimento esta em acesso.css e em
 * usePalcoVivo; nenhuma camada decorativa recebe toque nem existe para o
 * leitor de tela, e o formulario nasce visivel mesmo que nada disso rode.
 */
export function MolduraAuth({
  sobretitulo,
  titulo,
  descricao,
  children,
  rodape,
}: {
  sobretitulo: string
  titulo: string
  descricao?: string
  children: ReactNode
  rodape?: ReactNode
}) {
  const raiz = useRef<HTMLDivElement>(null)
  usePalcoVivo(raiz)

  return (
    <div ref={raiz} className="acesso relative flex min-h-dvh flex-col overflow-hidden">
      {/* Plano mais distante: duas lavagens da marca, fracas de proposito —
          fortes, o ciano tinge o marinho de petroleo e o laranja de marrom. */}
      <div aria-hidden className="acesso-fundo pointer-events-none absolute inset-0">
        <div
          className="acesso-respira absolute -top-[30rem] -left-[22rem] size-[1100px] rounded-full"
          style={{
            background: 'radial-gradient(circle, var(--palco-ciano) 0%, transparent 58%)',
            ['--respiro-min' as string]: 0.1,
            ['--respiro-max' as string]: 0.16,
          }}
        />
        <div
          className="acesso-respira absolute -right-[26rem] -bottom-[30rem] size-[940px] rounded-full"
          style={{
            background: 'radial-gradient(circle, var(--c-accent) 0%, transparent 60%)',
            animationDelay: '6s',
            ['--respiro-min' as string]: 0.1,
            ['--respiro-max' as string]: 0.16,
          }}
        />
      </div>

      <div aria-hidden className="acesso-piso pointer-events-none absolute inset-x-0 bottom-0" />
      <div aria-hidden className="acesso-malha pointer-events-none absolute inset-0" />
      <div aria-hidden className="acesso-foco pointer-events-none absolute inset-0" />

      <CircuitoPneumatico />

      <div aria-hidden className="acesso-varredura pointer-events-none absolute inset-x-0" />
      <div aria-hidden className="acesso-grao pointer-events-none absolute inset-0" />

      <div className="acesso-topo relative z-10 flex justify-end px-5 pt-[calc(1.25rem+env(safe-area-inset-top))] sm:px-8">
        <div className="acesso-sobe-1">
          <SeletorTema />
        </div>
      </div>

      <main className="relative flex flex-1 flex-col items-center justify-center px-5 py-5 sm:px-8">
        <div className="acesso-conteudo flex w-full max-w-[27rem] flex-col items-center">
          {/* A marca cresce com a tela: no celular divide espaco com o
              formulario, no desktop e o que da escala ao palco. */}
          <span className="acesso-marca relative inline-flex">
            <span aria-hidden className="acesso-halo pointer-events-none absolute" />
            <Logo altura={82} className="relative sm:!h-[96px] lg:!h-[98px]" />
            {/* Brilho recortado no vetor oficial: so passa luz onde ja ha marca. */}
            <span aria-hidden className="acesso-brilho pointer-events-none absolute inset-0" />
          </span>

          <span className="acesso-rotulo mt-4 flex items-center gap-3">
            <span aria-hidden className="acesso-leitura" />
            <span className="lbl text-ink-3 dark:text-menu-apagado">Sistema Operacional</span>
            <span aria-hidden className="acesso-leitura acesso-leitura-direita" />
          </span>

          {/* O cartao. Sem borda desenhada: o que o separa do palco e elevacao,
              um fio de luz no topo e o aro que acende do lado do ponteiro. */}
          <div className="acesso-cartao relative mt-7 w-full rounded-lg bg-surface p-7 shadow-e3 sm:mt-8 sm:p-9">
            <div className="flex flex-col gap-1.5">
              <span className="lbl">{sobretitulo}</span>
              <h1 className="font-display text-[26px] leading-tight font-semibold tracking-tight text-ink sm:text-[28px]">
                {titulo}
              </h1>
              {descricao && <p className="pt-1 text-sm leading-relaxed text-ink-3">{descricao}</p>}
            </div>

            <div className="pt-7">{children}</div>

            {/* O rodape da tela mora dentro do cartao: ele vem das paginas em
                tons de tinta sobre superficie clara, que sobre o marinho nao
                teriam contraste nenhum. */}
            {rodape && <div className="pt-7">{rodape}</div>}
          </div>
        </div>
      </main>

      {/* Uma cauda so, em tinta de menu. O que esta no ar continua escrito. */}
      <footer className="acesso-rodape relative flex flex-col items-center gap-2 px-5 pt-8 pb-[calc(1.5rem+env(safe-area-inset-bottom))] text-center sm:px-8">
        <p className="max-w-[46rem] text-[12.5px] leading-relaxed text-ink-3 dark:text-menu-apagado">
          {MODULOS.join(' · ')}
        </p>
        <span className="lbl text-ink-3 dark:text-menu-apagado">
          Tecnoar Freios · Freios pneumáticos e diagnóstico
        </span>
      </footer>
    </div>
  )
}
