import { dataOmie, fatiasMensais } from './omie.mjs'

/**
 * Coleta tudo o que a Omie sabe sobre o estoque num período.
 *
 * Duas fotografias da posição (véspera do início e fim do período) e, entre
 * elas, cada movimento. É isso que permite provar a conta:
 *   saldo inicial + entradas − saídas = saldo final.
 * Os documentos (recebimentos, NF-e, pedidos, ajustes) vêm junto para
 * conferir se cada um gerou — ou deixou de gerar — o movimento esperado.
 *
 * Os dados ficam crus, exatamente como a Omie devolveu: a auditoria
 * interpreta depois, e dá para reauditar sem consultar a Omie de novo.
 *
 * Com `anterior` (uma coleta salva), só busca de novo as fontes que falharam:
 * uma coleta completa passa de 5 mil consultas e a Omie bloqueia por minutos
 * quem insiste — refazer tudo por causa de uma fonte seria desperdício.
 */
export async function coletar(omie, { de, ate, log = () => {}, anterior = null }) {
  const vespera = new Date(de.getFullYear(), de.getMonth(), de.getDate() - 1)
  const dados = {
    meta: {
      de: dataOmie(de),
      ate: dataOmie(ate),
      posicaoInicial: dataOmie(vespera),
      coletadoEm: anterior?.meta.coletadoEm ?? new Date().toISOString(),
      erros: [],
    },
  }
  const falhouAntes = new Set((anterior?.meta.erros ?? []).map((e) => e.fonte))

  /** Uma fonte que falhar não derruba as outras: vira aviso no painel. */
  async function etapa(chave, nome, fn, vazio = []) {
    if (anterior && anterior[chave] !== undefined && !falhouAntes.has(nome)) {
      dados[chave] = anterior[chave]
      return
    }
    log(`→ ${nome}`)
    try {
      dados[chave] = await fn()
      const n = Array.isArray(dados[chave]) ? dados[chave].length : Object.keys(dados[chave]).length
      log(`  ${n} registro(s)`)
    } catch (e) {
      log(`  FALHOU: ${e.message}`)
      dados.meta.erros.push({ fonte: nome, erro: e.message })
      dados[chave] = vazio
    }
  }

  /* --------------------------------------------------- cadastros base */
  await etapa('locais', 'Locais de estoque (ListarLocaisEstoque)', () =>
    omie.listarTudo('estoque/local/', 'ListarLocaisEstoque', {}, {
      pagina: 'nPagina', tamanho: 'nRegPorPagina', total: 'nTotPaginas', lista: 'locaisEncontrados',
    }))

  await etapa('produtos', 'Produtos (ListarProdutos)', () =>
    omie.listarTudo('geral/produtos/', 'ListarProdutos', {
      apenas_importado_api: 'N', filtrar_apenas_omiepdv: 'N',
      exibir_caracteristicas: 'S', exibir_obs: 'S', exibir_kit: 'S', exibir_tabelas_preco: 'S',
    }, {
      pagina: 'pagina', tamanho: 'registros_por_pagina', porPagina: 500, total: 'total_de_paginas', lista: 'produto_servico_cadastro',
    }))

  // Sem local cadastrado a Omie usa o padrão (código 0 nas consultas).
  const locais = dados.locais.length
    ? dados.locais.map((l) => Number(l.codigo_local_estoque))
    : [0]

  /* ------------------------------------------- posição: início e fim */
  async function posicao(data) {
    const todas = []
    for (const local of locais) {
      const itens = await omie.listarTudo('estoque/consulta/', 'ListarPosEstoque', {
        dDataPosicao: dataOmie(data), cExibeTodos: 'S', codigo_local_estoque: local,
      }, { pagina: 'nPagina', tamanho: 'nRegPorPagina', porPagina: 500, total: 'nTotPaginas', lista: 'produtos' })
      // Garante o local mesmo se a Omie omitir o campo na resposta.
      for (const i of itens) todas.push({ ...i, codigo_local_estoque: i.codigo_local_estoque || local })
    }
    return todas
  }
  await etapa('posicaoInicial', `Posição de estoque em ${dados.meta.posicaoInicial}`, () => posicao(vespera))
  await etapa('posicaoFinal', `Posição de estoque em ${dados.meta.ate}`, () => posicao(ate))

  /* A ficha de estoque da tela do produto na Omie: por local, com previsões,
     última compra e imagens. É uma consulta por produto, então só para quem
     não está inativo ou ainda tem saldo. */
  await etapa('estoqueProduto', 'Ficha de estoque por produto (ObterEstoqueProduto)', async () => {
    const fichas = {}
    const alvo = dados.produtos.filter((p) => String(p.inativo).toUpperCase() !== 'S' || dados.posicaoFinal.some((e) => e.nCodProd === p.codigo_produto && Number(e.nSaldo) !== 0))
    let feitos = 0
    for (const p of alvo) {
      const r = await omie.chamar('estoque/resumo/', 'ObterEstoqueProduto', {
        nIdProduto: p.codigo_produto, dDia: dataOmie(ate), cExibirImagens: 'S',
      })
      if (r) fichas[p.codigo_produto] = r
      if (++feitos % 50 === 0) log(`  ${feitos}/${alvo.length}`)
    }
    return fichas
  }, {})

  /* ------------------------------------------------- movimentações */
  await etapa('movimentos', 'Movimentações (ListarMovimentoEstoque)', async () => {
    const todos = []
    for (const local of locais) {
      for (const [ini, fim] of fatiasMensais(de, ate)) {
        log(`  local ${local} · ${dataOmie(ini)} a ${dataOmie(fim)}`)
        const itens = await omie.listarTudo('estoque/consulta/', 'ListarMovimentoEstoque', {
          dDtInicial: dataOmie(ini), dDtFinal: dataOmie(fim), codigo_local_estoque: local,
        }, { pagina: 'nPagina', tamanho: 'nRegPorPagina', porPagina: 500, total: 'nTotPaginas', lista: 'movProdutoListar' })
        for (const m of itens) todos.push({ ...m, codigo_local_estoque: m.codigo_local_estoque || local })
      }
    }
    return todos
  })

  await etapa('ajustes', 'Ajustes de estoque (ListarAjusteEstoque)', () =>
    omie.listarTudo('estoque/ajuste/', 'ListarAjusteEstoque', {
      data_movimento_de: dados.meta.de, data_movimento_ate: dados.meta.ate, apenas_importado_api: 'N',
    }, { pagina: 'pagina', tamanho: 'registros_por_pagina', porPagina: 500, total: 'total_de_paginas', lista: 'ajuste_estoque_lista' }))

  // A documentação não marca "tipo" como obrigatório, mas a Omie recusa sem ele.
  await etapa('saldoPendente', 'Saldo pendente (ListarSaldoPendente)', () =>
    omie.listarTudo('estoque/consulta/', 'ListarSaldoPendente', {
      lista_local_estoque: 'TODOS', tipo: 'TODOS',
    }, { pagina: 'pagina', tamanho: 'registros_por_pagina', porPagina: 500, total: 'total_de_paginas', lista: 'saldo_pendente_lista' }))

  /* ------------------------------------------------------ documentos */
  await etapa('recebimentos', 'Recebimentos de NF-e (ListarRecebimentos)', () =>
    omie.listarTudo('produtos/recebimentonfe/', 'ListarRecebimentos', {
      dtEmissaoDe: dados.meta.de, dtEmissaoAte: dados.meta.ate, cExibirDetalhes: 'S',
    }, { pagina: 'nPagina', tamanho: 'nRegistrosPorPagina', porPagina: 100, total: 'nTotalPaginas', lista: 'recebimentos' }))

  await etapa('notas', 'NF-e emitidas (ListarNF)', () =>
    omie.listarTudo('produtos/nfconsultar/', 'ListarNF', {
      dEmiInicial: dados.meta.de, dEmiFinal: dados.meta.ate,
    }, { pagina: 'pagina', tamanho: 'registros_por_pagina', porPagina: 100, total: 'total_de_paginas', lista: 'nfCadastro' }))

  await etapa('pedidosCompra', 'Pedidos de compra (PesquisarPedCompra)', () =>
    omie.listarTudo('produtos/pedidocompra/', 'PesquisarPedCompra', {
      dDataInicial: dados.meta.de, dDataFinal: dados.meta.ate,
      lExibirPedidosPendentes: 'T', lExibirPedidosFaturados: 'T', lExibirPedidosRecebidos: 'T',
      lExibirPedidosCancelados: 'T', lExibirPedidosEncerrados: 'T',
      lExibirPedidosRecParciais: 'T', lExibirPedidosFatParciais: 'T',
    }, { pagina: 'nPagina', tamanho: 'nRegsPorPagina', porPagina: 100, total: 'nTotalPaginas', lista: 'pedidos_pesquisa' }))

  await etapa('pedidosVenda', 'Pedidos de venda (ListarPedidos)', () =>
    omie.listarTudo('produtos/pedido/', 'ListarPedidos', {
      apenas_importado_api: 'N', filtrar_por_data_de: dados.meta.de, filtrar_por_data_ate: dados.meta.ate,
    }, { pagina: 'pagina', tamanho: 'registros_por_pagina', porPagina: 100, total: 'total_de_paginas', lista: 'pedido_venda_produto' }))

  /* --------------------------------------- OS, produção e estruturas */
  // A peça usada na OS sai do estoque pela OS (cAcaoProdUtilizados = EST) ou
  // vai como remessa (REM). Pega OS incluídas ou alteradas no período.
  await etapa('ordensServico', 'Ordens de serviço (ListarOS)', () =>
    omie.listarTudo('servicos/os/', 'ListarOS', {
      filtrar_por_data_de: dados.meta.de, filtrar_por_data_ate: dados.meta.ate,
      cExibirProdutos: 'S', cExibirDespesas: 'N', cExibirCaracteristicas: 'N',
    }, { pagina: 'pagina', tamanho: 'registros_por_pagina', porPagina: 100, total: 'total_de_paginas', lista: 'osCadastro' }))

  // Concluídas no período e as que ainda estão abertas (sem data de conclusão).
  await etapa('ordensProducao', 'Ordens de produção (ListarOrdemProducao)', async () => {
    const lista = { pagina: 'pagina', tamanho: 'registros_por_pagina', porPagina: 50, total: 'total_de_paginas', lista: 'cadastros' }
    const concluidas = await omie.listarTudo('produtos/op/', 'ListarOrdemProducao', {
      lExibirItens: true, cConcluida: 'S', dDtConclusaoDe: dados.meta.de, dDtConclusaoAte: dados.meta.ate,
    }, lista)
    const abertas = await omie.listarTudo('produtos/op/', 'ListarOrdemProducao', { lExibirItens: true, cConcluida: 'N' }, lista)
    return [...concluidas, ...abertas]
  })

  await etapa('estruturas', 'Estruturas de produto (ListarEstruturas)', () =>
    omie.listarTudo('geral/malha/', 'ListarEstruturas', { cOrdenarPor: 'CODIGO' },
      { pagina: 'nPagina', tamanho: 'nRegPorPagina', porPagina: 50, total: 'nTotPaginas', lista: 'produtosEncontrados' }))

  dados.meta.chamadas = (anterior?.meta.chamadas ?? 0) + omie.chamadas
  return dados
}
