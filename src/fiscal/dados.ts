/**
 * Acesso às tabelas fiscais (IBS e CBS).
 *
 * Mesma saída usada pelo SOS em `src/sos/api.ts`: `src/tipos/supabase.ts`
 * não conhece as tabelas fiscais (ver o cabeçalho de `src/tipos/fiscal.ts`).
 *
 * Quem decide o acesso é a RLS: leitura exige `fiscal:visualizar` e escrita
 * exige `fiscal:configurar`. A interface só deixa de oferecer o que o usuário
 * não pode fazer — ela não é camada de segurança.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import type { ClassificacaoTributaria, DebitoFiscalMensal, EmpresaFiscal, TributoVigencia } from '@/tipos/fiscal'

const db = supabase as unknown as SupabaseClient

/**
 * A linha única da identidade fiscal. Devolve `null` quando não há linha —
 * situação em que a tela diz que o registro não existe, em vez de montar um
 * formulário que não teria onde gravar (a tabela só concede `update`).
 */
export async function lerEmpresaFiscal(): Promise<EmpresaFiscal | null> {
  const { data, error } = await db.from('empresa_fiscal').select('*').eq('unica', true).maybeSingle()
  if (error) throw error
  return (data as EmpresaFiscal | null) ?? null
}

export type CamposEmpresaFiscal = Pick<
  EmpresaFiscal,
  | 'cnpj'
  | 'razao_social'
  | 'regime'
  | 'regime_desde'
  | 'inscricao_municipal'
  | 'municipio'
  | 'uf'
  | 'procedimento_split'
  | 'ibs_cbs_por_fora_desde'
>

export async function gravarEmpresaFiscal(campos: CamposEmpresaFiscal): Promise<void> {
  const { error } = await db.from('empresa_fiscal').update(campos).eq('unica', true)
  if (error) throw error
}

/** Alíquotas cadastradas, da vigência mais recente para a mais antiga. */
export async function listarTributosVigencia(): Promise<TributoVigencia[]> {
  const { data, error } = await db
    .from('tributos_vigencia')
    .select('*')
    .order('vigencia_de', { ascending: false })
  if (error) throw error
  return (data as TributoVigencia[] | null) ?? []
}

/** Débitos por competência, da mais recente para a mais antiga. */
export async function listarDebitosMensais(): Promise<DebitoFiscalMensal[]> {
  const { data, error } = await db
    .from('debitos_fiscais_mensal')
    .select('*')
    .order('competencia', { ascending: false })
  if (error) throw error
  return (data as DebitoFiscalMensal[] | null) ?? []
}

export type CamposVigencia = Pick<TributoVigencia, 'vigencia_de' | 'vigencia_ate' | 'ibs' | 'cbs' | 'cbs_referencia' | 'fonte'>

/**
 * Cadastra ou altera uma vigência. Gravar dispara, no banco, o recálculo das OS
 * do período que ainda não foram pagas (`tg_vigencia_recalcula_os`).
 */
export async function gravarVigencia(campos: CamposVigencia, id?: string): Promise<void> {
  const { error } = id
    ? await db.from('tributos_vigencia').update(campos).eq('id', id)
    : await db.from('tributos_vigencia').insert(campos)
  if (error) throw error
}

export async function listarClassificacoes(): Promise<ClassificacaoTributaria[]> {
  const { data, error } = await db.from('classificacoes_tributarias').select('*').order('codigo')
  if (error) throw error
  return (data as ClassificacaoTributaria[] | null) ?? []
}

export type CamposClassificacao = Omit<ClassificacaoTributaria, 'created_at'>

/** Gravar recalcula, no banco, as OS não pagas que usam a classificação. */
export async function gravarClassificacao(campos: CamposClassificacao, codigoAtual?: string): Promise<void> {
  const { error } = codigoAtual
    ? await db.from('classificacoes_tributarias').update(campos).eq('codigo', codigoAtual)
    : await db.from('classificacoes_tributarias').insert(campos)
  if (error) throw error
}

/** Quantos cadastros ativos ainda estão sem dado fiscal (`fiscal_pendencias`). */
export interface PendenciasFiscais {
  empresa_sem_cnpj: number
  empresa_sem_regime: number
  clientes_ativos: number
  clientes_sem_regime: number
  produtos_ativos: number
  produtos_sem_ncm: number
  produtos_sem_cst: number
  produtos_sem_cclass: number
  servicos_ativos: number
  servicos_sem_codigo: number
  servicos_sem_cst: number
  servicos_sem_cclass: number
  /** cClassTrib usados nos cadastros ativos que ainda não têm regra de cálculo. */
  classificacoes_sem_regra: string[]
}

export async function lerPendenciasFiscais(): Promise<PendenciasFiscais> {
  const { data, error } = await db.rpc('fiscal_pendencias')
  if (error) throw error
  return data as PendenciasFiscais
}
