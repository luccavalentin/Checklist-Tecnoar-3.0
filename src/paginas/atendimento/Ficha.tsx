import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { usePermissoes } from '@/permissoes/PermissoesProvider'
import { IconeWhatsApp } from '@/componentes/marca/IconeWhatsApp'
import { Botao, BotaoIcone } from '@/componentes/ui/Botao'
import { Alternador, AreaTexto, Campo, Entrada, Selecao } from '@/componentes/ui/Campo'
import { REF_CLIENTE, SeletorRef } from '@/componentes/ui/SeletorRef'
import { Modal } from '@/componentes/ui/Sobreposicoes'
import { CHAVE, conferir, db, funcao, rpc, useAcao, useEtiquetas, usePessoas, useSetores } from './dados'
import { ETAPAS, PRIORIDADES, nomeContato, telefoneBonito, type Conversa, type Situacao } from './tipos'

interface Cadastro {
  nome: string
  veiculos: Array<{ placa: string; descricao: string }>
  ordens: Array<{ id: string; numero: number; status: string }>
}

/** Quem é o contato, o que já se sabe dele e para onde a conversa vai. */
export function Ficha({ conversa: c, situacao, podeAtender, aoFechar }: { conversa: Conversa; situacao: Situacao; podeAtender: boolean; aoFechar: () => void }) {
  const { podeVer } = usePermissoes()
  const acao = useAcao()
  const etiquetas = useEtiquetas()
  const [transferindo, setTransferindo] = useState(false)
  const [editando, setEditando] = useState(false)
  const [nota, setNota] = useState('')

  const cadastro = useQuery({
    queryKey: [CHAVE, 'cadastro', c.contato.id, c.contato.cliente_id],
    enabled: Boolean(c.contato.cliente_id),
    queryFn: () => rpc<Cadastro | null>('cadastro', { p_contato: c.contato.id }),
  })
  const dados = useQuery({
    queryKey: [CHAVE, 'dados', c.contato.id],
    queryFn: async () =>
      conferir(await db.from('atendimento_contato_dados').select('chave, rotulo, valor').eq('contato_id', c.contato.id).order('rotulo')) as Array<{ chave: string; rotulo: string; valor: string }>,
  })
  const canal = situacao.canais.find((k) => k.id === c.canal_id)
  const marcadas = new Set(c.etiquetas.map((e) => e.etiqueta_id))
  const fazer = (nome: string, args: Record<string, unknown>, feito?: string) => acao.mutate({ fazer: () => rpc(nome, args), feito })

  return (
    <div className="flex flex-col divide-y divide-line pb-20">
      <div className="flex items-start gap-2 p-4">
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-display text-base font-semibold text-ink">{nomeContato(c.contato)}</h2>
          <p className="num mt-0.5 flex items-center gap-1.5 text-sm text-ink-3">
            <IconeWhatsApp oficial aria-hidden className="size-3.5" />
            {telefoneBonito(c.contato.telefone)}
          </p>
        </div>
        {podeAtender && <Botao tamanho="sm" variante="neutro" onClick={() => setEditando(true)}>Editar</Botao>}
        <BotaoIcone rotulo="Fechar dados do contato" tamanho="sm" onClick={aoFechar} className="max-lg:size-10 min-[1240px]:hidden"><X /></BotaoIcone>
      </div>

      {c.resumo && <Bloco titulo="Resumo"><p className="text-sm leading-relaxed text-ink-2">{c.resumo}</p></Bloco>}

      <Bloco titulo="Atendimento">
        <div className="flex flex-col gap-3">
          <Campo rotulo="Etapa">
            {(p) => (
              <Selecao {...p} disabled={!podeAtender} value={c.etapa} onChange={(e) => fazer('classificar', { p_id: c.id, p_etapa: e.target.value })}>
                {ETAPAS.map((e) => <option key={e.valor} value={e.valor}>{e.rotulo}</option>)}
              </Selecao>
            )}
          </Campo>
          <Campo rotulo="Prioridade">
            {(p) => (
              <Selecao {...p} disabled={!podeAtender} value={c.prioridade} onChange={(e) => fazer('classificar', { p_id: c.id, p_prioridade: e.target.value })}>
                {PRIORIDADES.map((e) => <option key={e.valor} value={e.valor}>{e.rotulo}</option>)}
              </Selecao>
            )}
          </Campo>
          {podeAtender && canal?.tipo !== 'particular' && c.status !== 'concluido' && (
            <>
              <div className="flex min-h-9 items-center justify-between gap-3 text-sm text-ink">
                A IA responde esta conversa
              <Alternador
                rotulo="A IA responde esta conversa"
                ativo={c.ia_ligada}
                disabled={!canal?.ia_ativa || acao.isPending}
                onChange={(v) =>
                  acao.mutate({
                    fazer: async () => {
                      await rpc('ligar_ia', { p_id: c.id, p_ligada: v })
                      // Se a última palavra é do cliente, ela já responde agora.
                      if (v && c.ultimo_autor === 'cliente') await funcao('ia', { acao: 'responder', conversaId: c.id })
                    },
                  })
                }
              />
              </div>
              {!canal?.ia_ativa && <p className="-mt-1 text-[13px] text-ink-3">A IA está desligada neste número.</p>}
              <Botao variante="neutro" larguraTotal onClick={() => setTransferindo(true)}>Transferir conversa</Botao>
            </>
          )}
        </div>
      </Bloco>

      {Boolean(etiquetas.data?.length) && (
        <Bloco titulo="Etiquetas">
          <div className="flex flex-wrap gap-1.5">
            {etiquetas.data!.map((e) => {
              const sim = marcadas.has(e.id)
              return (
                <button
                  key={e.id}
                  type="button"
                  aria-pressed={sim}
                  disabled={!podeAtender || acao.isPending}
                  onClick={() => fazer('etiquetar', { p_id: c.id, p_etiqueta: e.id, p_ligada: !sim })}
                  className={cn(
                    'flex min-h-8 items-center gap-2 rounded-md border px-2.5 text-[13px] transition-colors max-lg:min-h-10',
                    sim ? 'border-line-strong bg-surface-2 font-medium text-ink' : 'border-line text-ink-3 hover:text-ink',
                  )}
                >
                  <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: e.cor, opacity: sim ? 1 : 0.4 }} />
                  {e.nome}
                </button>
              )
            })}
          </div>
        </Bloco>
      )}

      {cadastro.data && (
        <Bloco titulo="Cliente do cadastro">
          <p className="text-sm font-medium text-ink">{cadastro.data.nome}</p>
          {cadastro.data.veiculos.length > 0 && (
            <ul className="mt-2 flex flex-col gap-1.5">
              {cadastro.data.veiculos.map((v) => (
                <li key={v.placa} className="flex gap-3 text-sm">
                  <span className="num font-medium text-ink">{v.placa}</span>
                  <span className="truncate text-ink-3">{v.descricao}</span>
                </li>
              ))}
            </ul>
          )}
          {cadastro.data.ordens.length > 0 && (
            <ul className="mt-3 flex flex-col gap-1.5 border-t border-line pt-3">
              {cadastro.data.ordens.map((o) => (
                <li key={o.id} className="flex items-baseline justify-between gap-3 text-sm">
                  {podeVer('ordens_servico') ? (
                    <Link to={`/operacao/ordens-de-servico?os=${o.id}`} className="num shrink-0 text-cyan-ink hover:underline">OS {o.numero}</Link>
                  ) : (
                    <span className="num shrink-0 text-ink">OS {o.numero}</span>
                  )}
                  <span className="truncate text-ink-3">{o.status}</span>
                </li>
              ))}
            </ul>
          )}
        </Bloco>
      )}

      {Boolean(dados.data?.length) && (
        <Bloco titulo="Informado na conversa">
          <dl className="flex flex-col gap-1.5">
            {dados.data!.map((d) => (
              <div key={d.chave} className="flex justify-between gap-4 text-sm">
                <dt className="shrink-0 text-ink-3">{d.rotulo}</dt>
                <dd className="wrap-anywhere text-right text-ink">{d.valor}</dd>
              </div>
            ))}
          </dl>
        </Bloco>
      )}

      {podeAtender && (
        <Bloco titulo="Anotação interna">
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              acao.mutate({ fazer: () => rpc('anotar', { p_id: c.id, p_texto: nota.trim() }), feito: 'Anotação salva' }, { onSuccess: () => setNota('') })
            }}
          >
            <AreaTexto aria-label="Anotação interna" rows={2} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Só a equipe vê" />
            <Botao type="submit" tamanho="sm" variante="neutro" disabled={!nota.trim() || acao.isPending} className="self-end">Salvar anotação</Botao>
          </form>
        </Bloco>
      )}

      {transferindo && <Transferir conversa={c} aoFechar={() => setTransferindo(false)} />}
      {editando && <EditarContato conversa={c} aoFechar={() => setEditando(false)} />}
    </div>
  )
}

function Bloco({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="p-4">
      <h3 className="mb-2.5 text-sm font-semibold text-ink">{titulo}</h3>
      {children}
    </section>
  )
}

function Transferir({ conversa: c, aoFechar }: { conversa: Conversa; aoFechar: () => void }) {
  const pessoas = usePessoas()
  const setores = useSetores()
  const acao = useAcao()
  const [para, setPara] = useState('')
  const [nota, setNota] = useState('')
  const [tipo, id] = para.split(':')
  const recado = nota.trim() || null

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      titulo="Transferir conversa"
      descricao="Quem recebe é avisado na hora e vê o histórico desta conversa."
      rodape={
        <>
          <Botao variante="neutro" onClick={aoFechar}>Cancelar</Botao>
          <Botao
            variante="primario"
            disabled={!para}
            carregando={acao.isPending}
            onClick={() =>
              acao.mutate(
                {
                  fazer: () =>
                    tipo === 'setor'
                      ? rpc('transferir_setor', { p_id: c.id, p_setor: id, p_nota: recado })
                      : rpc('transferir', { p_id: c.id, p_usuario: id, p_nota: recado }),
                  feito: 'Conversa transferida',
                },
                { onSuccess: aoFechar },
              )
            }
          >
            Transferir
          </Botao>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Campo rotulo="Para quem">
          {(p) => (
            <Selecao {...p} value={para} onChange={(e) => setPara(e.target.value)}>
              <option value="">Escolha um setor ou uma pessoa</option>
              <optgroup label="Setores">
                {setores.data?.map((s) => (
                  <option key={s.id} value={`setor:${s.id}`} disabled={!s.atendentes}>{s.nome}{s.atendentes ? '' : ' (ninguém atende)'}</option>
                ))}
              </optgroup>
              <optgroup label="Pessoas">
                {pessoas.data?.filter((x) => x.atende && x.id !== c.responsavel_id).map((x) => <option key={x.id} value={`pessoa:${x.id}`}>{x.nome}</option>)}
              </optgroup>
            </Selecao>
          )}
        </Campo>
        <Campo rotulo="Recado para quem recebe">
          {(p) => <AreaTexto {...p} rows={2} value={nota} onChange={(e) => setNota(e.target.value)} />}
        </Campo>
      </div>
    </Modal>
  )
}

function EditarContato({ conversa: c, aoFechar }: { conversa: Conversa; aoFechar: () => void }) {
  const acao = useAcao()
  const [nome, setNome] = useState(c.contato.nome ?? c.contato.nome_whatsapp ?? '')
  const [cliente, setCliente] = useState(c.contato.cliente_id)
  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      titulo="Dados do contato"
      rodape={
        <>
          <Botao variante="neutro" onClick={aoFechar}>Cancelar</Botao>
          <Botao
            variante="primario"
            carregando={acao.isPending}
            onClick={() =>
              acao.mutate(
                { fazer: () => rpc('salvar_contato', { p_contato: c.contato.id, p_nome: nome.trim() || null, p_cliente: cliente }), feito: 'Contato salvo' },
                { onSuccess: aoFechar },
              )
            }
          >
            Salvar
          </Botao>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Campo rotulo="Nome">{(p) => <Entrada {...p} value={nome} onChange={(e) => setNome(e.target.value)} />}</Campo>
        <Campo rotulo="Cliente do cadastro" dica="Ligado ao cadastro, a conversa mostra os veículos e as ordens dele.">
          {(p) => <SeletorRef {...p} config={REF_CLIENTE} valor={cliente} aoSelecionar={(o) => setCliente(o?.id ?? null)} />}
        </Campo>
      </div>
    </Modal>
  )
}
