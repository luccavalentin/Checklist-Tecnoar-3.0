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
import type { DebitoFiscalMensal, EmpresaFiscal, TributoVigencia } from '@/tipos/fiscal'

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
