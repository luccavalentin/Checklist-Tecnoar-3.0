import { useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight, MonitorPlay, Plus, RefreshCw } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { cn, mensagemErro } from '@/lib/utils'
import { moeda, numeroBR } from '@/lib/formatos'
import { useAuth } from '@/auth/AuthProvider'
import { usePermissoes } from '@/permissoes/PermissoesProvider'
import { Botao, BotaoIcone } from '@/componentes/ui/Botao'
import { Segmentado } from '@/componentes/ui/Campo'
import { GradeMetricas, Metrica } from '@/componentes/ui/Metrica'
import { CabecalhoPagina, CabecalhoPainel, Painel } from '@/componentes/ui/Painel'
import { EstadoCarregando, EstadoErro } from '@/componentes/ui/Estados'
import { Selo } from '@/componentes/ui/Selo'
import { CLASSE_COR_STATUS, TOM_COR_STATUS } from '@/paginas/cadastros/StatusOS'
import { duracao, usePatio } from '@/paginas/operacao/patio/usePatio'
import type { IndicadoresGestao, LinhaPatioVeiculo } from '@/tipos/db'

type Periodo = '7' | '30' | '90'

const dia = (d: Date) => d.toLocaleDateString('sv-SE')
const diasAtras = (n: number) => dia(new Date(Date.now() - n * 86_400_000))

/** "hoje, 16:30", "amanhã, 09:00" ou "22/12, 16:30". */
function quando(iso: string): string {
  const d = new Date(iso)
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  if (dia(d) === dia(new Date())) return `hoje, ${hora}`
  if (dia(d) === diasAtras(-1)) return `amanhã, ${hora}`
  return `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}, ${hora}`
}

/** Todas as ordens, em lotes: a API devolve no máximo mil linhas por vez. */
async function resumoDasOrdens() {
  const status = new Map<string, { nome: string; cor: string; n: number }>()
  let total = 0
  let pago = 0
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabase
      .from('ordens_servico')
      .select('valor_total, valor_pago, status:status_os ( nome, cor )')
      .order('id')
      .range(de, de + 999)
    if (error) throw error
    for (const os of data) {
      total += Number(os.valor_total ?? 0)
      pago += Number(os.valor_pago ?? 0)
      const nome = os.status?.nome ?? 'Sem status'
      const s = status.get(nome) ?? { nome, cor: os.status?.cor ?? '', n: 0 }
      s.n++
      status.set(nome, s)
    }
    if (data.length < 1000) break
  }
  return { status: [...status.values()].sort((a, b) => b.n - a.n), total, pago, receber: total - pago }
}

async function contar(consulta: PromiseLike<{ count: number | null; error: unknown }>) {
  const { count, error } = await consulta
  if (error) throw error
  return count ?? 0
}

export function VisaoGeral() {
  const { usuario } = useAuth()
  const { pode, podeVer } = usePermissoes()
  const navegar = useNavigate()
  const [periodo, setPeriodo] = useState<Periodo>('30')

  const veGestao = pode('indicadores', 'visualizar')
  const vePatio = podeVer('patio') || podeVer('ordens_servico')
  const veAgenda = podeVer('follow_up')
  const veEstoque = podeVer('estoque_vendas')

  const gestao = useQuery({
    queryKey: ['visao-geral-operacao', periodo],
    enabled: veGestao,
    queryFn: async (): Promise<IndicadoresGestao | null> => {
      const { data, error } = await supabase.rpc('indicadores_gestao', {
        p_de: diasAtras(Number(periodo)),
        p_ate: dia(new Date()),
      })
      if (error) throw error
      return (data ?? [])[0] ?? null
    },
  })

  const patio = usePatio(vePatio)

  const agenda = useQuery({
    queryKey: ['visao-geral-agenda'],
    enabled: veAgenda,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('follow_ups')
        .select('id, data, proxima_acao, prioridade, cliente:clientes ( nome_razao )')
        .eq('situacao', 'aberto')
        .order('data')
        .limit(6)
      if (error) throw error
      return data
    },
  })

  const estoque = useQuery({
    queryKey: ['visao-geral-estoque'],
    enabled: veEstoque,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('vw_estoque')
        .select('id, codigo, descricao, saldo, estoque_minimo, unidade')
        .eq('situacao', 'ativo')
        .gt('estoque_minimo', 0)
        .in('situacao_estoque', ['critico', 'sem_saldo'])
        .order('saldo')
        .limit(6)
      if (error) throw error
      return data
    },
  })

  const ordens = useQuery({ queryKey: ['visao-geral-ordens'], enabled: veGestao, queryFn: resumoDasOrdens })

  const garantias = useQuery({
    queryKey: ['visao-geral-garantias'],
    enabled: veGestao,
    queryFn: async () => {
      const da = (situacao: 'vigente' | 'expirada' | 'acionada') =>
        contar(supabase.from('garantias').select('id', { count: 'exact', head: true }).eq('situacao', situacao))
      const [vigentes, expiradas, acionadas] = await Promise.all([da('vigente'), da('expirada'), da('acionada')])
      return { vigentes, expiradas, acionadas }
    },
  })

  const cadastros = useQuery({
    queryKey: ['visao-geral-cadastros'],
    queryFn: async () => {
      const [clientes, veiculos, usuarios] = await Promise.all([
        contar(supabase.from('clientes').select('id', { count: 'exact', head: true })),
        contar(supabase.from('veiculos').select('id', { count: 'exact', head: true })),
        contar(supabase.from('usuarios').select('id', { count: 'exact', head: true }).eq('situacao', 'ativo')),
      ])
      return { clientes, veiculos, usuarios }
    },
  })

  const op = gestao.data
  const atualizando = gestao.isFetching || patio.isFetching || agenda.isFetching || estoque.isFetching || ordens.isFetching || garantias.isFetching || cadastros.isFetching

  function atualizar() {
    if (veGestao) {
      void gestao.refetch()
      void ordens.refetch()
      void garantias.refetch()
    }
    void cadastros.refetch()
    if (vePatio) void patio.refetch()
    if (veAgenda) void agenda.refetch()
    if (veEstoque) void estoque.refetch()
  }

  const hoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })

  return (
    <div className="flex flex-col gap-5">
      <CabecalhoPagina
        titulo="Visão geral"
        meta={
          <p className="text-sm text-ink-3">
            {usuario?.nome_completo && <>Olá, <span className="font-medium text-ink">{usuario.nome_completo.split(' ')[0]}</span>. </>}
            <span className="inline-block first-letter:uppercase">{hoje}</span>
          </p>
        }
        acoes={
          <>
            <BotaoIcone rotulo="Atualizar" onClick={atualizar} disabled={atualizando}>
              <RefreshCw className={cn(atualizando && 'animate-spin')} />
            </BotaoIcone>
            {podeVer('patio') && (
              <Botao variante="neutro" iconeInicio={<MonitorPlay />} onClick={() => navegar('/operacao/modo-tv')}>
                Modo TV
              </Botao>
            )}
            {pode('recepcao', 'criar') && (
              <Botao variante="primario" iconeInicio={<Plus />} onClick={() => navegar('/operacao/recepcao')}>
                Receber veículo
              </Botao>
            )}
          </>
        }
      />

      {veGestao && gestao.isError && (
        <Painel>
          <EstadoErro descricao={mensagemErro(gestao.error)} aoTentarNovamente={() => void gestao.refetch()} />
        </Painel>
      )}

      {veGestao && !gestao.isError && (
        <GradeMetricas>
          <Metrica rotulo="Veículos no pátio" tom="neutro" valor={op?.veiculos_patio ?? '—'} glosa="agora" carregando={gestao.isLoading} onClick={() => navegar('/operacao/patio')} />
          <Metrica rotulo="Ordens em aberto" tom="neutro" valor={op?.os_abertas ?? '—'} glosa="todas as etapas" carregando={gestao.isLoading} onClick={() => navegar('/operacao/ordens-de-servico')} />
          <Metrica rotulo="Aguardando aprovação" tom="accent" alerta={(op?.aguardando_aprovacao ?? 0) > 0} valor={op?.aguardando_aprovacao ?? '—'} glosa="orçamentos com o cliente" carregando={gestao.isLoading} onClick={() => navegar('/operacao/patio')} />
          <Metrica rotulo="Tempo médio por OS" tom="neutro" valor={op?.tempo_medio_horas ? `${numeroBR(op.tempo_medio_horas, 1)} h` : '—'} glosa={`últimos ${periodo} dias`} carregando={gestao.isLoading} />
        </GradeMetricas>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px] 2xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="flex min-w-0 flex-col gap-5">
          {vePatio && (
            <Bloco titulo="Veículos na oficina" rota="/operacao/patio" rotulo="Abrir pátio">
              <Corpo consulta={patio} vazio="Nenhum veículo na oficina agora.">
                {(linhas) => <ListaPatio linhas={linhas} />}
              </Corpo>
            </Bloco>
          )}

          {veGestao && !gestao.isError && (
            <Painel semPadding>
              <CabecalhoPainel
                titulo="Resultado do período"
                className="flex-wrap items-center gap-y-2 px-4 py-2.5 sm:px-5"
                acao={
                  <Segmentado
                    rotuloGrupo="Período"
                    valor={periodo}
                    onChange={setPeriodo}
                    opcoes={[
                      { valor: '7', rotulo: '7 dias' },
                      { valor: '30', rotulo: '30 dias' },
                      { valor: '90', rotulo: '90 dias' },
                    ]}
                  />
                }
              />
              <dl className="grid grid-cols-2 overflow-hidden *:px-4 *:py-3.5 *:shadow-[1px_0_0_var(--c-line),0_1px_0_var(--c-line)] sm:*:px-5 lg:grid-cols-4">
                <Numero rotulo="Faturamento" valor={op && moeda(op.faturamento_periodo)} />
                <Numero rotulo="OS concluídas" valor={op?.os_concluidas_periodo} />
                <Numero rotulo="Retornos" valor={op?.retornos_periodo} />
                <Numero rotulo="Garantias acionadas" valor={op?.garantias_acionadas_periodo} />
              </dl>
            </Painel>
          )}

          {veGestao && (
            <>
              <Bloco titulo="Ordens de serviço por status" rota="/operacao/ordens-de-servico" rotulo="Ver ordens">
                <Situacao consulta={ordens}>
                  {(r) => <Distribuicao vazio="Nenhuma ordem de serviço registrada." itens={r.status.map((x) => ({ rotulo: x.nome, n: x.n, cor: CLASSE_COR_STATUS[x.cor] ?? 'bg-ink-3' }))} />}
                </Situacao>
              </Bloco>

              <div className="grid min-w-0 gap-5 md:grid-cols-2">
                <Bloco titulo="Financeiro" rota={podeVer('financeiro') ? '/gestao/financeiro' : undefined} rotulo="Abrir">
                  <Situacao consulta={ordens}>
                    {(r) => (
                      <dl className="flex flex-col gap-3.5 px-4 py-3.5 sm:px-5">
                        <Numero rotulo="Total das ordens" valor={moeda(r.total)} />
                        <div className="grid grid-cols-2 gap-4">
                          <Numero rotulo="Recebido" valor={moeda(r.pago)} />
                          <Numero rotulo="A receber" valor={moeda(r.receber)} />
                        </div>
                      </dl>
                    )}
                  </Situacao>
                </Bloco>

                <Bloco titulo="Garantias" rota={podeVer('garantias') ? '/operacao/garantias' : undefined} rotulo="Ver garantias">
                  <Situacao consulta={garantias}>
                    {(g) => (
                      <Distribuicao
                        vazio="Nenhuma garantia registrada."
                        itens={[
                          { rotulo: 'Vigentes', n: g.vigentes, cor: 'bg-ok' },
                          { rotulo: 'Acionadas', n: g.acionadas, cor: 'bg-warn' },
                          { rotulo: 'Expiradas', n: g.expiradas, cor: 'bg-ink-3' },
                        ]}
                      />
                    )}
                  </Situacao>
                </Bloco>
              </div>
            </>
          )}
        </div>

        <div className="grid min-w-0 content-start gap-5 md:grid-cols-2 xl:grid-cols-1">
          {veGestao && op && (
            <Bloco titulo="Precisa de atenção">
              <ul>
                <Pendencia rota="/gestao/indicadores" rotulo="Ações vencidas" n={op.acoes_vencidas} />
                <Pendencia rota="/relacionamento/follow-up" rotulo="Retornos ao cliente atrasados" n={op.follow_ups_atrasados} />
                <Pendencia rota="/operacao/pecas-em-teste" rotulo="Peças em teste com prazo vencido" n={op.pecas_teste_vencidas} />
                <Pendencia rota="/operacao/patio" rotulo="Aguardando peça" n={op.aguardando_peca} />
                <Pendencia rota="/operacao/pecas-em-teste" rotulo="Peças em teste" n={op.pecas_teste_abertas} />
              </ul>
            </Bloco>
          )}

          <Bloco titulo="Cadastros">
            <Situacao consulta={cadastros}>
              {(c) => (
                <ul>
                  <Pendencia rota="/cadastros/clientes" rotulo="Clientes" n={c.clientes} neutro />
                  <Pendencia rota="/cadastros/veiculos" rotulo="Veículos" n={c.veiculos} neutro />
                  <Pendencia rota="/cadastros/usuarios" rotulo="Usuários ativos" n={c.usuarios} neutro />
                </ul>
              )}
            </Situacao>
          </Bloco>

          {veAgenda && (
            <Bloco titulo="Próximos contatos" rota="/relacionamento/follow-up" rotulo="Ver todos">
              <Corpo consulta={agenda} vazio="Nenhum contato pendente.">
                {(itens) => (
                  <ul>
                    {itens.map((f) => {
                      const atrasado = f.data < dia(new Date())
                      return (
                        <li key={f.id} className="flex gap-4 border-t border-line px-4 py-3 first:border-t-0 sm:px-5">
                          <span className={cn('num w-11 shrink-0 text-sm', atrasado ? 'font-medium text-accent-ink' : 'text-ink-3')}>
                            {f.data.slice(8, 10)}/{f.data.slice(5, 7)}
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium text-ink">{f.cliente?.nome_razao ?? 'Sem cliente'}</span>
                            <span className="block truncate text-[13.5px] text-ink-3">{f.proxima_acao}</span>
                          </span>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </Corpo>
            </Bloco>
          )}

          {veEstoque && (
            <Bloco titulo="Estoque abaixo do mínimo" rota="/comercial/estoque" rotulo="Ver estoque">
              <Corpo consulta={estoque} vazio="Nenhum item abaixo do mínimo.">
                {(itens) => (
                  <ul>
                    {itens.map((p) => (
                      <li key={p.id} className="flex items-baseline justify-between gap-4 border-t border-line px-4 py-3 text-sm first:border-t-0 sm:px-5">
                        <span className="min-w-0 truncate text-ink">{p.descricao}</span>
                        <span className="num shrink-0 text-ink-3">
                          <b className="font-semibold text-accent-ink">{numeroBR(Number(p.saldo), 0)}</b> de {numeroBR(Number(p.estoque_minimo), 0)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Corpo>
            </Bloco>
          )}
        </div>
      </div>
    </div>
  )
}

function Bloco({ titulo, rota, rotulo, children }: { titulo: string; rota?: string; rotulo?: string; children: ReactNode }) {
  return (
    <Painel semPadding className="min-w-0 overflow-hidden">
      <div className="flex min-h-12 items-center justify-between gap-3 border-b border-line px-4 sm:px-5">
        <h2 className="font-display text-[15px] font-semibold text-ink">{titulo}</h2>
        {rota && (
          <Link to={rota} className="flex min-h-11 shrink-0 items-center text-[13.5px] text-cyan-ink hover:underline">
            {rotulo}
          </Link>
        )}
      </div>
      {children}
    </Painel>
  )
}

/** O mesmo para uma consulta que devolve um resumo, não uma lista. */
function Situacao<T>({
  consulta,
  children,
}: {
  consulta: { data: T | undefined; isLoading: boolean; isError: boolean; error: unknown; refetch: () => unknown }
  children: (dados: T) => ReactNode
}) {
  if (consulta.isLoading) return <EstadoCarregando />
  if (consulta.isError) {
    return <EstadoErro descricao={mensagemErro(consulta.error)} aoTentarNovamente={() => void consulta.refetch()} />
  }
  return consulta.data ? <>{children(consulta.data)}</> : null
}

/** Quanto cada situação pesa no total: uma barra só e a conta de cada uma. */
function Distribuicao({ itens, vazio }: { itens: Array<{ rotulo: string; n: number; cor: string }>; vazio: string }) {
  const total = itens.reduce((soma, i) => soma + i.n, 0)
  if (total === 0) return <p className="px-4 py-6 text-sm text-ink-3 sm:px-5">{vazio}</p>
  return (
    <div className="flex flex-col gap-3 px-4 py-4 sm:px-5">
      <div aria-hidden className="flex h-2 gap-px overflow-hidden rounded-sm bg-surface-2">
        {itens.filter((i) => i.n > 0).map((i) => <span key={i.rotulo} className={i.cor} style={{ width: `${(i.n / total) * 100}%` }} />)}
      </div>
      <ul className="flex flex-col gap-2 text-sm">
        {itens.map((i) => (
          <li key={i.rotulo} className="flex items-center gap-2.5">
            <span aria-hidden className={cn('size-2 shrink-0 rounded-sm', i.cor)} />
            <span className="min-w-0 flex-1 truncate text-ink-2">{i.rotulo}</span>
            <span className="num font-semibold text-ink">{i.n}</span>
            <span className="num w-10 text-right text-ink-3">{Math.round((i.n / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Carregando, erro com nova tentativa, vazio ou conteúdo — igual em todos os blocos. */
function Corpo<T>({
  consulta,
  vazio,
  children,
}: {
  consulta: { data: T[] | undefined; isLoading: boolean; isError: boolean; error: unknown; refetch: () => unknown }
  vazio: string
  children: (linhas: T[]) => ReactNode
}) {
  if (consulta.isLoading) return <EstadoCarregando />
  if (consulta.isError) {
    return <EstadoErro descricao={mensagemErro(consulta.error)} aoTentarNovamente={() => void consulta.refetch()} />
  }
  if (!consulta.data?.length) return <p className="px-4 py-6 text-sm text-ink-3 sm:px-5">{vazio}</p>
  return <>{children(consulta.data)}</>
}

function ListaPatio({ linhas }: { linhas: LinhaPatioVeiculo[] }) {
  return (
    <ul>
      {linhas.slice(0, 8).map((v) => (
        <li key={v.os_id} className="border-t border-line first:border-t-0">
          <Link
            to={`/operacao/ordens-de-servico?os=${v.os_id}`}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3 text-sm transition-colors hover:bg-surface-2/60 sm:px-5 md:grid-cols-[92px_minmax(0,1.4fr)_minmax(0,1fr)_110px]"
          >
            <span className="num font-semibold text-ink max-md:order-1">{v.placa ?? '—'}</span>
            <span className="min-w-0 max-md:order-3 max-md:col-span-2">
              <span className="block truncate text-ink">{v.cliente_nome ?? '—'}</span>
              <span className="block truncate text-[13px] text-ink-3">
                <span className="num">OS {v.os_numero}</span>
                {v.veiculo_descricao && ` · ${v.veiculo_descricao}`}
              </span>
            </span>
            <span className="min-w-0 truncate max-md:order-4">
              <Selo tom={TOM_COR_STATUS[v.status_cor ?? ''] ?? 'neutro'}>{v.status_nome ?? 'Sem status'}</Selo>
            </span>
            <span className={cn('num text-right text-[13px] whitespace-nowrap max-md:order-2', v.sla_vencido ? 'font-medium text-accent-ink' : 'text-ink-3', 'max-md:order-5')}>
              {v.previsao_em ? quando(v.previsao_em) : `há ${duracao(v.segundos_na_oficina)}`}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

function Numero({ rotulo, valor }: { rotulo: string; valor: string | number | null | undefined }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13.5px] text-ink-2">{rotulo}</dt>
      <dd className="num mt-0.5 truncate font-display text-lg font-semibold text-ink sm:text-xl">{valor ?? '—'}</dd>
    </div>
  )
}

function Pendencia({ rota, rotulo, n, neutro }: { rota: string; rotulo: string; n: number; neutro?: boolean }) {
  return (
    <li className="border-t border-line first:border-t-0">
      <Link to={rota} className="flex min-h-12 items-center gap-3 px-4 text-sm transition-colors hover:bg-surface-2/60 sm:px-5">
        <span className="min-w-0 flex-1 text-ink-2">{rotulo}</span>
        <span className={cn('num font-semibold', neutro ? 'text-ink' : n > 0 ? 'text-accent-ink' : 'text-ink-3')}>{n.toLocaleString('pt-BR')}</span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-3" />
      </Link>
    </li>
  )
}
