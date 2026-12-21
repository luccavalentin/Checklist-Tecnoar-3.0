import { dataOmie } from './omie.mjs'

/**
 * Coleta fictícia, no formato cru da Omie, para testar auditoria e painel sem
 * credenciais. Os erros plantados aqui são exatamente os que cada regra deve
 * encontrar — se o painel não acusar algum, a regra está quebrada.
 */
export function dadosDemo() {
  let semente = 42
  const rnd = () => ((semente = (semente * 1103515245 + 12345) % 2147483648) / 2147483648)
  const entre = (a, b) => Math.floor(a + rnd() * (b - a + 1))

  const ate = new Date(); ate.setHours(0, 0, 0, 0)
  const de = new Date(ate.getFullYear() - 1, ate.getMonth(), ate.getDate() + 1)
  const vespera = new Date(de.getFullYear(), de.getMonth(), de.getDate() - 1)
  const dia = (n) => new Date(de.getFullYear(), de.getMonth(), de.getDate() + n)
  const totalDias = Math.round((ate - de) / 86400000)

  const nomes = [
    'Filtro de óleo Mann W950', 'Filtro de combustível Fleetguard FF5052', 'Pastilha de freio dianteira Scania', 'Lona de freio Volvo FH',
    'Correia Poly-V 8PK1590', 'Tensor da correia MB Actros', 'Amortecedor cabine traseiro', 'Lâmpada H7 24V',
    'Óleo motor 15W40 balde 20L', 'Fluido de arrefecimento 5L', 'Sensor ABS roda traseira', 'Válvula pedal de freio Wabco',
    'Rolamento cubo traseiro SKF', 'Retentor cubo traseiro', 'Junta tampa de válvulas', 'Bomba d\'água DAF XF',
    'Compressor de ar recondicionado', 'Mangueira radiador superior', 'Cruzeta cardan 57x144', 'Bucha da barra estabilizadora',
    'Kit embreagem 430mm', 'Atuador da embreagem', 'Sensor de temperatura', 'Relé auxiliar 24V', 'Graxa EP2 balde 20kg',
  ]
  const produtos = nomes.map((descricao, i) => ({
    codigo_produto: 9000100 + i, codigo: `TC-${String(1001 + i)}`, descricao, unidade: i === 8 || i === 24 ? 'BD' : 'UN',
    tipoItem: '00', inativo: i === 22 ? 'S' : 'N', bloqueado: 'N', valor_unitario: 0, descricao_familia: i < 8 ? 'Freios e filtros' : i < 16 ? 'Motor' : 'Transmissão',
    custo: [38, 62, 210, 180, 95, 340, 410, 9, 520, 48, 160, 890, 240, 35, 70, 780, 2600, 85, 150, 22, 3100, 950, 60, 18, 610][i],
  }))
  const cores = ['#0f2747', '#f07c1e', '#3a6ea5', '#5b6780', '#1f8a5b']
  produtos.forEach((p, i) => {
    p.valor_unitario = i === 13 ? 0 : Math.round(p.custo * 1.65 * 100) / 100 // retentor sem preço
    p.ncm = [6, 18].includes(i) ? '' : ['8421.23.00', '8708.30.90', '8483.10.90', '4010.32.00'][i % 4]
    p.ean = i % 4 === 0 ? '' : String(7890000000000 + i * 7919)
    p.marca = ['Mann', 'Fleetguard', 'Frasle', 'Volvo', 'Gates', 'MB', 'Sachs', 'Philips'][i % 8]
    p.modelo = ''
    p.peso_liq = Math.round((0.2 + (i % 7) * 0.9) * 100) / 100
    p.peso_bruto = Math.round(p.peso_liq * 1.1 * 100) / 100
    p.lead_time = 5 + (i % 4) * 3
    p.codigo_produto_integracao = ''
    p.recomendacoes_fiscais = { origem_mercadoria: '0', id_cest: '' }
    p.info = { dInc: '12/03/2024', hInc: '09:14:02', uInc: 'P000123', dAlt: '18/09/2026', hAlt: '16:40:11', uAlt: 'P000123' }
    // "foto" desenhada, só para a demonstração ter imagem; alguns ficam sem
    if (i % 5 !== 2) {
      const c = cores[i % cores.length]
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#f4f5f7"/><circle cx="200" cy="140" r="${60 + (i % 4) * 12}" fill="${c}" opacity=".9"/><circle cx="200" cy="140" r="${24 + (i % 3) * 6}" fill="#f4f5f7"/><text x="200" y="275" font-family="Arial" font-size="22" text-anchor="middle" fill="#5b6780">${p.codigo}</text></svg>`
      p.imagens = [{ url_imagem: 'data:image/svg+xml,' + encodeURIComponent(svg) }]
    } else p.imagens = []
  })

  const locais = [
    { codigo_local_estoque: 4410001, codigo: '01', descricao: 'Almoxarifado matriz', tipo: '1', padrao: 'S', inativo: 'N' },
    { codigo_local_estoque: 4410002, codigo: '02', descricao: 'Caminhão de socorro', tipo: '1', padrao: 'N', inativo: 'N' },
  ]

  const saldo = new Map()
  const cmc = new Map()
  const ini = []
  for (const p of produtos) {
    for (const l of locais) {
      const s = l.codigo === '01' ? entre(2, 30) : (p.codigo_produto % 3 === 0 ? entre(0, 4) : 0)
      saldo.set(`${l.codigo_local_estoque}|${p.codigo_produto}`, s)
      cmc.set(p.codigo_produto, p.custo)
      ini.push(posicao(p, l, s))
    }
  }

  function posicao(p, l, s, extra = {}) {
    return {
      nCodProd: p.codigo_produto, cCodigo: p.codigo, cDescricao: p.descricao, nPrecoUnitario: p.valor_unitario,
      nSaldo: s, fisico: s, reservado: 0, nPendente: 0, nCMC: cmc.get(p.codigo_produto),
      estoque_minimo: l.codigo === '01' ? [4, 4, 2, 2, 3, 1, 1, 10, 2, 4, 2, 1, 2, 4, 2, 1, 0, 2, 2, 6, 1, 1, 2, 10, 1][produtos.indexOf(p)] : 0,
      codigo_local_estoque: l.codigo_local_estoque, ...extra,
    }
  }

  const movimentos = []
  const recebimentos = []
  const notas = []
  const ajustes = []
  const pedidosVenda = []
  const pedidosCompra = []
  let idMov = 700000, idDoc = 50000, nNF = 3200, idReceb = 81000, nfCompra = 140000, idPedido = 61000

  function mover(p, l, n, dir, qtde, extra) {
    const k = `${l.codigo_local_estoque}|${p.codigo_produto}`
    if (dir === 'entrada') {
      const s0 = Math.max(saldo.get(k), 0)
      const custoEntrada = extra.custo ?? cmc.get(p.codigo_produto)
      cmc.set(p.codigo_produto, Math.round(((s0 * cmc.get(p.codigo_produto) + qtde * custoEntrada) / (s0 + qtde || 1)) * 100) / 100)
    }
    saldo.set(k, saldo.get(k) + (dir === 'entrada' ? qtde : -qtde))
    const d = dataOmie(dia(n))
    movimentos.push({
      idMov: ++idMov, idItem: idMov * 10, dtMov: d, dtEmissao: extra.emissao ?? d, codOrigem: extra.codOrigem ?? '', desOrigem: extra.desOrigem ?? '',
      numDoc: extra.numDoc ?? '', numPedido: extra.numPedido ?? '', operacao: extra.operacao, cancelamento: extra.cancelamento ?? 'N', devolucao: 'N',
      idAjuste: extra.idAjuste ?? 0, idDoc: extra.idDoc ?? 0, idPedido: extra.idPedido ?? 0, idCupom: 0, idCte: 0, idRecebimento: extra.idRecebimento ?? 0,
      codigo_local_estoque: l.codigo_local_estoque, idProd: p.codigo_produto, tipo: extra.tipoForcado ?? dir, descricao: p.descricao,
      cmc: cmc.get(p.codigo_produto), qtde, valor: Math.round(qtde * (extra.custo ?? cmc.get(p.codigo_produto)) * 100) / 100, saldo: extra.saldoForcado ?? saldo.get(k),
    })
  }

  const matriz = locais[0], socorro = locais[1]
  const ativos = produtos.filter((p, i) => i !== 16 && i !== 22) // compressor parado, sensor inativo parado

  for (let n = 0; n <= totalDias; n++) {
    if (dia(n).getDay() === 0) continue
    // compras: a cada ~9 dias chega uma NF de fornecedor
    if (n % 9 === 3) {
      const itens = Array.from({ length: entre(2, 5) }, () => ativos[entre(0, ativos.length - 1)])
      const id = ++idReceb, num = String(++nfCompra)
      const chave = '3526' + String(10000000000 + id) + '55001' + num.padStart(9, '0') + '1' + String(id).padStart(8, '0')
      const linhas = [...new Set(itens)].map((p) => ({ p, q: entre(4, 20), c: Math.round(p.custo * (0.92 + rnd() * 0.16) * 100) / 100 }))
      // erro plantado: um recebimento concluído cujo estoque nunca entrou
      const semMovimento = n === 3 + 9 * 20
      for (const { p, q, c } of linhas) {
        if (!semMovimento) mover(p, matriz, n, 'entrada', q, { operacao: '21', desOrigem: 'Recebimento de NF-e', codOrigem: 'REC', numDoc: num, idRecebimento: id, custo: c })
      }
      recebimentos.push(recebimento(id, chave, num, n, linhas, { recebido: 'S' }))
      if (n === 3 + 9 * 28) recebimentos.push(recebimento(id + 500000, chave, num, n, linhas, { recebido: 'S' })) // mesma chave importada duas vezes
    }
    // vendas / OS: saídas quase todo dia
    for (let v = 0; v < entre(1, 3); v++) {
      const p = ativos[entre(0, ativos.length - 1)]
      const local = rnd() < 0.15 ? socorro : matriz
      const k = `${local.codigo_local_estoque}|${p.codigo_produto}`
      const disp = saldo.get(k)
      const q = Math.min(entre(1, 3), Math.max(disp, 0))
      // erro plantado: correia vendida sem estoque (fica negativa)
      const forcarNegativo = p === produtos[4] && n > totalDias - 20
      if (q <= 0 && !forcarNegativo) continue
      const qtde = q > 0 ? q : 2
      const id = ++idDoc, num = String(++nNF), ped = ++idPedido
      mover(p, local, n, 'saida', qtde, { operacao: '11', desOrigem: 'Venda de Produto', codOrigem: 'VEN', numDoc: num, idDoc: id, idPedido: ped, numPedido: String(ped) })
      notas.push(nota(id, num, n, ped, [{ p, q: qtde }]))
      pedidosVenda.push(pedido(ped, n, [{ p, q: qtde }], { faturado: 'S' }))
    }
  }

  // erro plantado: NF cancelada cuja saída não foi estornada
  { const p = produtos[1], id = ++idDoc, num = String(++nNF), n = totalDias - 40
    mover(p, matriz, n, 'saida', 2, { operacao: '11', desOrigem: 'Venda de Produto', numDoc: num, idDoc: id })
    notas.push(nota(id, num, n, 0, [{ p, q: 2 }], { dCan: dataOmie(dia(n + 1)) })) }
  // NF cancelada CORRETAMENTE (com estorno) — não pode gerar alerta
  { const p = produtos[2], id = ++idDoc, num = String(++nNF), n = totalDias - 35
    mover(p, matriz, n, 'saida', 1, { operacao: '11', desOrigem: 'Venda de Produto', numDoc: num, idDoc: id })
    mover(p, matriz, n + 1, 'entrada', 1, { operacao: '11', desOrigem: 'Cancelamento de NF', numDoc: num, idDoc: id, cancelamento: 'S' })
    notas.push(nota(id, num, n, 0, [{ p, q: 1 }], { dCan: dataOmie(dia(n + 1)) })) }
  // erro plantado: NF de saída emitida sem baixa
  { const p = produtos[11], id = ++idDoc, num = String(++nNF); notas.push(nota(id, num, totalDias - 12, 0, [{ p, q: 1 }])) }
  // erro plantado: devolução de venda registrada como saída
  { const p = produtos[0], id = ++idDoc
    mover(p, matriz, totalDias - 60, 'saida', 1, { operacao: '13', desOrigem: 'Devolução de Venda', numDoc: String(++nNF), idDoc: id }) }
  // erro plantado: ajustes repetidos no mesmo produto (lâmpada), e um ENT sem valor
  for (const [n, tipo, q, valor] of [[30, 'SAI', 3, 27], [95, 'SAI', 2, 18], [180, 'ENT', 4, 0], [250, 'SAI', 5, 45]]) {
    const p = produtos[7], id = 990000 + n
    mover(p, matriz, n, tipo === 'ENT' ? 'entrada' : 'saida', q, { operacao: '00', desOrigem: 'Ajuste de Estoque', idAjuste: id, custo: valor ? valor / q : 0 })
    ajustes.push({ id_ajuste: id, codigo_local_estoque: matriz.codigo_local_estoque, id_prod: p.codigo_produto, data: dataOmie(dia(n)), obs: n === 95 ? 'Quebra no manuseio' : '', quantidade: q, valor, tipo, origem: 'AJU', motivo: tipo === 'ENT' ? 'INV' : 'PER' })
  }
  // transferência para o caminhão de socorro feita "na mão" com ajuste
  { const p = produtos[3], id = 995000
    mover(p, socorro, 140, 'entrada', 2, { operacao: '00', desOrigem: 'Ajuste de Estoque', idAjuste: id })
    ajustes.push({ id_ajuste: id, codigo_local_estoque: socorro.codigo_local_estoque, id_prod: p.codigo_produto, data: dataOmie(dia(140)), obs: 'Abastecer socorro', quantidade: 2, valor: 2 * p.custo, tipo: 'ENT', origem: 'AJU', motivo: 'INV' }) }
  // NF de compra parada no recebimento
  recebimentos.push(recebimento(++idReceb, '35260' + '9'.repeat(39), String(++nfCompra), totalDias - 25, [{ p: produtos[20], q: 2, c: 3050 }], { recebido: 'N' }))
  // item de compra marcado para não movimentar
  recebimentos.push(recebimento(++idReceb, '35261' + '8'.repeat(39), String(++nfCompra), totalDias - 50, [{ p: produtos[9], q: 12, c: 47 }], { recebido: 'S', naoMov: true }))
  // pedido parado em Faturar e pedido de compra atrasado
  pedidosVenda.push(pedido(++idPedido, totalDias - 30, [{ p: produtos[21], q: 1 }], { etapa: '50', faturado: 'N' }))
  pedidosCompra.push({ cabecalho_consulta: { nCodPed: 77001, cNumero: '1045', dIncData: dataOmie(dia(totalDias - 45)), dDtPrevisao: dataOmie(dia(totalDias - 15)), cEtapa: '10' },
    produtos_consulta: [{ nCodProd: produtos[20].codigo_produto, cProduto: produtos[20].codigo, cDescricao: produtos[20].descricao, nQtde: 4, nQtdeRec: 0, nValUnit: 3100, nValTot: 12400 }] })

  // erro plantado: venda sem estoque deixa a correia negativa
  { const p = produtos[4], k = `${matriz.codigo_local_estoque}|${p.codigo_produto}`, id = ++idDoc, num = String(++nNF)
    const q = Math.max(saldo.get(k), 0) + 2
    mover(p, matriz, totalDias - 3, 'saida', q, { operacao: '11', desOrigem: 'Venda de Produto', numDoc: num, idDoc: id })
    notas.push(nota(id, num, totalDias - 3, 0, [{ p, q }])) }

  // Os erros acima foram inseridos fora da ordem cronológica: o saldo corrido
  // de cada movimento é refeito na ordem em que a Omie o calcularia.
  movimentos.sort((a, b) => a.dtMov.split('/').reverse().join('').localeCompare(b.dtMov.split('/').reverse().join('')) || a.idMov - b.idMov)
  const corrido = new Map(ini.map((i) => [`${i.codigo_local_estoque}|${i.nCodProd}`, i.nSaldo]))
  for (const m of movimentos) {
    const k = `${m.codigo_local_estoque}|${m.idProd}`
    corrido.set(k, corrido.get(k) + (m.tipo === 'entrada' ? m.qtde : -m.qtde))
    m.saldo = corrido.get(k)
  }

  // posição final: o que a Omie mostraria hoje
  const fim = []
  for (const p of produtos) {
    for (const l of locais) {
      const k = `${l.codigo_local_estoque}|${p.codigo_produto}`
      let s = saldo.get(k)
      const extra = {}
      if (p === produtos[5] && l === matriz) s += 3 // erro plantado: saldo mexido fora dos movimentos
      if (p === produtos[19] && l === matriz) { extra.nCMC = 0 } // erro plantado: sem custo
      if (p === produtos[21] && l === matriz) { extra.reservado = s + 2 } // reservado > físico
      fim.push(posicao(p, l, s, { ...extra, fisico: s }))
    }
  }

  // ObterEstoqueProduto: a ficha por local, como a tela do produto mostra
  const estoqueProduto = {}
  for (const p of produtos) {
    const ultima = recebimentos.filter((r) => r.infoCadastro.cRecebido === 'S').flatMap((r) => r.itensRecebimento.filter((i) => i.itensCabec.nIdProduto === p.codigo_produto).map((i) => ({ d: r.cabec.dEmissaoNFe, c: i.itensCabec.nPrecoUnit }))).at(-1)
    estoqueProduto[p.codigo_produto] = {
      nIdProduto: p.codigo_produto, cCodigo: p.codigo, cDescricao: p.descricao,
      listaEstoque: fim.filter((e) => e.nCodProd === p.codigo_produto).map((e) => ({
        nIdlocal: e.codigo_local_estoque, cDescricaoLocal: locais.find((l) => l.codigo_local_estoque === e.codigo_local_estoque).descricao,
        nFisico: e.fisico, nReservado: e.reservado, nDisponivel: e.fisico - e.reservado, nPrevisaoEntrada: 0, nPrevisaoSaida: e.reservado,
        nCMC: e.nCMC, nPrecoUnitario: p.valor_unitario, nPrecoUltComp: ultima?.c ?? 0, dDtUltComp: ultima?.d ?? '', nEstoqueMinimo: e.estoque_minimo,
      })),
    }
  }

  return {
    meta: { de: dataOmie(de), ate: dataOmie(ate), posicaoInicial: dataOmie(vespera), coletadoEm: new Date().toISOString(), erros: [], chamadas: 0, demo: true },
    locais, produtos: produtos.map(({ custo, ...p }) => p), posicaoInicial: ini, posicaoFinal: fim, estoqueProduto,
    movimentos, ajustes, saldoPendente: [], recebimentos, notas, pedidosCompra, pedidosVenda,
  }

  function recebimento(id, chave, num, n, linhas, { recebido, naoMov = false }) {
    return {
      cabec: { nIdReceb: id, cChaveNfe: chave, cNumeroNFe: num, cSerieNFe: '1', dEmissaoNFe: dataOmie(dia(n)), cRazaoSocial: ['Distribuidora Rodopeças Ltda', 'Freios Sul Comércio', 'Diesel Parts SP'][id % 3], cEtapa: recebido === 'S' ? '60' : '20',
        nValorNFe: linhas.reduce((s, x) => s + x.q * x.c, 0) },
      infoCadastro: { cRecebido: recebido, cCancelada: 'N', cFaturado: 'S', dRec: recebido === 'S' ? dataOmie(dia(n)) : '' },
      itensRecebimento: linhas.map(({ p, q, c }) => ({
        itensCabec: { nIdProduto: p.codigo_produto, cCodigoProduto: p.codigo, cDescricaoProduto: p.descricao, nQtdeNFe: q, nPrecoUnit: c, vTotalItem: q * c, cCFOP: '5.102' },
        itensAjustes: { cNaoGerarMovEstoque: naoMov ? 'S' : 'N', nQtdeRecebida: q, cCFOPEntrada: '1.102', codigo_local_estoque: 4410001 },
      })),
    }
  }
  function nota(id, num, n, ped, itens, { dCan = '' } = {}) {
    return {
      ide: { nNF: num, serie: '1', dEmi: dataOmie(dia(n)), tpNF: '1', finNFe: '1', dCan },
      compl: { nIdNF: id, nIdPedido: ped },
      total: { ICMSTot: { vNF: itens.reduce((s, { p, q }) => s + p.valor_unitario * q, 0) } },
      det: itens.map(({ p, q }) => ({ prod: { cProd: p.codigo, xProd: p.descricao, qCom: q, vUnCom: p.valor_unitario, CFOP: '5.405' }, nfProdInt: { nCodProd: p.codigo_produto } })),
    }
  }
  function pedido(id, n, itens, { faturado, etapa = '60' }) {
    return {
      cabecalho: { codigo_pedido: id, numero_pedido: String(id - 60000), etapa, data_previsao: dataOmie(dia(n)) },
      infoCadastro: { dInc: dataOmie(dia(n)), faturado, cancelado: 'N', dFat: faturado === 'S' ? dataOmie(dia(n)) : '' },
      total_pedido: { valor_total_pedido: itens.reduce((s, { p, q }) => s + p.valor_unitario * q, 0) },
      det: itens.map(({ p, q }) => ({ produto: { codigo_produto: p.codigo_produto, descricao: p.descricao, quantidade: q, valor_unitario: p.valor_unitario }, inf_adic: { nao_movimentar_estoque: 'N' } })),
    }
  }
}
