import { useState, type FormEvent } from 'react'
import { AreaTexto, Campo, Entrada, Segmentado, Selecao } from '@/componentes/ui/Campo'
import { Botao } from '@/componentes/ui/Botao'
import { Modal } from '@/componentes/ui/Sobreposicoes'
import { api, useAgir, type Quadro } from './dados'
import { OpcoesPessoas } from './comum'
import { hoje, somarDias } from './regras'
import { PRIORIDADES, type Prioridade, type Tarefa } from './tipos'

/** Cria (sem `tarefa`) ou edita. Monte só quando aberto: o estado nasce das props. */
export function FormTarefa({
  quadro,
  tarefa,
  aoFechar,
  aoCriar,
}: {
  quadro: Quadro
  tarefa?: Tarefa
  aoFechar: () => void
  aoCriar?: (id: string) => void
}) {
  const agir = useAgir()
  const meuId = quadro.eu!.id
  const [d, setD] = useState({
    titulo: tarefa?.titulo ?? '',
    descricao: tarefa?.descricao ?? '',
    responsavel: tarefa ? (tarefa.responsavel_id ?? '') : meuId,
    prioridade: tarefa?.prioridade ?? ('normal' as Prioridade),
    prazo: somarDias(hoje(), 1),
  })
  const [enviando, setEnviando] = useState(false)
  const paraMim = d.responsavel === meuId

  async function salvar(e: FormEvent) {
    e.preventDefault()
    setEnviando(true)
    let nova = ''
    const ok = await agir(
      async () => {
        if (tarefa) await api.editar(tarefa.id, d)
        else nova = await api.criar({ ...d, prazo: d.prazo || null })
      },
      tarefa ? 'Atividade atualizada' : paraMim ? 'Atividade incluída na sua lista' : 'Demanda enviada',
    )
    setEnviando(false)
    if (!ok) return
    aoFechar()
    if (nova) aoCriar?.(nova)
  }

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      titulo={tarefa ? `Editar atividade #${tarefa.numero}` : 'Nova atividade'}
      rodape={
        <>
          <Botao onClick={aoFechar}>Cancelar</Botao>
          <Botao
            variante="primario"
            type="submit"
            form="form-tarefa"
            carregando={enviando}
            disabled={d.titulo.trim().length < 2 || !d.responsavel}
          >
            {tarefa ? 'Salvar' : paraMim ? 'Incluir na minha lista' : 'Enviar demanda'}
          </Botao>
        </>
      }
    >
      <form id="form-tarefa" onSubmit={(e) => void salvar(e)} className="flex flex-col gap-4">
        <Campo rotulo="O que precisa ser feito?" obrigatorio>
          {(p) => (
            <Entrada {...p} value={d.titulo} maxLength={140} onChange={(e) => setD({ ...d, titulo: e.target.value })} />
          )}
        </Campo>
        <Campo
          rotulo="Para quem?"
          obrigatorio
          dica={
            tarefa
              ? undefined
              : paraMim
                ? 'É sua: você ajusta o prazo quando precisar.'
                : 'A pessoa só muda o prazo pedindo prorrogação, e você dá o ok no final.'
          }
        >
          {(p) => (
            <Selecao {...p} value={d.responsavel} onChange={(e) => setD({ ...d, responsavel: e.target.value })}>
              {!d.responsavel && <option value="">Escolha</option>}
              <OpcoesPessoas quadro={quadro} />
            </Selecao>
          )}
        </Campo>
        {!tarefa && (
          <Campo rotulo="Prazo" dica="Deixe em branco se não houver.">
            {(p) => (
              <Entrada {...p} type="date" min={hoje()} value={d.prazo} onChange={(e) => setD({ ...d, prazo: e.target.value })} />
            )}
          </Campo>
        )}
        <Campo rotulo="Prioridade">
          {() => (
            <Segmentado
              rotuloGrupo="Prioridade"
              valor={d.prioridade}
              opcoes={PRIORIDADES}
              onChange={(prioridade) => setD({ ...d, prioridade })}
            />
          )}
        </Campo>
        <Campo rotulo="Detalhes">
          {(p) => (
            <AreaTexto {...p} rows={3} value={d.descricao} onChange={(e) => setD({ ...d, descricao: e.target.value })} />
          )}
        </Campo>
      </form>
    </Modal>
  )
}
