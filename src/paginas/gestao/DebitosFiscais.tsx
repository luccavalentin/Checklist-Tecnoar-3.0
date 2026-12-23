import { useQuery } from '@tanstack/react-query'
import { mensagemErro } from '@/lib/utils'
import { moeda, numeroBR } from '@/lib/formatos'
import { usePermissoes } from '@/permissoes/PermissoesProvider'
import { CabecalhoPagina } from '@/componentes/ui/Painel'
import { Aviso } from '@/componentes/ui/Aviso'
import { GradeMetricas, Metrica } from '@/componentes/ui/Metrica'
import { Tabela, type Coluna, type EstadoLista } from '@/componentes/ui/Tabela'
import { EstadoCarregando, EstadoSemPermissao } from '@/componentes/ui/Estados'
import { listarDebitosMensais } from '@/fiscal/dados'
import type { DebitoFiscalMensal } from '@/tipos/fiscal'

const TITULO = 'Débitos de IBS e CBS'

/** `2027-03` vira `03/2027`, como a competência é lida na contabilidade. */
function competencia(v: string): string {
  const [ano, mes] = v.split('-')
  return ano && mes ? `${mes}/${ano}` : v
}

function somar(linhas: DebitoFiscalMensal[], campo: 'base' | 'debito_ibs' | 'debito_cbs'): number | null {
  const comValor = linhas.filter((l) => l[campo] !== null && l[campo] !== undefined)
  if (comValor.length === 0) return null
  return comValor.reduce((t, l) => t + Number(l[campo]), 0)
}

/**
 * Débito de IBS e de CBS por competência, a partir da vista
 * `debitos_fiscais_mensal`.
 *
 * As duas colunas nunca viram uma só: crédito de IBS não compensa débito de
 * CBS, nem o contrário (LC 214/2025, art. 47, § 1º, I). E isto é débito, não
 * apuração: o saldo a recolher é débito menos crédito (art. 45), e o crédito
 * nasce das notas de entrada, que este sistema ainda não guarda.
 */
export function DebitosFiscais() {
  const { pode, carregando: carregandoPermissoes } = usePermissoes()
  const podeVer = pode('fiscal', 'visualizar')

  const consulta = useQuery({
    queryKey: ['debitos-fiscais-mensal'],
    enabled: podeVer,
    queryFn: listarDebitosMensais,
  })

  if (carregandoPermissoes) {
    return (
      <div className="flex flex-col gap-5">
        <CabecalhoPagina titulo={TITULO} />
        <EstadoCarregando />
      </div>
    )
  }

  if (!podeVer) {
    return (
      <div className="flex flex-col gap-5">
        <CabecalhoPagina titulo={TITULO} />
        <EstadoSemPermissao descricao="Ver os débitos do período exige a permissão “Fiscal e tributos · visualizar”." />
      </div>
    )
  }

  const linhas = consulta.data ?? []

  const estado: EstadoLista = consulta.isLoading
    ? 'carregando'
    : consulta.isError
      ? 'erro'
      : linhas.length === 0
        ? 'vazio'
        : 'ok'

  const colunas: Array<Coluna<DebitoFiscalMensal>> = [
    {
      chave: 'competencia',
      cabecalho: 'Competência',
      largura: '9rem',
      celula: (l) => <span className="num text-sm font-semibold text-ink">{competencia(l.competencia)}</span>,
    },
    {
      chave: 'ordens',
      cabecalho: 'Ordens',
      alinhamento: 'direita',
      largura: '7rem',
      celula: (l) => <span className="num text-sm text-ink-2">{numeroBR(Number(l.ordens), 0)}</span>,
    },
    {
      chave: 'base',
      cabecalho: 'Base de cálculo',
      alinhamento: 'direita',
      celula: (l) => <span className="num text-sm text-ink">{moeda(l.base === null ? null : Number(l.base))}</span>,
    },
    {
      chave: 'debito_ibs',
      cabecalho: 'Débito de IBS',
      alinhamento: 'direita',
      celula: (l) => (
        <span className="num text-sm font-medium text-ink">
          {moeda(l.debito_ibs === null ? null : Number(l.debito_ibs))}
        </span>
      ),
    },
    {
      chave: 'debito_cbs',
      cabecalho: 'Débito de CBS',
      alinhamento: 'direita',
      celula: (l) => (
        <span className="num text-sm font-medium text-ink">
          {moeda(l.debito_cbs === null ? null : Number(l.debito_cbs))}
        </span>
      ),
    },
  ]

  const totalOrdens = linhas.reduce((t, l) => t + Number(l.ordens), 0)

  return (
    <div className="flex flex-col gap-5">
      <CabecalhoPagina titulo={TITULO} />

      <Aviso tom="info" titulo="Isto é o débito das ordens de serviço, não a apuração do período">
        O que o período deve recolher é o débito menos o crédito. O crédito nasce das notas de entrada, que o sistema
        ainda não guarda — então aqui só aparece o débito destacado nas ordens de serviço. IBS e CBS ficam em colunas
        separadas porque um não compensa o outro.
      </Aviso>

      {linhas.length > 0 && (
        <GradeMetricas colunas={4}>
          <Metrica rotulo="Competências apuradas" valor={numeroBR(linhas.length, 0)} />
          <Metrica rotulo="Ordens de serviço" valor={numeroBR(totalOrdens, 0)} glosa="Somadas todas as competências" />
          <Metrica rotulo="Débito de IBS" valor={moeda(somar(linhas, 'debito_ibs'))} glosa="Acumulado, sem compensar" />
          <Metrica rotulo="Débito de CBS" valor={moeda(somar(linhas, 'debito_cbs'))} glosa="Acumulado, sem compensar" />
        </GradeMetricas>
      )}

      <Tabela
        colunas={colunas}
        linhas={linhas}
        chaveDe={(l) => l.competencia}
        estado={estado}
        mensagemVazio={{
          titulo: 'Nenhuma competência apurada',
          descricao:
            'Só entram aqui as ordens de serviço ativas com IBS e CBS apurados. Sem alíquota cadastrada para a data da OS, não há apuração — e o sistema deixa em branco em vez de registrar zero.',
        }}
        mensagemErro={{
          descricao: mensagemErro(consulta.error),
          aoTentarNovamente: () => void consulta.refetch(),
        }}
      />
    </div>
  )
}
