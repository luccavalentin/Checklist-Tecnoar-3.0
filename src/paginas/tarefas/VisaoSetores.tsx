import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Pencil, Plus } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Botao, BotaoIcone } from '@/componentes/ui/Botao'
import { Alternador, Campo, Entrada, Selecao } from '@/componentes/ui/Campo'
import { Painel } from '@/componentes/ui/Painel'
import { Selo } from '@/componentes/ui/Selo'
import { Modal } from '@/componentes/ui/Sobreposicoes'
import { api, useAgir, type Quadro } from './dados'
import { Avatar, EtiquetaSetor } from './comum'
import type { Pessoa, Setor } from './tipos'

const CORES = ['#fc6400', '#0086c4', '#0e9c74', '#b87400', '#7c5cc4', '#c2417a', '#4a5d77', '#d13328']

/** Setores da oficina, quem é de qual e quem lidera. As contas vêm de Cadastros. */
export function VisaoSetores({ quadro }: { quadro: Quadro }) {
  const [setor, setSetor] = useState<Setor | 'novo' | null>(null)
  const [pessoa, setPessoa] = useState<Pessoa | null>(null)
  const pessoas = quadro.pessoas.filter((p) => p.ativa)

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
      <Painel>
        <div className="flex items-center justify-between gap-3 pb-2">
          <h2 className="font-display text-[16px] font-semibold text-ink">Setores</h2>
          <Botao tamanho="sm" iconeInicio={<Plus />} onClick={() => setSetor('novo')}>
            Novo
          </Botao>
        </div>
        {quadro.setores.length ? (
          <ul>
            {quadro.setores.map((s) => (
              <li key={s.id} className="flex items-center gap-2 border-t border-line py-1.5 first:border-0">
                <EtiquetaSetor setor={s} className={cn('text-[14px] text-ink', !s.ativo && 'opacity-50')} />
                <span className="ml-auto text-[12.5px] text-ink-3">
                  {s.ativo ? `${pessoas.filter((p) => p.setor_id === s.id).length} pessoas` : 'Inativo'}
                </span>
                <BotaoIcone tamanho="sm" rotulo={`Editar ${s.nome}`} onClick={() => setSetor(s)}>
                  <Pencil />
                </BotaoIcone>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13.5px] text-ink-3">Crie os setores para organizar o quadro e definir líderes.</p>
        )}
      </Painel>

      <Painel>
        <h2 className="font-display text-[16px] font-semibold text-ink">Pessoas</h2>
        <p className="pt-1 pb-2 text-[13.5px] text-ink-2">
          Aparece aqui quem tem acesso às tarefas no{' '}
          <Link className="font-semibold text-cyan-ink hover:underline" to="/sistema/perfis-e-permissoes">
            perfil de permissões
          </Link>
          .
        </p>
        <ul>
          {pessoas.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line py-2.5 first:border-0">
              <Avatar pessoa={p} className="size-8" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[14px] font-semibold text-ink">{p.nome}</span>
                <span className="flex flex-wrap items-center gap-x-3 text-[12.5px] text-ink-3">
                  {p.funcao}
                  <EtiquetaSetor setor={quadro.setor(p.setor_id)} />
                </span>
              </span>
              {p.gestao ? (
                <Selo tom="info">Gestão</Selo>
              ) : (
                p.lidera.length > 0 && <Selo tom="ok">Lidera {p.lidera.map((id) => quadro.setor(id)?.nome).join(', ')}</Selo>
              )}
              <BotaoIcone tamanho="sm" rotulo={`Editar ${p.nome}`} onClick={() => setPessoa(p)}>
                <Pencil />
              </BotaoIcone>
            </li>
          ))}
        </ul>
      </Painel>

      {setor && <FormSetor setor={setor === 'novo' ? undefined : setor} aoFechar={() => setSetor(null)} />}
      {pessoa && <FormPessoa quadro={quadro} pessoa={pessoa} aoFechar={() => setPessoa(null)} />}
    </div>
  )
}

function FormSetor({ setor, aoFechar }: { setor?: Setor; aoFechar: () => void }) {
  const agir = useAgir()
  const [nome, setNome] = useState(setor?.nome ?? '')
  const [cor, setCor] = useState(setor?.cor ?? CORES[0])
  const [ativo, setAtivo] = useState(setor?.ativo ?? true)
  const [enviando, setEnviando] = useState(false)

  async function salvar(e: FormEvent) {
    e.preventDefault()
    setEnviando(true)
    const ok = await agir(() => api.salvarSetor(setor?.id ?? null, nome, cor, ativo), 'Setor salvo')
    setEnviando(false)
    if (ok) aoFechar()
  }

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      largura="sm"
      titulo={setor ? 'Editar setor' : 'Novo setor'}
      rodape={
        <>
          <Botao onClick={aoFechar}>Cancelar</Botao>
          <Botao variante="primario" type="submit" form="form-setor" carregando={enviando} disabled={!nome.trim()}>
            Salvar
          </Botao>
        </>
      }
    >
      <form id="form-setor" onSubmit={(e) => void salvar(e)} className="flex flex-col gap-4">
        <Campo rotulo="Nome" obrigatorio>
          {(p) => <Entrada {...p} maxLength={40} value={nome} onChange={(e) => setNome(e.target.value)} />}
        </Campo>
        <div role="radiogroup" aria-label="Cor" className="flex flex-wrap gap-2">
          {CORES.map((c, i) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={cor === c}
              aria-label={`Cor ${i + 1}`}
              onClick={() => setCor(c)}
              style={{ background: c }}
              className={cn('size-9 rounded-full', cor === c && 'ring-2 ring-ink ring-offset-2 ring-offset-surface')}
            />
          ))}
        </div>
        {setor && (
          <label className="flex items-center justify-between gap-3 text-[13.5px] text-ink">
            Setor em uso
            <Alternador rotulo="Setor em uso" ativo={ativo} onChange={setAtivo} />
          </label>
        )}
      </form>
    </Modal>
  )
}

function FormPessoa({ quadro, pessoa, aoFechar }: { quadro: Quadro; pessoa: Pessoa; aoFechar: () => void }) {
  const agir = useAgir()
  const [setor, setSetor] = useState(pessoa.setor_id ?? '')
  const [lidera, setLidera] = useState(pessoa.lidera)
  const [enviando, setEnviando] = useState(false)
  const ativos = quadro.setores.filter((s) => s.ativo || s.id === pessoa.setor_id || pessoa.lidera.includes(s.id))

  async function salvar(e: FormEvent) {
    e.preventDefault()
    setEnviando(true)
    const ok = await agir(() => api.salvarPessoa(pessoa.id, setor || null, lidera), 'Pessoa atualizada')
    setEnviando(false)
    if (ok) aoFechar()
  }

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      largura="sm"
      titulo={pessoa.nome}
      rodape={
        <>
          <Botao onClick={aoFechar}>Cancelar</Botao>
          <Botao variante="primario" type="submit" form="form-pessoa" carregando={enviando}>
            Salvar
          </Botao>
        </>
      }
    >
      <form id="form-pessoa" onSubmit={(e) => void salvar(e)} className="flex flex-col gap-5">
        <Campo rotulo="Setor">
          {(p) => (
            <Selecao {...p} value={setor} onChange={(e) => setSetor(e.target.value)}>
              <option value="">Sem setor</option>
              {ativos.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nome}
                </option>
              ))}
            </Selecao>
          )}
        </Campo>
        {pessoa.gestao ? (
          <p className="text-[13.5px] text-ink-2">Faz parte da gestão, então já acompanha e aprova em todos os setores.</p>
        ) : (
          quadro.eu?.gestao &&
          ativos.length > 0 && (
            <fieldset className="flex flex-col gap-2">
              <legend className="pb-2 text-[13.5px] text-ink-2">
                Lidera estes setores: cobra, dá visto, aprova prazo e edita as atividades deles.
              </legend>
              {ativos.map((s) => (
                <label key={s.id} className="flex min-h-9 items-center gap-2.5 text-[14px]">
                  <input
                    type="checkbox"
                    className="size-4 accent-(--c-accent)"
                    checked={lidera.includes(s.id)}
                    onChange={(e) => setLidera(e.target.checked ? [...lidera, s.id] : lidera.filter((x) => x !== s.id))}
                  />
                  <EtiquetaSetor setor={s} className="text-[14px] text-ink" />
                </label>
              ))}
            </fieldset>
          )
        )}
      </form>
    </Modal>
  )
}
