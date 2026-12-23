/**
 * Tipos da adequação à reforma tributária do consumo — IBS e CBS.
 *
 * Espelham `supabase/migrations/20261224_reforma_tributaria_2027.sql`.
 *
 * Escritos à mão, como os do SOS em `src/sos/tipos.ts`. `src/tipos/supabase.ts`
 * não é só tipo: os testes de banco montam o esqueleto a partir dele (retrato do
 * banco antes das migrações de `supabase/migrations/`). Regerá-lo do banco atual
 * mudaria a base de todos os testes — ver DATABASE.md, "Reforma tributária".
 */

/**
 * Regime do contribuinte. Decide o crédito que o adquirente aproveita:
 * optante pelo Simples não se apropria de créditos (LC 214/2025, art. 47,
 * § 9º, I) e quem compra dele no regime regular credita só o equivalente ao
 * devido naquele regime (art. 47, § 9º, II).
 */
export type RegimeTributario = 'regular' | 'simples' | 'mei' | 'nao_contribuinte'

/** Como o IBS e a CBS chegam ao caixa. Ver `empresa_fiscal.procedimento_split`. */
export type ProcedimentoSplit = 'nenhum' | 'padrao' | 'simplificado'

/** Identidade fiscal da Tecnoar. Uma linha só, por construção. */
export interface EmpresaFiscal {
  unica: boolean
  cnpj: string | null
  razao_social: string | null
  regime: RegimeTributario | null
  regime_desde: string | null
  inscricao_municipal: string | null
  municipio: string | null
  uf: string | null
  procedimento_split: ProcedimentoSplit
  /** Só no Simples: desde quando IBS e CBS são recolhidos fora do DAS. */
  ibs_cbs_por_fora_desde: string | null
  updated_at: string
}

/**
 * Alíquotas por período. `ibs` ou `cbs` nulo quer dizer "ainda não fixada":
 * o sistema deixa de apurar em vez de supor zero.
 */
export interface TributoVigencia {
  id: string
  vigencia_de: string
  vigencia_ate: string | null
  ibs: number | null
  cbs: number | null
  cbs_referencia: number | null
  fonte: string
  created_at: string
}

/**
 * Uma competência da vista `debitos_fiscais_mensal`. IBS e CBS vêm em colunas
 * separadas de propósito: crédito de um não compensa débito do outro
 * (LC 214/2025, art. 47, § 1º, I).
 */
export interface DebitoFiscalMensal {
  competencia: string
  ordens: number
  base: number | null
  debito_ibs: number | null
  debito_cbs: number | null
}

/**
 * Colunas fiscais de `ordens_servico`. São calculadas POR FORA: nenhuma delas
 * entra em `valor_total`, que segue sendo a base comercial de sempre.
 *
 * `tributos_apurados_em` nulo quer dizer que não houve apuração — ou não há
 * alíquota cadastrada para a data, ou a OS é anterior à vigência. As demais
 * colunas ficam nulas junto, nunca zeradas.
 */
export interface TributosOS {
  base_fiscal: number | null
  valor_ibs: number | null
  valor_cbs: number | null
  valor_com_tributos: number | null
  tributos_apurados_em: string | null
  tributos_situacao: SituacaoTributos | null
  /** Itens apurados pela alíquota cheia por não terem cClassTrib no cadastro. */
  tributos_itens_sem_classificacao: number | null
}

/** Por que a OS tem ou não tem IBS e CBS. Quem decide é o banco. */
export type SituacaoTributos =
  | 'apurado'
  | 'sem_aliquota'
  | 'empresa_sem_regime'
  | 'regime_fora_da_data'
  | 'regime_sem_destaque'
  | 'classificacao_sem_regra'

/**
 * Redução de alíquota de um cClassTrib. Os três primeiros dígitos são o CST, e a
 * redução é em % da alíquota: 60 quer dizer que se paga 40% dela.
 */
export interface ClassificacaoTributaria {
  codigo: string
  descricao: string
  reducao_ibs: number
  reducao_cbs: number
  fonte: string
  created_at: string
}

export const ROTULOS_REGIME: Record<RegimeTributario, string> = {
  regular: 'Regime regular',
  simples: 'Simples Nacional',
  mei: 'MEI',
  nao_contribuinte: 'Não contribuinte',
}

export const ROTULOS_SPLIT: Record<ProcedimentoSplit, string> = {
  nenhum: 'Nenhum',
  padrao: 'Padrão',
  simplificado: 'Simplificado',
}

/** O que cada procedimento de split significa na prática, para quem preenche. */
export const EXPLICACAO_SPLIT: Record<ProcedimentoSplit, string> = {
  nenhum:
    'O split payment ainda não alcança a operação. Vale o art. 48: a extinção do débito é dispensada e o crédito do cliente fica condicionado ao destaque correto.',
  padrao: 'O tributo é segregado na liquidação do pagamento.',
  simplificado:
    'O percentual retido não guarda relação com os débitos do período (art. 33, § 2º, III) e o adquirente do regime regular NÃO se credita.',
}

/** Colunas fiscais de `produtos` e `servicos` (CST e cClassTrib do IBS e CBS). */
export interface CamposFiscaisItem {
  cst: string | null
  classificacao_tributaria: string | null
}

/** Colunas fiscais de `servicos`, além das comuns. */
export interface CamposFiscaisServico extends CamposFiscaisItem {
  codigo_servico: string | null
}

/** Coluna fiscal de `clientes`. */
export interface CamposFiscaisCliente {
  regime_tributario: RegimeTributario | null
}

