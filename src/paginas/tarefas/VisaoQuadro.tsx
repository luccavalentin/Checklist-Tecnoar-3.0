import { useState, type ReactNode } from 'react'
import { AlertTriangle, EyeOff } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Entrada, Selecao } from '@/componentes/ui/Campo'
import { EstadoVazio } from '@/componentes/ui/Estados'
import { api, useAgir, type Quadro } from './dados'
import { CartaoTarefa } from './comum'
import * as R from './regras'
import { STATUS, type Status } from './tipos'

const SEM_FILTRO = { setor: '', pessoa: '', busca: '', vencidas: false, semVisto: false }

export function VisaoQuadro({ quadro, abrir }: { quadro: Quadro; abrir: (id: string) => void }) {
  const { tarefas, setores, eu } = quadro
  const agir = useAgir()
  const [f, setF] = useState(SEM_FILTRO)
  const [alvo, setAlvo] = useState<Status | null>(null)
  const [etapa, setEtapa] = useState<Status>('a_fazer')

  const termo = f.busca.trim().toLowerCase()
  const visiveis = tarefas.filter(
    (t) =>
      (!f.setor || t.setor_id === f.setor) &&
      (!f.pessoa || t.responsavel_id === f.pessoa) &&
      (!termo || `${t.titulo} ${t.descricao ?? ''} #${t.numero}`.toLowerCase().includes(termo)) &&
      (!f.vencidas || R.situacaoPrazo(t) === 'vencida') &&
      (!f.semVisto || (t.status !== 'concluida' && !R.vistoAtual(t, eu?.id))) &&
      // O quadro mostra o que está vivo: concluída some depois de uma semana.
      (t.status !== 'concluida' || Date.now() - Date.parse(t.concluida_em ?? '') <= 7 * 864e5),
  )
  const filtrado = Boolean(f.setor || f.pessoa || termo || f.vencidas || f.semVisto)
  const daVisto = Boolean(eu?.gestao || eu?.lidera.length)

  function soltar(status: Status, id: string) {
    setAlvo(null)
    const t = tarefas.find((x) => x.id === id)
    if (!t || !eu || t.status === status) return
    // Encerrar pede retorno ou ok, e mover pede permissão: nesses casos abre a
    // atividade, onde estão as ações que a pessoa pode fazer.
    if (status === 'entregue' || status === 'concluida' || !R.podeMover(t, eu)) return abrir(id)
    void agir(() => api.mover(id, status))
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Entrada
          aria-label="Buscar atividade"
          placeholder="Buscar por nome ou número"
          className="sm:w-64"
          value={f.busca}
          onChange={(e) => setF({ ...f, busca: e.target.value })}
        />
        <Selecao
          aria-label="Setor"
          className="w-auto min-w-36 flex-1 sm:flex-none"
          value={f.setor}
          onChange={(e) => setF({ ...f, setor: e.target.value, pessoa: '' })}
        >
          <option value="">Todos os setores</option>
          {setores
            .filter((s) => s.ativo)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.nome}
              </option>
            ))}
        </Selecao>
        <Selecao
          aria-label="Pessoa"
          className="w-auto min-w-36 flex-1 sm:flex-none"
          value={f.pessoa}
          onChange={(e) => setF({ ...f, pessoa: e.target.value })}
        >
          <option value="">Todas as pessoas</option>
          {quadro.pessoas
            .filter((p) => p.ativa && (!f.setor || p.setor_id === f.setor))
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
        </Selecao>
        <Filtro ativo={f.vencidas} aoMudar={(vencidas) => setF({ ...f, vencidas })}>
          <AlertTriangle aria-hidden /> Vencidas
        </Filtro>
        {daVisto && (
          <Filtro ativo={f.semVisto} aoMudar={(semVisto) => setF({ ...f, semVisto })}>
            <EyeOff aria-hidden /> Sem meu visto
          </Filtro>
        )}
        {filtrado && (
          <button
            type="button"
            className="min-h-10 px-2 text-[13px] font-semibold text-cyan-ink hover:underline"
            onClick={() => setF(SEM_FILTRO)}
          >
            Limpar filtros
          </button>
        )}
      </div>

      {/* No celular, uma etapa por vez: cinco colunas em 360 px não se leem. */}
      <div role="tablist" aria-label="Etapas" className="flex gap-1.5 overflow-x-auto [scrollbar-width:none] lg:hidden">
        {STATUS.map((s) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={etapa === s.id}
            onClick={() => setEtapa(s.id)}
            className={cn(
              'min-h-11 shrink-0 rounded-md border px-3 text-[13px] font-medium',
              etapa === s.id ? 'border-ink bg-ink text-surface' : 'border-line bg-surface text-ink-2',
            )}
          >
            {s.nome} <span className="num">{visiveis.filter((t) => t.status === s.id).length}</span>
          </button>
        ))}
      </div>

      {/* `relative`: sem ele, os textos só para leitor de tela escapam da rolagem e alargam a página. */}
      <div className="relative grid gap-3 lg:grid-cols-[repeat(5,minmax(210px,1fr))] lg:overflow-x-auto lg:pb-2">
        {STATUS.map((s) => {
          const lista = visiveis
            .filter((t) => t.status === s.id)
            .sort(
              s.id === 'concluida'
                ? (a, b) => (b.concluida_em ?? '').localeCompare(a.concluida_em ?? '')
                : R.porUrgencia,
            )
          return (
            <section
              key={s.id}
              aria-label={s.nome}
              onDragOver={(e) => {
                if (!e.dataTransfer.types.includes('text/tarefa')) return
                e.preventDefault()
                setAlvo(s.id)
              }}
              onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setAlvo(null)}
              onDrop={(e) => {
                e.preventDefault()
                soltar(s.id, e.dataTransfer.getData('text/tarefa'))
              }}
              className={cn(
                'flex-col gap-2 rounded-lg lg:flex lg:min-h-[420px] lg:bg-ink/5 lg:p-2.5 dark:lg:bg-surface/60',
                etapa === s.id ? 'flex' : 'hidden',
                alvo === s.id && 'outline-2 -outline-offset-2 outline-accent outline-dashed',
              )}
            >
              <header className="hidden items-baseline justify-between px-1 pb-1 lg:flex" title={s.dica}>
                <h2 className="font-display text-[14px] font-semibold text-ink">{s.nome}</h2>
                <span className="num text-[13px] text-ink-3">{lista.length}</span>
              </header>
              {lista.map((t) => (
                <CartaoTarefa key={t.id} t={t} quadro={quadro} aoAbrir={abrir} arrastavel={t.status !== 'concluida'} />
              ))}
              {!lista.length && (
                <>
                  <p className="hidden px-1 text-[12.5px] text-ink-3 lg:block">
                    {filtrado ? 'Nada com este filtro.' : s.dica}
                  </p>
                  <EstadoVazio
                    className="lg:hidden"
                    compacto
                    titulo={`Nada em ${s.nome.toLowerCase()}`}
                    descricao={filtrado ? 'Mude o filtro para ver outras atividades.' : s.dica}
                  />
                </>
              )}
            </section>
          )
        })}
      </div>
    </div>
  )
}

function Filtro({ ativo, aoMudar, children }: { ativo: boolean; aoMudar: (v: boolean) => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={ativo}
      onClick={() => aoMudar(!ativo)}
      className={cn(
        'inline-flex h-10 items-center gap-2 rounded-md border px-3 text-[13px] font-medium whitespace-nowrap [&_svg]:size-4',
        ativo ? 'border-ink bg-ink text-surface' : 'border-line-strong text-ink-2 hover:text-ink',
      )}
    >
      {children}
    </button>
  )
}
