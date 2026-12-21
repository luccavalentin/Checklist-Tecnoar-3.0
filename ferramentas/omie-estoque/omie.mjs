/**
 * Cliente da API Omie para a ferramenta de estoque — SOMENTE LEITURA.
 *
 * Esta ferramenta é paralela ao sistema: ela observa a Omie, nunca altera.
 * Por isso só aceita métodos de consulta (Listar*, Consultar*, Pesquisar*,
 * Obter*, Posicao*). Um IncluirAjusteEstoque digitado por engano aqui seria
 * um lançamento real no estoque da Tecnoar.
 *
 * Documentação: https://developer.omie.com.br/service-list/
 */

const BASE = 'https://app.omie.com.br/api/v1/'
const LEITURA = /^(Listar|Consultar|Consulta|Pesquisar|Obter|Posicao|Movimento)/
const INTERVALO_MS = 400 // a Omie bloqueia por 5 min quem consulta rápido demais por muito tempo
const TENTATIVAS = 5

const esperar = (ms) => new Promise((r) => setTimeout(r, ms))
let ultimaChamada = 0

export class ErroOmie extends Error {
  constructor(mensagem, { codigo, call } = {}) {
    super(mensagem)
    this.codigo = codigo
    this.call = call
  }
}

/** A Omie responde "Não existem registros para a página" como erro; aqui é lista vazia. */
const semRegistros = (msg) => /n[aã]o existem registros/i.test(msg ?? '')

/** Falhas passageiras: vale esperar e tentar de novo. */
const passageiro = (msg) =>
  /redundante|bloquead|limite|tente novamente|broken|timeout|tempo limite|indispon|HTTP (429|50\d)/i.test(msg ?? '')

export function criarCliente({ appKey, appSecret, aoChamar } = {}) {
  if (!appKey || !appSecret) throw new Error('Faltam OMIE_APP_KEY e OMIE_APP_SECRET (veja .env.exemplo).')
  let chamadas = 0

  async function chamar(caminho, call, param = {}) {
    if (!LEITURA.test(call)) {
      throw new ErroOmie(`Método "${call}" bloqueado: esta ferramenta só faz consultas.`, { call })
    }

    for (let tentativa = 1; ; tentativa++) {
      const espera = ultimaChamada + INTERVALO_MS - Date.now()
      if (espera > 0) await esperar(espera)
      ultimaChamada = Date.now()
      chamadas++
      aoChamar?.({ caminho, call, param, tentativa })

      let corpo
      let status = 0
      try {
        const r = await fetch(BASE + caminho, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ call, app_key: appKey, app_secret: appSecret, param: [param] }),
          signal: AbortSignal.timeout(60000),
        })
        status = r.status
        const texto = await r.text()
        try {
          corpo = JSON.parse(texto)
        } catch {
          corpo = { faultstring: `Resposta inválida da Omie (HTTP ${status}).` }
        }
      } catch (e) {
        corpo = { faultstring: `timeout/conexão: ${e?.message ?? e}` }
      }

      const falha = corpo?.faultstring
      if (!falha && status < 400) return corpo
      if (semRegistros(falha)) return null

      const msg = falha ?? `HTTP ${status}`
      // A Omie devolve HTTP 500 até para erro de parâmetro: só se tenta de novo
      // quando a mensagem diz que é passageiro (ou quando nem houve mensagem).
      if (tentativa < TENTATIVAS && (passageiro(msg) || (!falha && status >= 500))) {
        // Bloqueio por consumo diz quanto esperar ("Tente novamente em 300
        // segundos"); "consumo redundante" libera em ~60s.
        const pedido = Number(msg.match(/em (\d+) segundos/i)?.[1] ?? 0)
        const pausa = pedido ? (pedido + 5) * 1000 : /redundante/i.test(msg) ? 61000 : 2000 * 2 ** (tentativa - 1)
        aoChamar?.({ caminho, call, param, tentativa, aviso: `${msg} — nova tentativa em ${Math.round(pausa / 1000)}s` })
        await esperar(pausa)
        continue
      }
      throw new ErroOmie(`${call}: ${msg}`, { codigo: corpo?.faultcode, call })
    }
  }

  /**
   * Percorre todas as páginas. Cada método da Omie batiza a paginação de um
   * jeito (nPagina/pagina, nTotPaginas/total_de_paginas/nTotalPaginas...),
   * então quem chama informa os nomes.
   */
  async function listarTudo(caminho, call, param, { pagina, tamanho, porPagina = 50, total, lista }) {
    const itens = []
    for (let p = 1; ; p++) {
      const r = await chamar(caminho, call, { ...param, [pagina]: p, [tamanho]: porPagina })
      if (!r) break
      const pagItens = r[lista] ?? []
      itens.push(...pagItens)
      const totalPaginas = Number(r[total] ?? 0)
      if (p >= totalPaginas || pagItens.length === 0) break
    }
    return itens
  }

  return { chamar, listarTudo, get chamadas() { return chamadas } }
}

/* -------------------------------------------------------------- datas */

/** Date -> "dd/mm/aaaa", o formato de todas as datas da API Omie. */
export function dataOmie(d) {
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
}

/** "dd/mm/aaaa" -> "aaaa-mm-dd" (ou null). */
export function isoDeOmie(s) {
  const m = String(s ?? '').match(/^(\d{2})\/(\d{2})\/(\d{4})/)
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null
}

/** "aaaa-mm-dd" ou "dd/mm/aaaa" -> Date local. */
export function lerData(s) {
  const iso = isoDeOmie(s) ?? s
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) throw new Error(`Data inválida: ${s} (use dd/mm/aaaa)`)
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
}

/** Fatia [de, ate] em meses — evita consultas gigantes de movimentação. */
export function fatiasMensais(de, ate) {
  const fatias = []
  let ini = new Date(de)
  while (ini <= ate) {
    const fimMes = new Date(ini.getFullYear(), ini.getMonth() + 1, 0)
    const fim = fimMes < ate ? fimMes : new Date(ate)
    fatias.push([new Date(ini), fim])
    ini = new Date(fim.getFullYear(), fim.getMonth(), fim.getDate() + 1)
  }
  return fatias
}
