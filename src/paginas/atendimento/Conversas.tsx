import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Plus, Search } from 'lucide-react'
import { cn, iniciais, mensagemErro } from '@/lib/utils'
import { useAuth } from '@/auth/AuthProvider'
import { usePermissoes } from '@/permissoes/PermissoesProvider'
import { IconeWhatsApp } from '@/componentes/marca/IconeWhatsApp'
import { Botao } from '@/componentes/ui/Botao'
import { Campo, Entrada, Selecao } from '@/componentes/ui/Campo'
import { EstadoCarregando, EstadoErro } from '@/componentes/ui/Estados'
import { REF_CLIENTE, SeletorRef } from '@/componentes/ui/SeletorRef'
import { Modal } from '@/componentes/ui/Sobreposicoes'
import { PainelConversa } from './PainelConversa'
import { rpc, useAcao, useConversa, useConversas, type Fila } from './dados'
import { horaCurta, nomeContato, telefoneBonito, type Canal, type Conversa, type Situacao } from './tipos'

const FILAS: Array<{ valor: Fila; rotulo: string }> = [
  { valor: 'abertas', rotulo: 'Abertas' },
  { valor: 'minhas', rotulo: 'Minhas' },
  { valor: 'sem_dono', rotulo: 'Sem dono' },
  { valor: 'concluidas', rotulo: 'Concluídas' },
]

export function Conversas({ situacao }: { situacao: Situacao }) {
  const { usuario } = useAuth()
  const navegar = useNavigate()
  const { pode } = usePermissoes()
  const [params, setParams] = useSearchParams()
  const [fila, setFila] = useState<Fila>('abertas')
  const [canal, setCanal] = useState<string | null>(null)
  const [busca, setBusca] = useState('')
  const [iniciando, setIniciando] = useState(false)

  const canais = situacao.canais.filter((c) => c.vejo && !c.arquivado)
  const aberta = params.get('conversa')
  const lista = useConversas({ fila, canal, busca, eu: usuario?.id })
  const naLista = lista.data?.find((c) => c.id === aberta) ?? null
  /* Aberta pelo aviso do sino, a conversa pode estar fora do filtro atual. */
  const solta = useConversa(aberta && !naLista ? aberta : null)
  const conversa = naLista ?? solta.data ?? null
  const abrir = (id: string | null) => setParams(id ? { conversa: id } : {}, { replace: Boolean(aberta) })

  if (!canais.length) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-lg border border-line bg-surface px-6 py-16 text-center">
        <IconeWhatsApp oficial aria-hidden className="size-10" />
        <h2 className="font-display text-lg font-semibold text-ink">Nenhum número ligado a você</h2>
        <p className="max-w-md text-sm text-ink-3">
          As conversas aparecem aqui assim que um WhatsApp da oficina, do seu setor ou o seu particular for conectado.
        </p>
        <Botao variante="primario" onClick={() => navegar('/atendimento/numeros')}>
          Ver números
        </Botao>
      </div>
    )
  }

  return (
    <div
      className={cn(
        'grid h-[calc(100dvh-15rem)] min-h-[420px] grid-rows-[minmax(0,1fr)] overflow-hidden rounded-lg border border-line bg-surface lg:h-[calc(100dvh-10.5rem)] lg:min-h-[500px]',
        'lg:grid-cols-[310px_minmax(0,1fr)] min-[94rem]:grid-cols-[200px_330px_minmax(0,1fr)]',
        /* No celular, a conversa aberta ocupa a tela até a barra de atalhos. */
        conversa &&
          'max-lg:fixed max-lg:inset-x-0 max-lg:top-[calc(3.75rem+env(safe-area-inset-top))] max-lg:bottom-[calc(3.5rem+env(safe-area-inset-bottom))] max-lg:z-20 max-lg:h-auto max-lg:min-h-0 max-lg:rounded-none max-lg:border-0',
      )}
    >
      <ColunaNumeros canais={canais} canal={canal} aoEscolher={setCanal} />

      <section aria-label="Lista de conversas" className={cn('flex min-h-0 min-w-0 flex-col lg:border-r lg:border-line', conversa && 'max-lg:hidden')}>
        <div className="flex flex-col gap-2.5 border-b border-line px-3 pt-3">
          <div className="flex gap-2">
            <div className="min-w-0 flex-1">
              <Entrada
                type="search"
                aria-label="Buscar conversa"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Nome ou telefone"
                iconeInicio={<Search />}
              />
            </div>
            {pode('atendimento', 'criar') && canais.some((c) => c.atendo) && (
              <Botao variante="neutro" aria-label="Nova conversa" title="Nova conversa" className="h-10 shrink-0 px-3" onClick={() => setIniciando(true)}>
                <Plus aria-hidden className="size-4" />
              </Botao>
            )}
          </div>
          {canais.length > 1 && (
            <div className="min-[94rem]:hidden">
              <Selecao aria-label="Número" value={canal ?? ''} onChange={(e) => setCanal(e.target.value || null)}>
                <option value="">Todos os números</option>
                {canais.map((c) => (
                  <option key={c.id} value={c.id}>{c.nome}</option>
                ))}
              </Selecao>
            </div>
          )}
          <div role="tablist" aria-label="Fila" className="flex justify-between gap-3 overflow-x-auto">
            {FILAS.map((f) => (
              <button
                key={f.valor}
                role="tab"
                type="button"
                aria-selected={fila === f.valor}
                onClick={() => setFila(f.valor)}
                className={cn(
                  'min-h-10 shrink-0 border-b-2 text-[13.5px] whitespace-nowrap transition-colors',
                  fila === f.valor ? 'border-accent font-semibold text-ink' : 'border-transparent text-ink-3 hover:text-ink',
                )}
              >
                {f.rotulo}
              </button>
            ))}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {lista.isLoading ? (
            <EstadoCarregando />
          ) : lista.isError ? (
            <EstadoErro descricao={mensagemErro(lista.error)} aoTentarNovamente={() => void lista.refetch()} />
          ) : !lista.data?.length ? (
            <p className="px-5 py-10 text-center text-sm text-ink-3">
              {busca ? 'Nenhuma conversa com esse nome ou telefone.' : 'Nenhuma conversa nesta fila.'}
            </p>
          ) : (
            <ul>
              {lista.data.map((c) => (
                <LinhaConversa
                  key={c.id}
                  conversa={c}
                  canal={canais.length > 1 && !canal ? canais.find((k) => k.id === c.canal_id) : undefined}
                  ativa={c.id === aberta}
                  aoAbrir={() => abrir(c.id)}
                />
              ))}
            </ul>
          )}
        </div>
      </section>

      <div className={cn('min-h-0 min-w-0', !conversa && 'max-lg:hidden')}>
        {conversa ? (
          <PainelConversa key={conversa.id} conversa={conversa} situacao={situacao} aoVoltar={() => abrir(null)} />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 bg-canvas px-6 text-center text-sm text-ink-3">
            <IconeWhatsApp aria-hidden className="size-9 opacity-40" />
            {aberta && solta.isLoading ? 'Abrindo a conversa…' : 'Escolha uma conversa para atender.'}
          </div>
        )}
      </div>

      {iniciando && <NovaConversa canais={canais} canal={canal} aoFechar={() => setIniciando(false)} aoAbrir={abrir} />}
    </div>
  )
}

const GRUPOS = [
  { tipo: 'equipe', rotulo: 'Da equipe' },
  { tipo: 'setor', rotulo: 'Por setor' },
  { tipo: 'particular', rotulo: 'Particular' },
] as const

function ColunaNumeros({ canais, canal, aoEscolher }: { canais: Canal[]; canal: string | null; aoEscolher: (id: string | null) => void }) {
  const navegar = useNavigate()
  const item = (sel: boolean) =>
    cn(
      'flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors',
      sel ? 'bg-surface font-semibold text-ink ring-1 ring-line' : 'text-ink-2 hover:bg-surface/70 hover:text-ink',
    )
  return (
    <nav aria-label="Números" className="hidden min-h-0 flex-col gap-4 overflow-y-auto border-r border-line bg-canvas p-3 min-[94rem]:flex">
      <button type="button" className={item(!canal)} onClick={() => aoEscolher(null)}>
        Todos os números
      </button>
      {GRUPOS.map((g) => {
        const dele = canais.filter((c) => c.tipo === g.tipo)
        if (!dele.length) return null
        return (
          <div key={g.tipo} className="flex flex-col gap-0.5">
            <span className="px-2.5 pb-1 text-[13px] text-ink-3">{g.rotulo}</span>
            {dele.map((c) => (
              <button key={c.id} type="button" className={item(canal === c.id)} onClick={() => aoEscolher(c.id)}>
                <IconeWhatsApp
                  oficial={c.status === 'conectado'}
                  aria-hidden
                  className={cn('size-4 shrink-0', c.status !== 'conectado' && 'text-ink-3')}
                />
                <span className="min-w-0 flex-1 truncate">{c.nome}</span>
                {c.status !== 'conectado' && <span className="text-[12.5px] font-normal text-accent-ink">fora do ar</span>}
              </button>
            ))}
          </div>
        )
      })}
      <button type="button" onClick={() => navegar('/atendimento/numeros')} className="mt-auto min-h-9 px-2.5 text-left text-[13.5px] text-cyan-ink hover:underline">
        Gerenciar números
      </button>
    </nav>
  )
}

export function Foto({ contato, className }: { contato: Conversa['contato']; className?: string }) {
  const nome = contato.nome || contato.nome_whatsapp
  return (
    <span
      aria-hidden
      className={cn(
        'flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface-2 text-[13px] font-semibold text-ink-2 ring-1 ring-line',
        className,
      )}
    >
      {contato.foto_url ? <img src={contato.foto_url} alt="" className="size-full object-cover" /> : nome ? iniciais(nome) : <IconeWhatsApp className="size-4" />}
    </span>
  )
}

function LinhaConversa({ conversa: c, canal, ativa, aoAbrir }: { conversa: Conversa; canal?: Canal; ativa: boolean; aoAbrir: () => void }) {
  const esperando = c.status === 'novo' || c.status === 'aguardando_humano'
  return (
    <li>
      <button
        type="button"
        onClick={aoAbrir}
        aria-current={ativa || undefined}
        className={cn('flex w-full gap-3 border-b border-line px-3.5 py-3 text-left transition-colors', ativa ? 'bg-cyan-soft' : 'hover:bg-surface-2/60')}
      >
        <Foto contato={c.contato} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className={cn('truncate text-sm text-ink', c.nao_lidas > 0 ? 'font-semibold' : 'font-medium')}>{nomeContato(c.contato)}</span>
            <span className="num shrink-0 text-[12.5px] text-ink-3">{horaCurta(c.ultima_mensagem_em ?? c.created_at)}</span>
          </span>
          <span className="mt-0.5 flex items-center justify-between gap-2">
            <span className={cn('truncate text-[13.5px]', c.nao_lidas > 0 ? 'text-ink-2' : 'text-ink-3')}>
              {c.ultimo_autor && c.ultimo_autor !== 'cliente' && (c.ultimo_autor === 'ia' ? 'IA: ' : 'Equipe: ')}
              {c.ultima_mensagem || 'Sem mensagens'}
            </span>
            {c.nao_lidas > 0 && (
              <span className="num min-w-5 shrink-0 rounded-full bg-accent px-1.5 text-center text-[12px] leading-5 font-semibold text-on-accent" aria-label={`${c.nao_lidas} não lidas`}>
                {c.nao_lidas}
              </span>
            )}
          </span>
          {(canal || esperando || c.status === 'ia' || c.prioridade === 'emergencia') && (
            <span className="mt-1 flex flex-wrap gap-x-3 text-[12.5px] text-ink-3">
              {c.prioridade === 'emergencia' && <span className="font-semibold text-accent-ink">Emergência</span>}
              {esperando && <span className="text-accent-ink">Aguardando equipe</span>}
              {c.status === 'ia' && <span>IA respondendo</span>}
              {canal && <span className="truncate">{canal.nome}</span>}
            </span>
          )}
        </span>
      </button>
    </li>
  )
}

function NovaConversa({ canais, canal, aoFechar, aoAbrir }: { canais: Canal[]; canal: string | null; aoFechar: () => void; aoAbrir: (id: string) => void }) {
  const meus = canais.filter((c) => c.atendo)
  const [numero, setNumero] = useState(meus.find((c) => c.id === canal)?.id ?? meus[0].id)
  const [telefone, setTelefone] = useState('')
  const [nome, setNome] = useState('')
  const [cliente, setCliente] = useState<string | null>(null)
  const acao = useAcao()
  const ok = telefone.replace(/\D/g, '').length >= 10

  const criar = () =>
    acao.mutate({
      fazer: async () => {
        const id = await rpc<string>('iniciar', { p_telefone: telefone, p_nome: nome.trim() || null, p_cliente: cliente, p_canal: numero })
        aoFechar()
        aoAbrir(id)
      },
    })

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      titulo="Nova conversa"
      descricao="Nada é enviado agora: você escreve a primeira mensagem na conversa."
      rodape={
        <>
          <Botao variante="neutro" onClick={aoFechar}>Cancelar</Botao>
          <Botao variante="primario" disabled={!ok} carregando={acao.isPending} onClick={criar}>Abrir conversa</Botao>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (ok && !acao.isPending) criar()
        }}
      >
        <Campo rotulo="Telefone com DDD" obrigatorio>
          {(p) => <Entrada {...p} value={telefone} inputMode="tel" onChange={(e) => setTelefone(e.target.value)} placeholder="(11) 98765-4321" />}
        </Campo>
        <Campo rotulo="Nome">{(p) => <Entrada {...p} value={nome} onChange={(e) => setNome(e.target.value)} />}</Campo>
        <Campo rotulo="Cliente do cadastro" dica="Se já for cliente, a conversa mostra os veículos e as ordens dele.">
          {(p) => (
            <SeletorRef
              {...p}
              config={REF_CLIENTE}
              valor={cliente}
              aoSelecionar={(o) => {
                setCliente(o?.id ?? null)
                if (o && !nome) setNome(o.rotulo)
              }}
            />
          )}
        </Campo>
        {meus.length > 1 && (
          <Campo rotulo="Enviar pelo número">
            {(p) => (
              <Selecao {...p} value={numero} onChange={(e) => setNumero(e.target.value)}>
                {meus.map((c) => (
                  <option key={c.id} value={c.id}>{c.nome}{c.telefone ? ` · ${telefoneBonito(c.telefone)}` : ''}</option>
                ))}
              </Selecao>
            )}
          </Campo>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}
