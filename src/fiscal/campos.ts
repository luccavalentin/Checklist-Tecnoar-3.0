/**
 * Conferência dos códigos fiscais de produto e serviço antes de gravar.
 *
 * O banco recusa o formato errado de qualquer jeito (restrições
 * `produtos_fiscal_formatos` e `servicos_fiscal_formatos`). Conferir aqui só
 * troca a mensagem crua do Postgres por uma frase que diz o que corrigir.
 */
export function validarCamposFiscais(cst: string, classificacao: string) {
  const c = cst.trim()
  const k = classificacao.trim()
  if (c && !/^\d{3}$/.test(c)) throw new Error('O CST do IBS e CBS tem 3 dígitos, só números.')
  if (k && !/^\d{6}$/.test(k)) throw new Error('A classificação tributária (cClassTrib) tem 6 dígitos, só números.')
  if (c && k && k.slice(0, 3) !== c) {
    throw new Error(`A classificação ${k} é do CST ${k.slice(0, 3)}, mas o CST informado é ${c}.`)
  }
  /* Os três primeiros dígitos da classificação são o CST: não se pede duas vezes. */
  return { cst: c || (k ? k.slice(0, 3) : null), classificacao_tributaria: k || null }
}

/**
 * IBS e CBS destacados de uma OS, como o banco gravou. `null` quando não houve
 * apuração — nesse caso o documento não mostra linha nenhuma, em vez de zero.
 */
export function destaqueDaOS(ordem: object): { ibs: number; cbs: number; comTributos: number } | null {
  const o = ordem as {
    valor_ibs?: number | string | null
    valor_cbs?: number | string | null
    valor_com_tributos?: number | string | null
    tributos_apurados_em?: string | null
  }
  if (!o.tributos_apurados_em || o.valor_ibs == null || o.valor_cbs == null || o.valor_com_tributos == null) return null
  return { ibs: Number(o.valor_ibs), cbs: Number(o.valor_cbs), comTributos: Number(o.valor_com_tributos) }
}
