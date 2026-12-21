import { useState, type FormEvent } from 'react'
import { Pencil, Plus } from 'lucide-react'
import { cn, mensagemErro } from '@/lib/utils'
import { Aviso } from '@/componentes/ui/Aviso'
import { Botao, BotaoIcone } from '@/componentes/ui/Botao'
import { Alternador, AreaTexto, Campo, Entrada, Segmentado, Selecao } from '@/componentes/ui/Campo'
import { EstadoCarregando, EstadoErro, EstadoVazio } from '@/componentes/ui/Estados'
import { Painel } from '@/componentes/ui/Painel'
import { Selo } from '@/componentes/ui/Selo'
import { Modal } from '@/componentes/ui/Sobreposicoes'
import { api, useAgir, useRotinas, type Quadro } from './dados'
import { Avatar, EtiquetaSetor, OpcoesPessoas, SeloPrioridade } from './comum'
import * as R from './regras'
import { PRIORIDADES, type Frequencia, type Rotina } from './tipos'

const FREQUENCIAS: Array<{ valor: Frequencia; rotulo: string }> = [
  { valor: 'diaria', rotulo: 'Todo dia' },
  { valor: 'semanal', rotulo: 'Semanal' },
  { valor: 'mensal', rotulo: 'Mensal' },
  { valor: 'anual', rotulo: 'Anual' },
]

/** O que se repete: o servidor coloca cada ocorrência no quadro na data certa. */
export function VisaoFixas({ quadro, podeCriar }: { quadro: Quadro; podeCriar: boolean }) {
  const rotinas = useRotinas()
  const [editando, setEditando] = useState<Rotina | 'nova' | null>(null)
  const ano = new Date().getFullYear()
  const mes = new Date().getMonth()
  const eu = quadro.eu!

  if (rotinas.isLoading) return <EstadoCarregando />
  if (rotinas.isError) return <EstadoErro descricao={mensagemErro(rotinas.error)} aoTentarNovamente={() => void rotinas.refetch()} />
  const lista = [...(rotinas.data ?? [])].sort((a, b) => Number(b.ativa) - Number(a.ativa) || a.titulo.localeCompare(b.titulo))
  const botaoNova = podeCriar && (
    <Botao variante="secundario" iconeInicio={<Plus />} onClick={() => setEditando('nova')}>
      Nova atividade fixa
    </Botao>
  )

  return (
    <div className="flex flex-col gap-4">
      {lista.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-[64ch] text-[13.5px] text-ink-2">
            Entram sozinhas no quadro: as diárias no próprio dia, as semanais 2 dias antes, as mensais 5 e as anuais 15.
          </p>
          {botaoNova}
        </div>
      )}
      {lista.length ? (
        <Painel semPadding>
          <ul>
            {lista.map((r) => (
              <li
                key={r.id}
                className="grid items-center gap-x-6 gap-y-3 border-t border-line px-4 py-3.5 first:border-0 xl:grid-cols-[minmax(0,1fr)_200px_auto_40px]"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-[14px] font-semibold text-ink">{r.titulo}</span>
                    {!r.ativa && <Selo>Pausada</Selo>}
                    <SeloPrioridade prioridade={r.prioridade} />
                  </span>
                  <span className="text-[13px] text-ink-2">{R.descreverFrequencia(r)}</span>
                </div>
                <span className="flex min-w-0 items-center gap-2.5">
                  <Avatar pessoa={quadro.pessoa(r.responsavel_id)} />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-[13px] text-ink">{quadro.pessoa(r.responsavel_id)?.nome}</span>
                    <EtiquetaSetor setor={quadro.setor(r.setor_id)} />
                  </span>
                </span>
                <ol
                  className={cn('num grid grid-cols-12 gap-0.5 text-center text-[12.5px]', !r.ativa && 'opacity-50')}
                  aria-label={`Vezes por mês em ${ano}`}
                >
                  {R.vezesPorMes(r, ano).map((n, i) => (
                    <li
                      key={i}
                      title={`${R.MESES[i]}: ${n} ${n === 1 ? 'vez' : 'vezes'}`}
                      className={cn(
                        'flex min-w-6 flex-col rounded px-0.5 py-1 leading-tight',
                        n ? 'bg-surface-2 text-ink' : 'text-ink-3',
                        i === mes && n > 0 && 'bg-cyan-soft font-semibold text-cyan-ink',
                      )}
                    >
                      <span className="text-[12px] font-normal text-ink-3">{R.MESES[i].slice(0, 3)}</span>
                      {n || '·'}
                    </li>
                  ))}
                </ol>
                {podeCriar && (r.criado_por === eu.id || R.gere(eu, r.setor_id)) && (
                  <BotaoIcone rotulo={`Editar ${r.titulo}`} onClick={() => setEditando(r)}>
                    <Pencil />
                  </BotaoIcone>
                )}
              </li>
            ))}
          </ul>
        </Painel>
      ) : (
        <EstadoVazio
          titulo="Nenhuma atividade fixa"
          descricao="Cadastre o que se repete: fechamento de caixa, folha, relatórios, renovações."
          acao={botaoNova || undefined}
        />
      )}
      {editando && (
        <FormRotina quadro={quadro} rotina={editando === 'nova' ? undefined : editando} aoFechar={() => setEditando(null)} />
      )}
    </div>
  )
}

function FormRotina({ quadro, rotina, aoFechar }: { quadro: Quadro; rotina?: Rotina; aoFechar: () => void }) {
  const agir = useAgir()
  const eu = quadro.eu!
  const [enviando, setEnviando] = useState(false)
  const [d, setD] = useState({
    id: rotina?.id ?? null,
    titulo: rotina?.titulo ?? '',
    descricao: rotina?.descricao ?? '',
    responsavel_id: rotina?.responsavel_id ?? eu.id,
    frequencia: rotina?.frequencia ?? ('mensal' as Frequencia),
    dias_semana: rotina?.dias_semana ?? [1],
    dia_mes: rotina?.dia_mes ?? 5,
    mes: rotina?.mes ?? 1,
    prioridade: rotina?.prioridade ?? ('normal' as const),
    ativa: rotina?.ativa ?? true,
  })
  const muda = (c: Partial<typeof d>) => setD((x) => ({ ...x, ...c }))
  const invalido = d.titulo.trim().length < 2 || (d.frequencia === 'semanal' && !d.dias_semana.length)

  async function salvar(e: FormEvent) {
    e.preventDefault()
    setEnviando(true)
    const ok = await agir(
      () => api.salvarRotina(d),
      rotina ? 'Atividade fixa atualizada' : 'Atividade fixa criada. Ela entra no quadro na data certa.',
    )
    setEnviando(false)
    if (ok) aoFechar()
  }

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      titulo={rotina ? 'Editar atividade fixa' : 'Nova atividade fixa'}
      rodape={
        <>
          <Botao onClick={aoFechar}>Cancelar</Botao>
          <Botao variante="primario" type="submit" form="form-rotina" carregando={enviando} disabled={invalido}>
            Salvar
          </Botao>
        </>
      }
    >
      <form id="form-rotina" onSubmit={(e) => void salvar(e)} className="flex flex-col gap-4">
        <Campo rotulo="Atividade" obrigatorio>
          {(p) => <Entrada {...p} maxLength={140} value={d.titulo} onChange={(e) => muda({ titulo: e.target.value })} />}
        </Campo>
        <Campo rotulo="Responsável" obrigatorio>
          {(p) => (
            <Selecao {...p} value={d.responsavel_id} onChange={(e) => muda({ responsavel_id: e.target.value })}>
              <OpcoesPessoas quadro={quadro} permitir={(x) => x.id === eu.id || R.gere(eu, x.setor_id)} />
            </Selecao>
          )}
        </Campo>
        <Campo rotulo="Repete">
          {() => (
            <Segmentado rotuloGrupo="Repete" valor={d.frequencia} opcoes={FREQUENCIAS} onChange={(frequencia) => muda({ frequencia })} />
          )}
        </Campo>
        {d.frequencia === 'semanal' && (
          <div role="group" aria-label="Dias da semana" className="flex flex-wrap gap-1.5">
            {R.DIAS.map((dia, i) => {
              const marcado = d.dias_semana.includes(i)
              return (
                <button
                  key={dia}
                  type="button"
                  aria-pressed={marcado}
                  onClick={() => muda({ dias_semana: marcado ? d.dias_semana.filter((x) => x !== i) : [...d.dias_semana, i] })}
                  className={cn(
                    'min-h-10 rounded-md border px-3 text-[13px] capitalize',
                    marcado ? 'border-ink bg-ink text-surface' : 'border-line-strong text-ink-2',
                  )}
                >
                  {dia.slice(0, 3)}
                </button>
              )
            })}
          </div>
        )}
        {(d.frequencia === 'mensal' || d.frequencia === 'anual') && (
          <div className="grid grid-cols-2 gap-4">
            {d.frequencia === 'anual' && (
              <Campo rotulo="Mês">
                {(p) => (
                  <Selecao {...p} value={d.mes} onChange={(e) => muda({ mes: Number(e.target.value) })}>
                    {R.MESES.map((m, i) => (
                      <option key={m} value={i + 1}>
                        {m}
                      </option>
                    ))}
                  </Selecao>
                )}
              </Campo>
            )}
            <Campo rotulo="Dia">
              {(p) => (
                <Selecao {...p} value={d.dia_mes} onChange={(e) => muda({ dia_mes: Number(e.target.value) })}>
                  {Array.from({ length: 31 }, (_, i) => (
                    <option key={i} value={i + 1}>
                      {i === 30 ? 'Último dia' : i + 1}
                    </option>
                  ))}
                </Selecao>
              )}
            </Campo>
          </div>
        )}
        <Campo rotulo="Prioridade">
          {() => (
            <Segmentado rotuloGrupo="Prioridade" valor={d.prioridade} opcoes={PRIORIDADES} onChange={(prioridade) => muda({ prioridade })} />
          )}
        </Campo>
        <Campo rotulo="Instruções">
          {(p) => <AreaTexto {...p} rows={3} value={d.descricao} onChange={(e) => muda({ descricao: e.target.value })} />}
        </Campo>
        {rotina && (
          <label className="flex items-center justify-between gap-3 text-[13.5px] text-ink">
            Gerar novas atividades
            <Alternador rotulo="Gerar novas atividades" ativo={d.ativa} onChange={(ativa) => muda({ ativa })} />
          </label>
        )}
        {rotina && !d.ativa && <Aviso tom="atencao">Pausada: o que já está no quadro continua lá, mas nada novo entra.</Aviso>}
      </form>
    </Modal>
  )
}
