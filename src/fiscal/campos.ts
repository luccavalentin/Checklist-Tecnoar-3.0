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
  return { cst: c || null, classificacao_tributaria: k || null }
}
