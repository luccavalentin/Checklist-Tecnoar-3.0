import { Fragment, useLayoutEffect, useMemo, useRef, useState, type ButtonHTMLAttributes } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, CheckCheck, CircleAlert, Clock, FileText, MapPin, Pencil, Reply, Smile, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useAuth } from '@/auth/AuthProvider'
import { usePermissoes } from '@/permissoes/PermissoesProvider'
import { Botao } from '@/componentes/ui/Botao'
import { AreaTexto } from '@/componentes/ui/Campo'
import { Confirmacao, Modal } from '@/componentes/ui/Sobreposicoes'
import { db, funcao, useAcao } from './dados'
import { hora, type Evento, type Mensagem } from './tipos'

export const ROTULO_TIPO: Record<Mensagem['tipo'], string> = {
  texto: 'Mensagem', imagem: 'Foto', audio: 'Áudio', video: 'Vídeo', documento: 'Documento', figurinha: 'Figurinha',
  localizacao: 'Localização', contato: 'Contato',
}

export function LinhaDoTempo({
  mensagens, eventos, temMais, aoCarregarMais, escreve, nomeDe, aoResponder,
}: {
  mensagens: Mensagem[]
  eventos: Evento[]
  temMais: boolean
  aoCarregarMais: () => void
  escreve: boolean
  nomeDe: (id: string | null) => string | undefined
  aoResponder: (m: Mensagem) => void
}) {
  const caixa = useRef<HTMLDivElement>(null)
  const noFim = useRef(true)

  const itens = useMemo(() => {
    // Com histórico cortado, evento mais velho que a primeira mensagem carregada ficaria solto no topo.
    const inicio = temMais ? (mensagens[0]?.created_at ?? '') : ''
    return [
      ...mensagens.map((m) => ({ em: m.created_at, id: m.id, m, e: null })),
      ...eventos.filter((e) => e.created_at >= inicio).map((e) => ({ em: e.created_at, id: e.id, m: null, e })),
    ].sort((a, b) => a.em.localeCompare(b.em))
  }, [mensagens, eventos, temMais])

  // Acompanha o fim só se a pessoa já estava nele: quem lê o histórico não é puxado.
  useLayoutEffect(() => {
    if (noFim.current && caixa.current) caixa.current.scrollTop = caixa.current.scrollHeight
  }, [itens.at(-1)?.id, itens.length])

  const autorDe = (e: Evento) => (e.autor_id && nomeDe(e.autor_id)) || ''
  let dia = ''
  return (
    <div
      ref={caixa}
      onScroll={(e) => {
        const el = e.currentTarget
        noFim.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
      }}
      className="min-h-0 flex-1 overflow-y-auto bg-canvas px-3 py-4 sm:px-5"
    >
      {temMais && (
        <div className="mb-3 flex justify-center">
          <Botao tamanho="sm" variante="neutro" onClick={aoCarregarMais}>Ver mensagens anteriores</Botao>
        </div>
      )}
      {!itens.length && <p className="py-10 text-center text-sm text-ink-3">Nenhuma mensagem ainda. Escreva a primeira.</p>}
      <ol className="flex flex-col gap-1.5">
        {itens.map((i) => {
          const d = new Date(i.em).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })
          const novoDia = d !== dia
          dia = d
          return (
            <Fragment key={i.id}>
              {novoDia && <li className="my-2 text-center text-[13px] text-ink-3">{d}</li>}
              {i.m ? (
                <Balao
                  m={i.m}
                  citada={i.m.responde_a ? mensagens.find((x) => x.id === i.m.responde_a) : undefined}
                  autor={i.m.autor === 'ia' ? 'Assistente de IA' : i.m.autor === 'equipe' ? nomeDe(i.m.usuario_id) : undefined}
                  escreve={escreve}
                  aoResponder={() => aoResponder(i.m)}
                />
              ) : (
                <li className={cn('mx-auto max-w-[85%] py-1 text-center text-[13px]', i.e.tipo === 'nota' ? 'rounded-md bg-surface px-3 text-ink-2' : 'text-ink-3')}>
                  {i.e.tipo === 'nota' ? `Anotação${autorDe(i.e) && ` de ${autorDe(i.e)}`}: ` : autorDe(i.e) && `${autorDe(i.e)} `}
                  {i.e.texto} <span className="num">{hora(i.e.created_at)}</span>
                </li>
              )}
            </Fragment>
          )
        })}
      </ol>
    </div>
  )
}

const REACOES = ['👍', '❤️', '😂', '😮', '🙏']

function Balao({ m, citada, autor, escreve, aoResponder }: { m: Mensagem; citada?: Mensagem; autor?: string; escreve: boolean; aoResponder: () => void }) {
  const { usuario } = useAuth()
  const { pode } = usePermissoes()
  const acao = useAcao()
  const [reagindo, setReagindo] = useState(false)
  const [editando, setEditando] = useState<string | null>(null)
  const [apagando, setApagando] = useState(false)
  const nossa = m.direcao === 'saida'
  const minha = nossa && (m.usuario_id === usuario?.id || pode('atendimento', 'aprovar'))
  const editavel = minha && m.tipo === 'texto' && Date.now() - Date.parse(m.created_at) < 15 * 60_000
  const viva = Boolean(m.provedor_id) && !m.apagada_em
  const mudar = (corpo: Record<string, unknown>) => acao.mutate({ fazer: () => funcao('mensagens', { ...corpo, mensagemId: m.id }) })

  return (
    <li className={cn('group flex flex-col', nossa ? 'items-end' : 'items-start')}>
      <div className={cn('flex max-w-[92%] items-center gap-1 sm:max-w-[78%]', nossa && 'flex-row-reverse')}>
        <div
          className={cn(
            'min-w-0 rounded-lg border px-3 py-2 text-[14.5px] leading-relaxed text-ink',
            m.status === 'falhou' ? 'border-crit/50 bg-surface' : nossa ? 'border-cyan/25 bg-cyan-soft' : 'border-line bg-surface',
          )}
        >
          {autor && <span className="mb-0.5 block text-[13px] font-medium text-cyan-ink">{autor}</span>}
          {citada && (
            <span className="mb-1.5 block border-l-2 border-line-strong pl-2 text-[13px] text-ink-3">
              {citada.texto?.slice(0, 120) || ROTULO_TIPO[citada.tipo]}
            </span>
          )}
          {m.apagada_em ? <span className="text-ink-3 italic">Mensagem apagada</span> : <Conteudo m={m} />}
          <span className="num mt-0.5 flex items-center justify-end gap-1 text-[12px] text-ink-3">
            {m.editada_em && !m.apagada_em && 'editada '}
            {hora(m.created_at)}
            {nossa && <Entrega status={m.status} />}
          </span>
        </div>
        {escreve && viva && (
          <div className="flex shrink-0 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 max-lg:opacity-100">
            <AcaoBalao rotulo="Responder" onClick={aoResponder}><Reply /></AcaoBalao>
            <span className="relative max-sm:hidden">
              <AcaoBalao rotulo="Reagir" aria-expanded={reagindo} onClick={() => setReagindo((v) => !v)}><Smile /></AcaoBalao>
              {reagindo && (
                <span className={cn('absolute bottom-full z-10 mb-1 flex rounded-md border border-line bg-surface p-1 shadow-e3', nossa ? 'right-0' : 'left-0')}>
                  {REACOES.map((r) => (
                    <button
                      key={r}
                      type="button"
                      aria-label={`Reagir com ${r}`}
                      className="size-9 rounded-md text-lg hover:bg-surface-2"
                      onClick={() => {
                        setReagindo(false)
                        mudar({ acao: 'reagir', emoji: m.reacao_equipe === r ? '' : r })
                      }}
                    >
                      {r}
                    </button>
                  ))}
                </span>
              )}
            </span>
            {editavel && <AcaoBalao rotulo="Editar" onClick={() => setEditando(m.texto ?? '')}><Pencil /></AcaoBalao>}
            {minha && <AcaoBalao rotulo="Apagar para todos" onClick={() => setApagando(true)}><Trash2 /></AcaoBalao>}
          </div>
        )}
      </div>
      {(m.reacao_cliente || m.reacao_equipe) && (
        <span className="-mt-1.5 rounded-full border border-line bg-surface px-2 text-sm">{m.reacao_cliente}{m.reacao_equipe}</span>
      )}
      {m.status === 'falhou' && (
        <span className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-crit-ink">
          {m.erro || 'Não foi enviada.'}
          {escreve && (
            <button type="button" className="min-h-8 font-medium underline" disabled={acao.isPending} onClick={() => mudar({ acao: 'reenviar' })}>
              Enviar de novo
            </button>
          )}
        </span>
      )}
      <Modal
        aberto={editando !== null}
        aoFechar={() => setEditando(null)}
        titulo="Editar mensagem"
        rodape={
          <>
            <Botao variante="neutro" onClick={() => setEditando(null)}>Cancelar</Botao>
            <Botao
              variante="primario"
              disabled={!editando?.trim()}
              onClick={() => {
                mudar({ acao: 'editar', texto: editando })
                setEditando(null)
              }}
            >
              Salvar
            </Botao>
          </>
        }
      >
        <AreaTexto aria-label="Mensagem editada" rows={4} value={editando ?? ''} onChange={(e) => setEditando(e.target.value)} />
      </Modal>
      <Confirmacao
        aberto={apagando}
        aoFechar={() => setApagando(false)}
        aoConfirmar={() => {
          setApagando(false)
          mudar({ acao: 'apagar' })
        }}
        titulo="Apagar para todos?"
        descricao="A mensagem some também no WhatsApp do cliente."
        rotuloConfirmar="Apagar"
        destrutivo
      />
    </li>
  )
}

function AcaoBalao({ rotulo, ...p }: { rotulo: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      title={rotulo}
      aria-label={rotulo}
      {...p}
      className="flex size-8 items-center justify-center rounded-md text-ink-3 hover:bg-surface hover:text-ink max-lg:size-9 [&_svg]:size-4"
    />
  )
}

function Entrega({ status }: { status: Mensagem['status'] }) {
  if (status === 'falhou') return <CircleAlert aria-label="Não enviada" className="size-3.5 text-crit" />
  if (status === 'enviando') return <Clock aria-label="Enviando" className="size-3" />
  if (status === 'enviada') return <Check aria-label="Enviada" className="size-3.5" />
  return <CheckCheck aria-label={status === 'lida' ? 'Lida' : 'Entregue'} className={cn('size-3.5', status === 'lida' && 'text-cyan')} />
}

/** Texto do WhatsApp: *negrito* e links clicáveis. O resto fica como veio. */
function Texto({ children }: { children: string }) {
  return (
    <span className="wrap-anywhere whitespace-pre-wrap">
      {children.split(/(https?:\/\/[^\s]+|\*[^*\n]+\*)/g).map((p, i) =>
        /^https?:\/\//.test(p) ? (
          <a key={i} href={p} target="_blank" rel="noopener noreferrer" className="text-cyan-ink underline">{p}</a>
        ) : /^\*[^*]+\*$/.test(p) ? (
          <strong key={i}>{p.slice(1, -1)}</strong>
        ) : (
          p
        ),
      )}
    </span>
  )
}

function Conteudo({ m }: { m: Mensagem }) {
  /* O armazenamento é fechado: cada arquivo abre por um endereço temporário. */
  const url = useQuery({
    queryKey: ['atendimento-arquivo', m.arquivo],
    enabled: Boolean(m.arquivo),
    staleTime: 45 * 60_000,
    queryFn: async () => {
      const { data, error } = await db.storage.from('atendimento').createSignedUrl(m.arquivo!, 3600)
      if (error) throw error
      return data.signedUrl
    },
  })
  const legenda = m.texto ? <Texto>{m.texto}</Texto> : null
  if (m.tipo === 'texto') return legenda
  if (m.tipo === 'localizacao' && m.local) {
    const { latitude, longitude, nome, endereco } = m.local
    return (
      <a
        href={`https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center gap-2 text-cyan-ink underline"
      >
        <MapPin aria-hidden className="size-4 shrink-0" />
        {nome || endereco || 'Abrir localização no mapa'}
      </a>
    )
  }
  const rotulo = ROTULO_TIPO[m.tipo]
  if (!m.arquivo) return legenda ?? <span className="text-ink-3">{rotulo}</span>
  if (url.isLoading) return <span className="text-ink-3">Carregando {rotulo.toLowerCase()}…</span>
  if (!url.data)
    return <button type="button" className="text-crit-ink underline" onClick={() => void url.refetch()}>O arquivo não abriu. Tentar de novo</button>
  return (
    <span className="flex flex-col gap-1.5">
      {m.tipo === 'imagem' || m.tipo === 'figurinha' ? (
        <a href={url.data} target="_blank" rel="noopener noreferrer">
          <img src={url.data} alt={m.texto || `${rotulo} da conversa`} className={cn('rounded-md object-contain', m.tipo === 'figurinha' ? 'max-h-32' : 'max-h-72')} />
        </a>
      ) : m.tipo === 'audio' ? (
        <audio controls preload="none" src={url.data} className="w-64 max-w-full" />
      ) : m.tipo === 'video' ? (
        <video controls preload="metadata" src={url.data} className="max-h-72 rounded-md" />
      ) : (
        <a href={url.data} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-cyan-ink underline">
          <FileText aria-hidden className="size-4 shrink-0" />
          <span className="wrap-anywhere">{m.arquivo_nome || 'Abrir documento'}</span>
        </a>
      )}
      {m.transcricao && <span className="text-[13.5px] text-ink-2">Transcrição: {m.transcricao}</span>}
      {legenda}
    </span>
  )
}
