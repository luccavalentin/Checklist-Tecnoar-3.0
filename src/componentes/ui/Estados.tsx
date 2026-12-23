import { useEffect, useState, type ReactNode } from 'react'
import { AlertTriangle, Inbox, Loader2, Lock, RefreshCw, WifiOff } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Botao } from './Botao'

/* ------------------------------------------------------------- Esqueleto */

export function Esqueleto({ className, largura }: { className?: string; largura?: string }) {
  return (
    <span
      aria-hidden
      className={cn('relative block overflow-hidden rounded bg-skeleton', className)}
      style={largura ? { width: largura } : undefined}
    >
      <span
        className="absolute inset-0 -translate-x-full bg-linear-to-r from-transparent via-white/12 to-transparent"
        style={{ animation: 'tec-brilho 1.5s infinite' }}
      />
    </span>
  )
}

const LARGURAS_ESQUELETO = ['58%', '88%', '72%', '80%', '46%', '64%', '76%', '52%']

export function EsqueletoLinhas({ linhas = 5, className }: { linhas?: number; className?: string }) {
  return (
    <div className={cn('flex flex-col gap-3', className)} role="status" aria-live="polite">
      {Array.from({ length: linhas }).map((_, i) => (
        <Esqueleto key={i} className="h-3" largura={LARGURAS_ESQUELETO[i % LARGURAS_ESQUELETO.length]} />
      ))}
      <span className="sr-only">Carregando…</span>
    </div>
  )
}

/* -------------------------------------------------------------- Moldura */

function Moldura({
  icone,
  titulo,
  descricao,
  acao,
  tom = 'neutro',
  compacto,
  className,
}: {
  icone: ReactNode
  titulo: string
  descricao?: ReactNode
  acao?: ReactNode
  tom?: 'neutro' | 'critico'
  compacto?: boolean
  className?: string
}) {
  /*
   * O vazio é uma linha da própria lista, alinhada à esquerda, com o caminho
   * ao lado. Sem caixa tracejada nem ícone grande no meio da tela: quem abriu
   * a lista quer saber o que fazer, não ver um desenho de caixa vazia.
   * O ícone só aparece no erro, pequeno, junto do título.
   */
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border border-line bg-surface text-left',
        compacto ? 'px-4 py-3.5' : 'px-5 py-5',
        /* Dentro de um painel a ficha já existe: outra borda vira caixa em caixa. */
        'in-data-painel:rounded-none in-data-painel:border-0 in-data-painel:bg-transparent in-data-painel:p-0',
        tom === 'critico' && 'border-crit/35',
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
        <p
          className={cn(
            'flex items-center gap-2 text-[15px] font-semibold',
            tom === 'critico' ? 'text-crit-ink' : 'text-ink',
          )}
        >
          {tom === 'critico' && (
            <span aria-hidden className="flex shrink-0 [&_svg]:size-4">
              {icone}
            </span>
          )}
          {titulo}
        </p>
        {descricao && <p className="max-w-prose text-sm leading-relaxed text-ink-2">{descricao}</p>}
      </div>
      {acao && <div className="flex shrink-0 flex-wrap gap-2">{acao}</div>}
    </div>
  )
}

/* ---------------------------------------------------------------- Vazio */

export function EstadoVazio({
  titulo = 'Nenhum registro',
  descricao,
  icone,
  acao,
  compacto,
  className,
}: {
  titulo?: string
  descricao?: ReactNode
  icone?: ReactNode
  acao?: ReactNode
  compacto?: boolean
  className?: string
}) {
  return (
    <Moldura
      icone={icone ?? <Inbox />}
      titulo={titulo}
      descricao={descricao}
      acao={acao}
      compacto={compacto}
      className={className}
    />
  )
}

/* ----------------------------------------------------------------- Erro */

export function EstadoErro({
  titulo = 'Não foi possível carregar',
  descricao,
  aoTentarNovamente,
  compacto,
  className,
}: {
  titulo?: string
  descricao?: ReactNode
  aoTentarNovamente?: () => void
  compacto?: boolean
  className?: string
}) {
  const semRede = typeof navigator !== 'undefined' && !navigator.onLine
  return (
    <Moldura
      tom="critico"
      icone={semRede ? <WifiOff /> : <AlertTriangle />}
      titulo={semRede ? 'Sem conexão' : titulo}
      descricao={
        semRede ? 'O dispositivo está offline. Reconecte para carregar as informações.' : descricao
      }
      compacto={compacto}
      className={className}
      acao={
        aoTentarNovamente && (
          <Botao variante="destrutivo" tamanho="sm" iconeInicio={<RefreshCw />} onClick={aoTentarNovamente}>
            Tentar novamente
          </Botao>
        )
      }
    />
  )
}

/* -------------------------------------------------------- Sem permissão */

export function EstadoSemPermissao({
  descricao = 'Seu perfil de acesso não inclui esta ação. Fale com o gestor responsável.',
  compacto,
  className,
}: {
  descricao?: ReactNode
  compacto?: boolean
  className?: string
}) {
  return (
    <Moldura
      icone={<Lock />}
      titulo="Acesso restrito"
      descricao={descricao}
      compacto={compacto}
      className={className}
    />
  )
}

/* ----------------------------------------------------------- Carregando */

export function EstadoCarregando({ rotulo = 'Carregando…', className }: { rotulo?: string; className?: string }) {
  return (
    <div role="status" aria-live="polite" className={cn('flex flex-col gap-4 px-1 py-4', className)}>
      {/* Esqueleto no formato de linhas: a tela já mostra onde o dado vai cair. */}
      {[0, 1, 2].map((i) => (
        <span key={i} aria-hidden className="grid grid-cols-[1fr_1.6fr_1.2fr] gap-4">
          <Esqueleto className="h-2.5" />
          <Esqueleto className="h-2.5" largura={LARGURAS_ESQUELETO[i + 1]} />
          <Esqueleto className="h-2.5" largura={LARGURAS_ESQUELETO[i + 3]} />
        </span>
      ))}
      <span className="sr-only">{rotulo}</span>
    </div>
  )
}

/**
 * Tela de abertura do sistema.
 *
 * Depois de três segundos ela para de só girar e diz o que está esperando —
 * e, se o aparelho está sem rede, diz isso na hora. Na oficina o celular fica
 * sem sinal com frequência: um "Carregando" mudo por seis segundos faz o
 * operador achar que o sistema travou.
 */
export function TelaCarregando() {
  const [demorando, setDemorando] = useState(false)
  const semRede = typeof navigator !== 'undefined' && !navigator.onLine

  useEffect(() => {
    const t = setTimeout(() => setDemorando(true), 3000)
    return () => clearTimeout(t)
  }, [])

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-canvas px-6 text-center">
      <Loader2 aria-hidden className="size-7 animate-spin text-cyan" />
      <span className="lbl">Carregando</span>
      {(demorando || semRede) && (
        <p className="max-w-xs text-[12.5px] leading-relaxed text-ink-2">
          {semRede
            ? 'Este aparelho está sem conexão. Assim que o sinal voltar, o sistema entra sozinho.'
            : 'Ainda falando com o servidor. Se demorar muito, verifique a conexão.'}
        </p>
      )}
    </div>
  )
}
