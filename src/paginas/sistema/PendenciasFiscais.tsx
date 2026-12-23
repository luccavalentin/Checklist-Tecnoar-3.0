import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { numeroBR } from '@/lib/formatos'
import { CabecalhoPainel, Painel } from '@/componentes/ui/Painel'
import { lerPendenciasFiscais, type PendenciasFiscais as Pendencias } from '@/fiscal/dados'

interface Linha {
  rotulo: string
  faltam: number
  de?: number
  /** Texto no lugar da contagem. */
  valor?: string
  rota?: string
}

function linhas(p: Pendencias): Linha[] {
  return [
    { rotulo: 'CNPJ da Tecnoar', faltam: p.empresa_sem_cnpj },
    { rotulo: 'Regime tributário da Tecnoar', faltam: p.empresa_sem_regime },
    {
      rotulo: 'Clientes sem regime tributário',
      faltam: p.clientes_sem_regime,
      de: p.clientes_ativos,
      rota: '/cadastros/clientes?fiscal=pendente',
    },
    {
      rotulo: 'Peças sem NCM',
      faltam: p.produtos_sem_ncm,
      de: p.produtos_ativos,
      rota: '/cadastros/produtos?fiscal=pendente',
    },
    {
      rotulo: 'Peças sem CST',
      faltam: p.produtos_sem_cst,
      de: p.produtos_ativos,
      rota: '/cadastros/produtos?fiscal=pendente',
    },
    {
      rotulo: 'Peças sem classificação tributária',
      faltam: p.produtos_sem_cclass,
      de: p.produtos_ativos,
      rota: '/cadastros/produtos?fiscal=pendente',
    },
    {
      rotulo: 'Serviços sem código da NFS-e',
      faltam: p.servicos_sem_codigo,
      de: p.servicos_ativos,
      rota: '/cadastros/servicos?fiscal=pendente',
    },
    {
      rotulo: 'Serviços sem CST',
      faltam: p.servicos_sem_cst,
      de: p.servicos_ativos,
      rota: '/cadastros/servicos?fiscal=pendente',
    },
    {
      rotulo: 'Serviços sem classificação tributária',
      faltam: p.servicos_sem_cclass,
      de: p.servicos_ativos,
      rota: '/cadastros/servicos?fiscal=pendente',
    },
    {
      rotulo: 'Classificações usadas nos cadastros sem regra de cálculo',
      faltam: p.classificacoes_sem_regra?.length ?? 0,
      valor: p.classificacoes_sem_regra?.join(', '),
    },
  ]
}

/**
 * O que ainda está em branco nos cadastros, para a Tecnoar saber o que pedir à
 * contabilidade. Os números vêm de `fiscal_pendencias()`, que conta o cadastro
 * inteiro; nada é suposto.
 */
export function PendenciasFiscais() {
  const consulta = useQuery({
    queryKey: ['fiscal-pendencias'],
    queryFn: lerPendenciasFiscais,
  })

  if (consulta.isLoading || consulta.isError || !consulta.data) {
    return null
  }

  const todas = linhas(consulta.data)
  const abertas = todas.filter((l) => l.faltam > 0)

  return (
    <Painel semPadding>
      <CabecalhoPainel
        titulo="O que falta preencher"
        descricao={
          abertas.length === 0
            ? 'Todos os cadastros ativos têm os dados fiscais.'
            : 'Dados que a contabilidade precisa informar antes da primeira nota de 2027.'
        }
      />
      {abertas.length > 0 && (
        <ul className="flex flex-col divide-y divide-line">
          {abertas.map((l) => (
            <li key={l.rotulo} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-3">
              <span className="text-sm text-ink">{l.rotulo}</span>
              <span className="flex items-baseline gap-3">
                <span className={cn('num text-sm font-semibold text-warn-ink')}>
                  {l.valor ? l.valor : l.de === undefined ? 'em branco' : `${numeroBR(l.faltam, 0)} de ${numeroBR(l.de, 0)}`}
                </span>
                {l.rota && (
                  <Link
                    to={l.rota}
                    className="text-[13px] font-medium text-accent-ink underline-offset-2 hover:underline"
                  >
                    Ver quais
                  </Link>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Painel>
  )
}
