import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { mensagemErro } from '@/lib/utils'
import { numeroBR } from '@/lib/formatos'
import { Segmentado, Selecao } from '@/componentes/ui/Campo'
import { EstadoCarregando, EstadoErro } from '@/componentes/ui/Estados'
import { GradeMetricas, Metrica } from '@/componentes/ui/Metrica'
import { Painel } from '@/componentes/ui/Painel'
import { CHAVE, rpc } from './dados'
import type { Situacao } from './tipos'

interface Indicadores {
  conversas: number
  concluidas: number
  emergencias: number
  contatos_novos: number
  primeira_resposta_seg: number | null
  so_ia: number
  ia_respostas: number
  ia_falhas: number
  ia_encaminhou: number
  tokens: number
  por_dia: Array<{ dia: string; conversas: number }>
  por_canal: Array<{ nome: string; conversas: number }>
  por_intencao: Array<{ chave: string; total: number }>
  por_sistema: Array<{ chave: string; total: number }>
  por_pessoa: Array<{ nome: string; mensagens: number; conversas: number }>
}

const dia = (n: number) => new Date(Date.now() - n * 864e5).toLocaleDateString('sv-SE')

function tempo(seg: number | null): string {
  if (seg === null) return '—'
  if (seg < 60) return `${seg} s`
  if (seg < 3600) return `${Math.round(seg / 60)} min`
  return `${numeroBR(seg / 3600, 1)} h`
}

/** "pedido_socorro" → "Pedido socorro". As chaves vêm da classificação da IA. */
const legivel = (chave: string) => {
  const t = chave.replace(/_/g, ' ')
  return t.charAt(0).toUpperCase() + t.slice(1)
}

export function Resultados({ situacao }: { situacao: Situacao }) {
  const [periodo, setPeriodo] = useState<'7' | '30' | '90'>('30')
  const [canal, setCanal] = useState('')
  const canais = situacao.canais.filter((c) => c.tipo !== 'particular')
  const q = useQuery({
    queryKey: [CHAVE, 'indicadores', periodo, canal],
    queryFn: () => rpc<Indicadores>('indicadores', { p_de: dia(Number(periodo) - 1), p_ate: dia(0), p_canal: canal || null }),
  })
  const d = q.data
  const maior = Math.max(1, ...(d?.por_dia.map((x) => x.conversas) ?? []))

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap gap-3">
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
        {canais.length > 1 && (
          <div className="w-full sm:w-60">
            <Selecao aria-label="Número" value={canal} onChange={(e) => setCanal(e.target.value)}>
              <option value="">Todos os números</option>
              {canais.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </Selecao>
          </div>
        )}
      </div>

      {q.isLoading ? (
        <EstadoCarregando />
      ) : !d ? (
        <EstadoErro descricao={mensagemErro(q.error)} aoTentarNovamente={() => void q.refetch()} />
      ) : (
        <>
          <GradeMetricas>
            <Metrica rotulo="Conversas" valor={d.conversas} glosa={`${d.concluidas} ${d.concluidas === 1 ? 'concluída' : 'concluídas'}`} />
            <Metrica rotulo="Primeira resposta" valor={tempo(d.primeira_resposta_seg)} glosa="em metade das conversas" />
            <Metrica rotulo="Resolvidas só pela IA" valor={d.so_ia} glosa={`${d.ia_respostas} ${d.ia_respostas === 1 ? 'resposta' : 'respostas'} da IA`} />
            <Metrica rotulo="Emergências" tom="accent" alerta={d.emergencias > 0} valor={d.emergencias} glosa={`${d.contatos_novos} ${d.contatos_novos === 1 ? 'contato novo' : 'contatos novos'}`} />
          </GradeMetricas>

          <Painel>
            <h2 className="font-display text-[15px] font-semibold text-ink">Conversas por dia</h2>
            <div className="mt-4 flex h-40 items-end gap-px sm:gap-1" role="img" aria-label={`${d.conversas} conversas no período, maior dia com ${maior}`}>
              {d.por_dia.map((x) => (
                <span
                  key={x.dia}
                  title={`${x.dia.slice(8)}/${x.dia.slice(5, 7)}: ${x.conversas}`}
                  className="min-w-0 flex-1 rounded-t-sm bg-cyan"
                  style={{ height: x.conversas ? `${Math.max(4, (x.conversas / maior) * 100)}%` : '1px', opacity: x.conversas ? 1 : 0.3 }}
                />
              ))}
            </div>
            <div className="num mt-2 flex justify-between text-[13px] text-ink-3">
              {[d.por_dia[0], d.por_dia.at(-1)].map((x) => x && <span key={x.dia}>{x.dia.slice(8)}/{x.dia.slice(5, 7)}</span>)}
            </div>
          </Painel>

          <div className="grid gap-5 md:grid-cols-2">
            <Lista titulo="Por número" itens={d.por_canal.map((x) => ({ nome: x.nome, n: x.conversas }))} />
            <Lista titulo="Por atendente" itens={d.por_pessoa.map((x) => ({ nome: x.nome, n: x.conversas }))} />
            <Lista titulo="O que o cliente procura" itens={d.por_intencao.map((x) => ({ nome: legivel(x.chave), n: x.total }))} />
            <Lista titulo="Sistema do veículo" itens={d.por_sistema.map((x) => ({ nome: legivel(x.chave), n: x.total }))} />
          </div>

          <p className="text-[13.5px] text-ink-3">
            A IA passou {d.ia_encaminhou} {d.ia_encaminhou === 1 ? 'conversa' : 'conversas'} para a equipe, falhou {d.ia_falhas}{' '}
            {d.ia_falhas === 1 ? 'vez' : 'vezes'} e usou {numeroBR(d.tokens, 0)} tokens. Números particulares não entram nesta conta.
          </p>
        </>
      )}
    </div>
  )
}

function Lista({ titulo, itens }: { titulo: string; itens: Array<{ nome: string; n: number }> }) {
  const maior = Math.max(1, ...itens.map((i) => i.n))
  return (
    <Painel>
      <h2 className="font-display text-[15px] font-semibold text-ink">{titulo}</h2>
      {itens.length ? (
        <ul className="mt-3 flex flex-col gap-3">
          {itens.slice(0, 8).map((i) => (
            <li key={i.nome}>
              <span className="flex justify-between gap-3 text-sm">
                <span className="truncate text-ink-2">{i.nome}</span>
                <span className="num font-semibold text-ink">{i.n}</span>
              </span>
              <span aria-hidden className="mt-1 block h-1 bg-surface-2">
                <span className="block h-full bg-cyan" style={{ width: `${(i.n / maior) * 100}%` }} />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-ink-3">Sem dados no período.</p>
      )}
    </Painel>
  )
}
