import { useState, type FormEvent, type ReactNode } from 'react'
import { ArrowRight, BellRing, Check, Pencil, Send } from 'lucide-react'
import { cn, dataHora, mensagemErro, primeiroNome, tempoRelativo } from '@/lib/utils'
import { Botao } from '@/componentes/ui/Botao'
import { AreaTexto, Campo, Entrada, Segmentado } from '@/componentes/ui/Campo'
import { EstadoCarregando, EstadoErro, EstadoVazio } from '@/componentes/ui/Estados'
import { Selo } from '@/componentes/ui/Selo'
import { PainelLateral } from '@/componentes/ui/Sobreposicoes'
import { api, useAgir, useEventos, useTarefaAvulsa, type Quadro } from './dados'
import { Avatar, EtiquetaSetor, Prazo, SeloPrioridade } from './comum'
import { FormTarefa } from './FormTarefa'
import * as R from './regras'
import { NOME_STATUS, STATUS, type EventoTarefa, type Pessoa, type Tarefa } from './tipos'

type Acao = 'entregar' | 'devolver' | 'prazo' | 'prorrogar' | 'recusar'

export function DetalheTarefa({ id, quadro, aoFechar }: { id: string; quadro: Quadro; aoFechar: () => void }) {
  const noQuadro = quadro.tarefas.find((t) => t.id === id)
  const avulsa = useTarefaAvulsa(id, Boolean(noQuadro))
  const t = noQuadro ?? avulsa.data ?? undefined
  const [editando, setEditando] = useState(false)
  const eu = quadro.eu!

  if (editando && t) return <FormTarefa quadro={quadro} tarefa={t} aoFechar={() => setEditando(false)} />

  return (
    <PainelLateral
      aberto
      aoFechar={aoFechar}
      largura="lg"
      titulo={t?.titulo ?? 'Atividade'}
      rodape={t && <Acoes key={`${t.id}${t.status}`} t={t} eu={eu} aoEditar={() => setEditando(true)} />}
    >
      {t ? (
        <Conteudo key={t.id} t={t} eu={eu} quadro={quadro} />
      ) : avulsa.isError ? (
        <EstadoErro descricao={mensagemErro(avulsa.error)} aoTentarNovamente={() => void avulsa.refetch()} compacto />
      ) : avulsa.isLoading ? (
        <EstadoCarregando />
      ) : (
        <EstadoVazio titulo="Atividade não encontrada" descricao="Ela pode ter sido removida." compacto />
      )}
    </PainelLateral>
  )
}

/** O próximo passo de quem está olhando, conforme a etapa da atividade. */
function Acoes({ t, eu, aoEditar }: { t: Tarefa; eu: Pessoa; aoEditar: () => void }) {
  const agir = useAgir()
  const [forma, setForma] = useState<Acao | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const fazer = async (acao: () => Promise<unknown>, msg: string) => {
    setOcupado(true)
    await agir(acao, msg)
    setOcupado(false)
  }

  if (forma) return <FormAcao t={t} acao={forma} aoFechar={() => setForma(null)} />

  const concluir = () => void fazer(() => api.concluir(t.id), 'Atividade concluída')
  const mover = (status: string, msg: string) => () => void fazer(() => api.mover(t.id, status), msg)
  const podeMover = R.podeMover(t, eu) && t.status !== 'entregue'
  const iniciar = podeMover && t.status !== 'fazendo'
  const botoes: ReactNode[] = []

  if (R.podeEditar(t, eu)) {
    botoes.push(
      <Botao key="editar" variante="fantasma" iconeInicio={<Pencil />} onClick={aoEditar}>
        Editar
      </Botao>,
    )
  }
  if (R.podeConfirmar(t, eu)) {
    botoes.push(
      <Botao key="devolver" disabled={ocupado} onClick={() => setForma('devolver')}>
        Devolver
      </Botao>,
      <Botao key="ok" variante="primario" carregando={ocupado} iconeInicio={<Check />} onClick={concluir}>
        Dar o ok
      </Botao>,
    )
  } else {
    if (podeMover && t.status === 'fazendo') {
      botoes.push(
        <Botao key="aguardar" disabled={ocupado} onClick={mover('aguardando', 'Marcada como aguardando')}>
          Aguardando
        </Botao>,
      )
    }
    if (R.podeEntregar(t, eu)) {
      botoes.push(
        <Botao
          key="entregar"
          variante={iniciar ? 'neutro' : 'primario'}
          iconeInicio={<Send />}
          disabled={ocupado}
          onClick={() => setForma('entregar')}
        >
          Entregar
        </Botao>,
      )
    }
    // Quem pediu também encerra uma demanda que não faz mais sentido.
    if (R.podeConcluir(t, eu)) {
      botoes.push(
        <Botao
          key="concluir"
          variante={iniciar || eu.id !== t.responsavel_id ? 'neutro' : 'primario'}
          iconeInicio={<Check />}
          disabled={ocupado}
          onClick={concluir}
        >
          Concluir
        </Botao>,
      )
    }
    if (iniciar) {
      botoes.push(
        <Botao key="iniciar" variante="primario" carregando={ocupado} onClick={mover('fazendo', 'Atividade em andamento')}>
          {t.status === 'aguardando' ? 'Retomar' : 'Começar'}
        </Botao>,
      )
    }
  }

  if (!botoes.length) {
    return (
      <p className="mr-auto text-[12.5px] text-ink-3">
        {t.status === 'concluida'
          ? `Concluída em ${dataHora(t.concluida_em)}`
          : t.status === 'entregue'
            ? 'Entregue. Falta o ok de quem pediu.'
            : 'Só o responsável, quem pediu ou a gestão mexem nesta atividade.'}
      </p>
    )
  }
  return <>{botoes}</>
}

const TEXTOS: Record<Acao, { campo: string; botao: string; ok: string; opcional?: boolean; data?: boolean }> = {
  entregar: { campo: 'O que foi feito?', botao: 'Entregar', ok: 'Entregue. Agora falta o ok de quem pediu.' },
  devolver: { campo: 'O que ainda falta?', botao: 'Devolver', ok: 'Devolvida para ajuste' },
  prazo: { campo: 'Motivo', botao: 'Salvar prazo', ok: 'Prazo ajustado', opcional: true, data: true },
  prorrogar: { campo: 'Por que precisa de mais tempo?', botao: 'Enviar pedido', ok: 'Pedido enviado', data: true },
  recusar: { campo: 'Resposta', botao: 'Recusar pedido', ok: 'Pedido recusado', opcional: true },
}

function FormAcao({ t, acao, aoFechar }: { t: Tarefa; acao: Acao; aoFechar: () => void }) {
  const agir = useAgir()
  const cfg = TEXTOS[acao]
  const [texto, setTexto] = useState('')
  const [data, setData] = useState(R.somarDias(t.prazo && t.prazo >= R.hoje() ? t.prazo : R.hoje(), 1))
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setEnviando(true)
    const ok = await agir(() => {
      if (acao === 'entregar') return api.entregar(t.id, texto)
      if (acao === 'devolver') return api.devolver(t.id, texto)
      if (acao === 'prazo') return api.alterarPrazo(t.id, data || null, texto)
      if (acao === 'prorrogar') return api.pedirProrrogacao(t.id, data, texto)
      return api.decidirProrrogacao(R.pendente(t)!.id, false, texto)
    }, cfg.ok)
    setEnviando(false)
    if (ok) aoFechar()
  }

  return (
    <form onSubmit={(e) => void enviar(e)} className="flex w-full flex-col gap-3">
      {cfg.data && (
        <Campo rotulo="Novo prazo" dica={acao === 'prazo' ? 'Em branco deixa sem prazo.' : undefined}>
          {(p) => (
            <Entrada
              {...p}
              type="date"
              min={R.hoje()}
              required={acao === 'prorrogar'}
              value={data}
              onChange={(e) => setData(e.target.value)}
            />
          )}
        </Campo>
      )}
      <Campo rotulo={cfg.campo} obrigatorio={!cfg.opcional}>
        {(p) => <AreaTexto {...p} rows={2} autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} />}
      </Campo>
      <div className="flex justify-end gap-2">
        <Botao onClick={aoFechar}>Cancelar</Botao>
        <Botao
          type="submit"
          variante="primario"
          carregando={enviando}
          disabled={!cfg.opcional && texto.trim().length < 3}
        >
          {cfg.botao}
        </Botao>
      </div>
    </form>
  )
}

function Conteudo({ t, eu, quadro }: { t: Tarefa; eu: Pessoa; quadro: Quadro }) {
  const agir = useAgir()
  const [forma, setForma] = useState<Acao | null>(null)
  const pedido = R.pendente(t)
  const etapa = STATUS.findIndex((s) => s.id === t.status)
  const temGestor = quadro.pessoas.some((p) => R.gere(p, t.setor_id))

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="num text-[12.5px] text-ink-3">#{t.numero}</span>
          <EtiquetaSetor setor={quadro.setor(t.setor_id)} />
          <SeloPrioridade prioridade={t.prioridade} />
        </div>
        {t.descricao && <p className="text-[14px] leading-relaxed whitespace-pre-wrap text-ink-2">{t.descricao}</p>}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <Quem
            rotulo={t.origem === 'demanda' ? 'Pediu' : t.origem === 'rotina' ? 'Fixa, criada por' : 'Incluiu para si'}
            pessoa={quadro.pessoa(t.criado_por)}
          />
          {t.origem !== 'propria' && (
            <>
              <ArrowRight aria-hidden className="size-4 text-ink-3" />
              <Quem rotulo="Responsável" pessoa={quadro.pessoa(t.responsavel_id)} />
            </>
          )}
        </div>
      </div>

      <ol className="grid grid-cols-5 gap-1" aria-label={`Etapa: ${NOME_STATUS[t.status]}`}>
        {STATUS.map((s, i) => (
          <li key={s.id} aria-current={i === etapa ? 'step' : undefined} className="flex min-w-0 flex-col gap-1.5">
            <span
              aria-hidden
              className={cn('h-1 rounded-full', i > etapa ? 'bg-line' : t.status === 'concluida' ? 'bg-ok' : 'bg-accent')}
            />
            <span
              className={cn(
                'text-[12px]',
                i === etapa ? 'font-semibold whitespace-nowrap text-ink' : 'truncate text-ink-3 max-sm:sr-only',
              )}
            >
              {s.nome}
            </span>
          </li>
        ))}
      </ol>

      <section className="flex flex-col gap-3 rounded-lg bg-surface-2 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <Prazo t={t} className="text-[14px]" />
            {t.prazo && (
              <span className="text-[12.5px] text-ink-3">
                {R.dataLonga(t.prazo)}
                {t.prazo_original && t.prazo_original !== t.prazo && `, antes era ${R.dataCurta(t.prazo_original)}`}
              </span>
            )}
          </div>
          {!forma && R.podeAlterarPrazo(t, eu) && (
            <Botao tamanho="sm" onClick={() => setForma('prazo')}>
              Ajustar prazo
            </Botao>
          )}
          {!forma && R.podePedirProrrogacao(t, eu) && (
            <Botao tamanho="sm" onClick={() => setForma('prorrogar')}>
              Pedir mais prazo
            </Botao>
          )}
        </div>
        {pedido && !forma && (
          <div className="flex flex-col gap-3 border-t border-line pt-3">
            <p className="text-[13.5px] text-ink">
              <b className="font-semibold">
                {primeiroNome(quadro.pessoa(pedido.solicitante_id)?.nome) || 'O responsável'} pediu para{' '}
                {R.dataCurta(pedido.prazo_novo)}:
              </b>{' '}
              {pedido.motivo}
            </p>
            {R.podeDecidir(t, pedido, eu) ? (
              <div className="flex gap-2">
                <Botao
                  tamanho="sm"
                  variante="primario"
                  onClick={() => void agir(() => api.decidirProrrogacao(pedido.id, true), 'Novo prazo aprovado')}
                >
                  Aprovar
                </Botao>
                <Botao tamanho="sm" onClick={() => setForma('recusar')}>
                  Recusar
                </Botao>
              </div>
            ) : (
              <p className="text-[12.5px] text-ink-3">Esperando a resposta de quem pediu ou da gestão.</p>
            )}
          </div>
        )}
        {forma && <FormAcao t={t} acao={forma} aoFechar={() => setForma(null)} />}
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex min-h-8 items-center justify-between gap-3">
          <h3 className="font-display text-[14px] font-semibold text-ink">Visto da gestão</h3>
          {R.gere(eu, t.setor_id) && !R.vistoAtual(t, eu.id) && (
            <Botao tamanho="sm" onClick={() => void agir(() => api.darVisto(t.id), 'Visto registrado')}>
              Dar visto
            </Botao>
          )}
        </div>
        {t.vistos.length ? (
          <ul className="flex flex-col gap-1.5">
            {t.vistos.map((v) => (
              <li key={v.usuario_id} className="flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
                <Avatar pessoa={quadro.pessoa(v.usuario_id)} className="size-6 text-[12px]" />
                {primeiroNome(quadro.pessoa(v.usuario_id)?.nome) || 'Alguém'} viu {tempoRelativo(v.visto_em)}
                {!R.vistoAtual(t, v.usuario_id) && <Selo tom="atencao">Mudou depois</Selo>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13px] text-ink-3">
            {temGestor ? 'Ninguém da gestão viu ainda.' : 'Nenhuma pessoa tem permissão de gestão neste setor.'}
          </p>
        )}
      </section>

      <Conversa t={t} eu={eu} quadro={quadro} />
    </div>
  )
}

function Quem({ rotulo, pessoa }: { rotulo: string; pessoa: Pessoa | undefined }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <Avatar pessoa={pessoa} className="size-9 text-[12px]" />
      <span className="flex min-w-0 flex-col">
        <span className="text-[12px] text-ink-3">{rotulo}</span>
        <span className="truncate text-[13.5px] font-semibold text-ink">{pessoa?.nome ?? 'Conta removida'}</span>
      </span>
    </span>
  )
}

function descrever(e: EventoTarefa, nome: (id?: string | null) => string) {
  const dia = (x?: string | null) => (x ? R.dataCurta(x) : 'sem prazo')
  const { de, para, rotina } = e.dados ?? {}
  // `de` e `para` mudam de sentido conforme o tipo (data, etapa ou pessoa):
  // cada texto só pode ser montado quando for o dele.
  const textos: Record<string, () => string> = {
    criada: () => (rotina ? 'gerou a atividade fixa' : 'criou a atividade'),
    comentario: () => 'comentou',
    cobranca: () => 'cobrou',
    retorno: () => 'entregou',
    status: () => `moveu de ${NOME_STATUS[de ?? '']} para ${NOME_STATUS[para ?? '']}`,
    prazo: () => `mudou o prazo de ${dia(de)} para ${dia(para)}`,
    prorrogacao_pedida: () => `pediu prazo até ${dia(para)}`,
    prorrogacao_aprovada: () => `aprovou o prazo até ${dia(para)}`,
    prorrogacao_recusada: () => 'recusou o novo prazo',
    confirmada: () => 'concluiu',
    devolvida: () => 'devolveu para ajuste',
    visto: () => 'deu visto',
    responsavel: () => `passou para ${nome(para)}`,
  }
  return textos[e.tipo]?.() ?? e.tipo
}

function Conversa({ t, eu, quadro }: { t: Tarefa; eu: Pessoa; quadro: Quadro }) {
  const agir = useAgir()
  const eventos = useEventos(t.id)
  const [texto, setTexto] = useState('')
  const [tipo, setTipo] = useState<'comentar' | 'cobrar'>('comentar')
  const [enviando, setEnviando] = useState(false)
  const podeCobrar = R.podeCobrar(t, eu)
  const cobranca = podeCobrar && tipo === 'cobrar'
  const nome = (id?: string | null) => primeiroNome(quadro.pessoa(id ?? null)?.nome) || 'Alguém'

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setEnviando(true)
    const ok = await agir(() => api.comentar(t.id, texto, cobranca), cobranca ? 'Cobrança enviada' : undefined)
    setEnviando(false)
    if (ok) {
      setTexto('')
      setTipo('comentar')
    }
  }

  return (
    <section className="flex flex-col gap-3">
      <h3 className="font-display text-[14px] font-semibold text-ink">Histórico e conversa</h3>
      {eventos.isLoading && <EstadoCarregando />}
      {eventos.isError && (
        <EstadoErro compacto descricao={mensagemErro(eventos.error)} aoTentarNovamente={() => void eventos.refetch()} />
      )}
      <ol className="flex flex-col gap-3">
        {eventos.data?.map((e) => (
          <li key={e.id} className="flex gap-2.5">
            <Avatar pessoa={quadro.pessoa(e.autor_id)} className="size-6 text-[12px]" />
            <div className="min-w-0 flex-1">
              <p className="text-[13px] text-ink-2">
                <b className="font-semibold text-ink">{nome(e.autor_id)}</b> {descrever(e, nome)}{' '}
                <span className="text-[12px] text-ink-3">{dataHora(e.created_at)}</span>
              </p>
              {e.texto && (
                <p
                  className={cn(
                    'mt-1.5 rounded-lg px-3 py-2 text-[13.5px] leading-relaxed whitespace-pre-wrap text-ink',
                    e.tipo === 'cobranca' ? 'bg-accent-soft' : e.tipo === 'retorno' ? 'bg-ok-soft' : 'bg-surface-2',
                  )}
                >
                  {e.texto}
                </p>
              )}
            </div>
          </li>
        ))}
      </ol>
      <form onSubmit={(e) => void enviar(e)} className="flex flex-col gap-2 border-t border-line pt-4">
        {podeCobrar && (
          <Segmentado
            className="self-start"
            rotuloGrupo="Tipo de mensagem"
            valor={tipo}
            onChange={setTipo}
            opcoes={[
              { valor: 'comentar', rotulo: 'Comentar' },
              { valor: 'cobrar', rotulo: 'Cobrar', icone: <BellRing /> },
            ]}
          />
        )}
        <div className="flex items-end gap-2">
          <AreaTexto
            rows={2}
            aria-label={cobranca ? 'Mensagem de cobrança' : 'Comentário'}
            placeholder={cobranca ? `Cobrar ${nome(t.responsavel_id)}` : 'Escreva um comentário'}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
          <Botao type="submit" variante={cobranca ? 'primario' : 'neutro'} carregando={enviando} disabled={!texto.trim()}>
            Enviar
          </Botao>
        </div>
      </form>
    </section>
  )
}
