import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus } from 'lucide-react'
import { mensagemErro } from '@/lib/utils'
import { numeroBR } from '@/lib/formatos'
import { CabecalhoPainel, Painel } from '@/componentes/ui/Painel'
import { Botao } from '@/componentes/ui/Botao'
import { EstadoCarregando, EstadoErro, EstadoVazio } from '@/componentes/ui/Estados'
import { useToast } from '@/componentes/ui/Toast'
import { listarClassificacoes } from '@/fiscal/dados'
import type { ClassificacaoTributaria } from '@/tipos/fiscal'
import { EditorClassificacao } from './EditorClassificacao'

function efeito(c: ClassificacaoTributaria): string {
  const cst = c.codigo.slice(0, 3)
  if (cst === '000') return 'Alíquota cheia'
  if (cst === '400' || cst === '410') return 'Sem IBS e CBS'
  const [ibs, cbs] = [Number(c.reducao_ibs), Number(c.reducao_cbs)]
  if (ibs === cbs) return `Redução de ${numeroBR(ibs, 0)}%`
  return `Redução de ${numeroBR(ibs, 0)}% no IBS e ${numeroBR(cbs, 0)}% na CBS`
}

/**
 * O que cada cClassTrib usado pela Tecnoar faz com a alíquota. Só a tributação
 * integral vem pronta: as demais entram com a fonte, quando a contabilidade
 * disser quais se aplicam.
 */
export function ClassificacoesFiscais({ podeConfigurar }: { podeConfigurar: boolean }) {
  const qc = useQueryClient()
  const toast = useToast()
  /* `undefined`: editor fechado; `null`: nova; objeto: alterando. */
  const [editada, setEditada] = useState<ClassificacaoTributaria | null | undefined>(undefined)
  const consulta = useQuery({ queryKey: ['classificacoes-tributarias'], queryFn: listarClassificacoes })

  return (
    <>
      <Painel semPadding className="max-w-4xl">
        <CabecalhoPainel
          titulo="Classificações tributárias"
          descricao="O cClassTrib do cadastro da peça ou do serviço define quanto da alíquota se aplica."
          acao={
            podeConfigurar ? (
              <Botao variante="neutro" tamanho="sm" iconeInicio={<Plus />} onClick={() => setEditada(null)}>
                Nova classificação
              </Botao>
            ) : undefined
          }
        />
        {consulta.isLoading ? (
          <div className="p-5">
            <EstadoCarregando />
          </div>
        ) : consulta.isError ? (
          <div className="p-5">
            <EstadoErro
              descricao={mensagemErro(consulta.error)}
              aoTentarNovamente={() => void consulta.refetch()}
            />
          </div>
        ) : consulta.data && consulta.data.length > 0 ? (
          <ul className="flex flex-col divide-y divide-line">
            {consulta.data.map((c) => (
              <li key={c.codigo} className="flex flex-col gap-1 px-5 py-4">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="num text-sm font-semibold text-ink">{c.codigo}</span>
                    <span className="text-sm text-ink">{c.descricao}</span>
                  </span>
                  <span className="flex items-center gap-3">
                    <span className="text-[13px] font-medium text-ink-2">{efeito(c)}</span>
                    {podeConfigurar && (
                      <Botao
                        variante="fantasma"
                        tamanho="sm"
                        iconeInicio={<Pencil />}
                        aria-label={`Alterar a classificação ${c.codigo}`}
                        onClick={() => setEditada(c)}
                      >
                        Alterar
                      </Botao>
                    )}
                  </span>
                </div>
                <p className="text-[13px] leading-relaxed text-ink-3">{c.fonte}</p>
              </li>
            ))}
          </ul>
        ) : (
          <div className="p-5">
            <EstadoVazio
              compacto
              titulo="Nenhuma classificação cadastrada"
              descricao="Item com cClassTrib no cadastro só é calculado quando a classificação está aqui."
            />
          </div>
        )}
      </Painel>

      <EditorClassificacao
        aberto={editada !== undefined}
        classificacao={editada ?? null}
        aoFechar={() => setEditada(undefined)}
        aoGravar={() => {
          setEditada(undefined)
          for (const chave of ['classificacoes-tributarias', 'fiscal-pendencias', 'debitos-fiscais-mensal']) {
            void qc.invalidateQueries({ queryKey: [chave] })
          }
          toast.ok('Classificação gravada')
        }}
      />
    </>
  )
}
