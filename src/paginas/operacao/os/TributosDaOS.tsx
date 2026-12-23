import { cn, dataHora } from '@/lib/utils'
import { data as fmtData, moeda } from '@/lib/formatos'
import { CabecalhoPainel, Painel } from '@/componentes/ui/Painel'
import { Aviso } from '@/componentes/ui/Aviso'
import type { SituacaoTributos, TributosOS } from '@/tipos/fiscal'
import type { OSListada } from '@/tipos/db'

/** Primeiro dia em que o IBS e a CBS são destacados (EC 132/2023). */
const INICIO_VIGENCIA = '2027-01-01'

/**
 * As colunas fiscais da OS, lidas como vieram do banco.
 *
 * `OrdemServico` é gerado de `src/tipos/supabase.ts`, que ainda não conhece
 * estas colunas — a consulta da OS usa `select('*')`, então os valores chegam
 * de qualquer forma. Ver o cabeçalho de `src/tipos/fiscal.ts`.
 */
function tributos(ordem: OSListada): TributosOS {
  const o = ordem as unknown as Partial<TributosOS>
  return {
    base_fiscal: o.base_fiscal ?? null,
    valor_ibs: o.valor_ibs ?? null,
    valor_cbs: o.valor_cbs ?? null,
    valor_com_tributos: o.valor_com_tributos ?? null,
    tributos_apurados_em: o.tributos_apurados_em ?? null,
    tributos_situacao: o.tributos_situacao ?? null,
    tributos_itens_sem_classificacao: o.tributos_itens_sem_classificacao ?? null,
  }
}

/** O que falta para a OS ter IBS e CBS, e onde resolver. */
function motivo(situacao: SituacaoTributos | null, data: string): string {
  switch (situacao) {
    case 'empresa_sem_regime':
      return 'O regime tributário da Tecnoar ainda não foi informado em Sistema, Identidade Fiscal.'
    case 'regime_fora_da_data':
      return `O regime informado em Identidade Fiscal só começou a valer depois de ${data}.`
    case 'classificacao_sem_regra':
      return 'Um item desta ordem tem CST ou classificação tributária sem regra de cálculo. Confira o cadastro do item e as classificações em Identidade Fiscal.'
    default:
      return `Não há alíquota cadastrada para ${data}.`
  }
}

/**
 * IBS e CBS destacados na ordem de serviço.
 *
 * Nada é calculado aqui: o banco apura no gatilho e esta tela só mostra o que
 * ele gravou. O tributo é somado POR FORA (LC 214/2025, art. 12, § 2º, I) —
 * `valor_total` segue sendo a base comercial, e é ele que continua saindo em
 * todo relatório, PDF e integração que já existia.
 */
export function TributosDaOS({ ordem }: { ordem: OSListada }) {
  const t = tributos(ordem)
  const dataReferencia = ordem.encerrada_em ?? ordem.aberta_em

  /* Sem apuração não se mostra zero: zero afirmaria que o tributo foi apurado
     e deu nada, quando o certo é que não havia alíquota para a data. */
  if (!t.tributos_apurados_em) {
    /* Antes da vigência não falta nada: só não é tempo ainda. Um alerta em toda
       OS de 2026 ensinaria a equipe a ignorar o alerta de verdade. */
    if (dataReferencia && new Date(dataReferencia) < new Date(`${INICIO_VIGENCIA}T00:00:00-03:00`)) {
      return (
        <p className="text-[13px] leading-relaxed text-ink-3">
          IBS e CBS passam a ser destacados nas ordens de serviço de {fmtData(INICIO_VIGENCIA)} em diante.
        </p>
      )
    }
    /* Não é pendência: neste regime o destaque não existe. */
    if (t.tributos_situacao === 'regime_sem_destaque') {
      return (
        <p className="text-[13px] leading-relaxed text-ink-3">
          No regime tributário atual da Tecnoar, a ordem de serviço não destaca IBS e CBS.
        </p>
      )
    }
    return (
      <Aviso tom="atencao" titulo="IBS e CBS não apurados nesta OS">
        {motivo(t.tributos_situacao, dataReferencia ? fmtData(dataReferencia) : 'a data desta ordem')} Até lá os valores
        ficam em branco, e o total da OS continua {moeda(Number(ordem.valor_total))}.
      </Aviso>
    )
  }

  const semClassificacao = t.tributos_itens_sem_classificacao ?? 0

  return (
    <Painel semPadding>
      <CabecalhoPainel
        titulo="IBS e CBS destacados"
        descricao="Calculados pelo banco na data da OS e somados por fora do valor da operação."
      />
      <div className="grid gap-px bg-line sm:grid-cols-4">
        <Valor rotulo="Base de cálculo" valor={moeda(t.base_fiscal)} />
        <Valor rotulo="IBS" valor={moeda(t.valor_ibs)} />
        <Valor rotulo="CBS" valor={moeda(t.valor_cbs)} />
        <Valor rotulo="Total com tributos" valor={moeda(t.valor_com_tributos)} destaque />
      </div>
      <p className="border-t border-line px-5 py-3 text-[13px] leading-relaxed text-ink-3">
        Apurado em {dataHora(t.tributos_apurados_em)}. O total da OS continua sendo{' '}
        {moeda(Number(ordem.valor_total))}, sem tributo embutido.
        {semClassificacao > 0 &&
          ` ${semClassificacao === 1 ? '1 item sem classificação tributária foi calculado' : `${semClassificacao} itens sem classificação tributária foram calculados`} pela alíquota cheia.`}
      </p>
    </Painel>
  )
}

function Valor({ rotulo, valor, destaque }: { rotulo: string; valor: string; destaque?: boolean }) {
  return (
    <div className="flex flex-col gap-1.5 bg-surface px-5 py-4">
      <span className="lbl">{rotulo}</span>
      <span className={cn('num leading-none font-medium', destaque ? 'text-xl text-ink' : 'text-[17px] text-ink-2')}>
        {valor}
      </span>
    </div>
  )
}
