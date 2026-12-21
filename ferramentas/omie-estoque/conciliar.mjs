/**
 * Conciliação documento × estoque.
 *
 * Para cada documento que deveria mexer no estoque (compra recebida, NF de
 * venda, NF cancelada, OS, ordem de produção) confere se o movimento existe e
 * se a quantidade bate. E classifica cada ajuste manual pelo que a pessoa
 * escreveu na observação: na Tecnoar garantia, uso interno e até venda saem
 * como ajuste "SAI/OPS" (que na Omie significa consumo de ordem de produção).
 *
 * A ideia é responder, produto a produto: o gap que o inventário corrigiu
 * tem explicação em algum documento, ou não tem documento nenhum?
 */

const txt = (v) => (v == null ? '' : String(v).trim())
const sn = (v) => txt(v).toUpperCase() === 'S'
const semAcento = (s) => txt(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
const num = (v) => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.'))
  return isFinite(n) ? n : 0
}
const igual = (a, b) => Math.abs(a - b) < 0.0005
const isoDe = (s) => {
  const m = String(s ?? '').match(/^(\d{2})\/(\d{2})\/(\d{4})/)
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null
}

/** A Omie devolve parte dos textos com UTF-8 lido como Latin-1 ("PRODUÃ‡ÃƒO"). */
export function consertarTexto(s) {
  s = txt(s)
  if (!/Ã[\u0080-¿]|Â[\u0080-¿]/.test(s)) return s
  try {
    const r = Buffer.from(s, 'latin1').toString('utf8')
    return r.includes('�') ? s : r
  } catch {
    return s
  }
}

/* ------------------------------------------------ uso dos ajustes */

export const USOS_AJUSTE = {
  garantia: ['Garantia', 'Peça trocada em garantia, baixada por ajuste. Não existe documento de garantia: o custo some do estoque sem passar por venda ou OS.'],
  venda: ['Venda lançada como ajuste', 'Peça vendida e baixada por ajuste, sem pedido/NF: o faturamento não registra.'],
  baixa_os: ['Peça de OS baixada por ajuste', 'A peça foi usada numa OS, mas saiu por ajuste em vez de ir na OS.'],
  uso_interno: ['Uso interno', 'Oficina, obra, veículos da empresa, ferramenta. Consumo próprio sem centro de custo.'],
  producao: ['Produção fora da OP', 'Entrada ou saída de produção/montagem feita por ajuste, sem ordem de produção.'],
  compra: ['Compra lançada como ajuste', 'Entrada de compra (fornecedor, cliente da oficina) por ajuste, sem recebimento de NF.'],
  novo_cadastro: ['Novo cadastro', 'Saldo inicial de produto recém-cadastrado.'],
  inventario: ['Inventário (contagem)', 'Correção de saldo por contagem, sem dizer a causa.'],
  erro: ['Erro / acerto', 'Correção de erro de lançamento.'],
  custo: ['Ajuste de custo (CMC)', 'Só corrige o custo médio.'],
  sem_obs: ['Sem observação', 'Ajuste sem nenhuma explicação.'],
  outros: ['Outros', 'Observação que não se encaixa nas anteriores.'],
}

/** Lê a observação do ajuste e diz para que ele foi usado. */
export function usoDoAjuste(a) {
  const o = semAcento(consertarTexto(a.obs))
  const ent = a.tipo === 'ENT' || (a.tipo === 'SLD' && a.qtdeMov > 0)
  if (a.motivo === 'CMC') return 'custo'
  if (/GARANTI/.test(o)) return 'garantia'
  if (/\bVENDA|VENDID/.test(o)) return 'venda'
  if (ent && /COMPRA|FORNECEDOR|CLIENTE OFICINA/.test(o)) return 'compra'
  if (/NOVO CADASTRO/.test(o)) return 'novo_cadastro'
  if (/\bO\.?\s?S\b|ORDEM DE SERVICO/.test(o)) return 'baixa_os'
  if (/\bUSO\b|FERRAMENTA|LAVADOR|SAVEIRO|CARRO|OBRA|MORADIA|INSTALACAO DA|MAQUINA/.test(o) && !/PRODUCAO|MONTAGEM/.test(o)) return 'uso_interno'
  if (/PRODUCAO|MONTAGEM|RECONDICION|RECUPERAD|BANCADA/.test(o) || a.motivo === 'OPE' || a.motivo === 'OPS') return o ? 'producao' : 'sem_obs'
  if (/INVENTARIO|CONTAGEM|AJUSTE D[IA]A?\b|DISPONIVEL/.test(o)) return 'inventario'
  if (/ERRO|ACERTO|CORREC/.test(o)) return 'erro'
  if (!o) return 'sem_obs'
  return 'outros'
}

/* ---------------------------------------------------- conciliação */

// Não são erro: OS aberta e remessa ainda não (ou não) passam pelo estoque;
// material de consumo comprado não é estoque de revenda.
const NEUTRAS = new Set(['ok', 'aberta', 'remessa', 'consumo'])

/**
 * @param dados  coleta crua da Omie
 * @param ctx    { movimentos, ajustesPorId, rotulo, nomeLocal, de, ate } já normalizados pela auditoria
 */
export function conciliar(dados, ctx) {
  const { movimentos, ajustesPorId, rotulo, de, ate } = ctx
  const dentro = (d) => d && d >= de && d <= ate
  const divergencias = []
  const tipos = []
  const somaMov = (lista) => lista.reduce((s, m) => s + (m.dir === 'E' ? m.qtde : m.dir === 'S' ? -m.qtde : 0), 0)
  const agrupa = (lista, f) => {
    const m = new Map()
    for (const x of lista) { const k = f(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x) }
    return m
  }
  const registrar = (tipo, base) => {
    const t = { tipo, ...base, itens: 0, ok: 0, divergentes: 0, qtdDoc: 0, qtdMov: 0 }
    tipos.push(t)
    return (item) => {
      t.itens++
      t.qtdDoc += item.qtdDoc
      t.qtdMov += item.qtdMov
      // OS aberta e remessa não são erro: só ainda não (ou não) passam pelo estoque.
      if (NEUTRAS.has(item.situacao)) { t.ok++; if (item.situacao !== 'ok') t.neutros = (t.neutros ?? 0) + 1; return }
      t.divergentes++
      divergencias.push({ tipo, ...item, produto: rotulo(item.prod) })
    }
  }

  const tipoItem = new Map((dados.produtos ?? []).map((p) => [Number(p.codigo_produto), txt(p.tipoItem)]))

  /* ----------------------------------------------- compras */
  {
    const movs = agrupa(movimentos.filter((m) => m.idRecebimento), (m) => `${m.idRecebimento}|${m.prod}`)
    const conta = registrar('compras', { titulo: 'Compras (recebimento de NF-e)', explica: 'Cada item de NF de fornecedor recebida deveria gerar entrada com a mesma quantidade.' })
    for (const r of dados.recebimentos ?? []) {
      const c = r.cabec ?? {}, info = r.infoCadastro ?? {}
      if (sn(info.cCancelada) || !sn(info.cRecebido)) continue
      const data = isoDe(info.dRec) ?? isoDe(c.dEmissaoNFe)
      if (!dentro(data)) continue
      const porProd = new Map()
      for (const i of r.itensRecebimento ?? []) {
        const prod = Number(i.itensCabec?.nIdProduto ?? 0)
        if (!prod || sn(i.itensCabec?.cIgnorarItem)) continue
        const q = num(i.itensAjustes?.nQtdeRecebida) || num(i.itensCabec?.nQtdeNFe)
        const naoMov = sn(i.itensAjustes?.cNaoGerarMovEstoque)
        const atual = porProd.get(prod) ?? { q: 0, naoMov: true, cfop: '' }
        atual.q += q; atual.naoMov = atual.naoMov && naoMov
        atual.cfop = txt(i.itensAjustes?.cCFOPEntrada || i.itensCabec?.cCFOP)
        porProd.set(prod, atual)
      }
      for (const [prod, { q, naoMov, cfop }] of porProd) {
        const mov = somaMov(movs.get(`${c.nIdReceb}|${prod}`) ?? [])
        // Combustível, ferramenta, material de uso: não é estoque de revenda.
        const consumo = naoMov && (/\.(55[1-7]|40[67]|91[2-6])$/.test(cfop) || ['07', '08', '09'].includes(tipoItem.get(prod)))
        const situacao = consumo ? 'consumo' : naoMov ? (mov ? 'divergente' : 'nao_movimenta') : igual(mov, q) ? 'ok' : mov === 0 ? 'sem_movimento' : 'quantidade'
        conta({ prod, doc: `NF ${txt(c.cNumeroNFe)} · ${consertarTexto(c.cRazaoSocial || c.cNome)}`, data, qtdDoc: q, qtdMov: mov, situacao })
      }
    }
  }

  /* ------------------------------------- vendas (NF de saída) */
  {
    const porDoc = agrupa(movimentos.filter((m) => m.idDoc), (m) => `${m.idDoc}|${m.prod}`)
    const porPedido = agrupa(movimentos.filter((m) => m.idPedido), (m) => `${m.idPedido}|${m.prod}`)
    const pedidos = new Map((dados.pedidosVenda ?? []).map((p) => [Number(p.cabecalho?.codigo_pedido), p]))
    const naoMovimentar = new Set()
    for (const p of dados.pedidosVenda ?? []) for (const d of p.det ?? []) if (sn(d.inf_adic?.nao_movimentar_estoque)) naoMovimentar.add(`${p.cabecalho?.codigo_pedido}|${d.produto?.codigo_produto}`)
    const vendas = registrar('vendas', { titulo: 'Vendas (NF-e de saída)', explica: 'Cada item de NF emitida e não cancelada deveria baixar a mesma quantidade (pela NF, pelo pedido ou pela OS que gerou o pedido).' })
    const cancel = registrar('cancelamentos', { titulo: 'NF-e canceladas', explica: 'Ao cancelar, a Omie devolve a peça ao estoque: a soma dos movimentos da nota tem de zerar.' })
    for (const n of dados.notas ?? []) {
      const ide = n.ide ?? {}, compl = n.compl ?? {}
      if (txt(ide.tpNF) !== '1') continue
      const data = isoDe(ide.dEmi)
      if (!dentro(data)) continue
      const porProd = new Map()
      for (const d of n.det ?? []) {
        const prod = Number(d.nfProdInt?.nCodProd ?? 0)
        if (!prod) continue
        // Retorno de conserto/demonstração não é estoque da Tecnoar.
        if (/\.(91[2-6]|55[1-7])$/.test(txt(d.prod?.CFOP))) continue
        porProd.set(prod, (porProd.get(prod) ?? 0) + Math.abs(num(d.prod?.qCom)))
      }
      const doc = `NF ${txt(ide.nNF)}`
      for (const [prod, q] of porProd) {
        const movs = [...(porDoc.get(`${compl.nIdNF}|${prod}`) ?? []), ...(porPedido.get(`${compl.nIdPedido}|${prod}`) ?? [])]
        const unicos = [...new Map(movs.map((m) => [m.id + '|' + m.item, m])).values()]
        if (txt(ide.dCan)) {
          const liquido = somaMov(unicos)
          cancel({ prod, doc, data, qtdDoc: 0, qtdMov: liquido, situacao: igual(liquido, 0) ? 'ok' : 'sem_estorno' })
          continue
        }
        const baixou = -somaMov(unicos.filter((m) => !m.cancelamento))
        const ped = pedidos.get(Number(compl.nIdPedido))
        const viaOS = txt(ped?.cabecalho?.origem_pedido) === 'OS'
        let situacao = igual(baixou, q) ? 'ok' : baixou === 0 ? 'sem_baixa' : 'quantidade'
        if (situacao === 'sem_baixa' && naoMovimentar.has(`${compl.nIdPedido}|${prod}`)) situacao = 'nao_movimenta'
        if (situacao === 'sem_baixa' && viaOS) situacao = 'via_os'
        vendas({ prod, doc, data, qtdDoc: q, qtdMov: baixou, situacao })
      }
    }
  }

  /* ---------------------------------------------- ordens de serviço */
  {
    // Ação EST: a OS baixa a peça (operação 01, idPedido = id da OS).
    // Ação PED: a OS gera um pedido de venda e a baixa vem pela venda. O único
    // elo é a observação do pedido: "Pedido gerado a partir da Ordem de Serviço nº 8809".
    const porOS = agrupa(movimentos.filter((m) => m.operacao === '01' && m.idPedido), (m) => `${m.idPedido}|${m.prod}`)
    const porPedido = agrupa(movimentos.filter((m) => m.idPedido), (m) => `${m.idPedido}|${m.prod}`)
    const pedidoDaOS = new Map()
    for (const p of dados.pedidosVenda ?? []) {
      const n = semAcento(consertarTexto(p.observacoes?.obs_venda)).match(/ORDEM DE SERVICO\D{0,6}(\d+)/)?.[1]
      if (n) pedidoDaOS.set(n, Number(p.cabecalho?.codigo_pedido))
    }
    const conta = registrar('os', { titulo: 'Ordens de serviço (peças usadas)', explica: 'Peça lançada na OS deveria baixar a mesma quantidade quando a OS é faturada: pela própria OS (ação EST) ou pelo pedido de venda que a OS gera (ação PED). Peças de OS baixadas por ajuste aparecem à parte, em "uso dos ajustes".' })
    for (const o of dados.ordensServico ?? []) {
      const cab = o.Cabecalho ?? {}, info = o.InfoCadastro ?? {}
      const pu = o.produtosUtilizados ?? {}
      const itens = pu.produtoUtilizado ?? []
      if (!itens.length) continue
      const faturada = sn(info.cFaturada), cancelada = sn(info.cCancelada)
      const data = isoDe(info.dDtFat) ?? isoDe(cab.dDtPrevisao) ?? isoDe(info.dDtInc)
      if (!dentro(data)) continue
      const acao = txt(pu.cAcaoProdUtilizados).toUpperCase() || 'EST'
      const porProd = new Map()
      for (const i of itens) {
        const prod = Number(i.nCodProdutoPU ?? 0)
        if (prod) porProd.set(prod, (porProd.get(prod) ?? 0) + num(i.nQtdePU))
      }
      const pedido = pedidoDaOS.get(txt(cab.cNumOS))
      for (const [prod, q] of porProd) {
        const movs = acao === 'PED' ? (pedido ? porPedido.get(`${pedido}|${prod}`) ?? [] : []) : porOS.get(`${cab.nCodOS}|${prod}`) ?? []
        const baixou = -somaMov(movs)
        let situacao
        if (cancelada) situacao = igual(baixou, 0) ? 'ok' : 'cancelada_com_baixa'
        else if (acao === 'REM') situacao = 'remessa'
        else if (!faturada) situacao = baixou ? 'ok' : 'aberta'
        else if (acao === 'PED' && !pedido) situacao = 'sem_pedido'
        else situacao = igual(baixou, q) ? 'ok' : baixou === 0 ? 'sem_baixa' : 'quantidade'
        conta({ prod, doc: `OS ${txt(cab.cNumOS)}${acao === 'PED' ? ' (pedido)' : ''}`, data, qtdDoc: cancelada ? 0 : q, qtdMov: baixou, situacao, etapa: txt(cab.cEtapa) })
      }
    }
  }

  /* -------------------------------------------- ordens de produção */
  {
    const movOP = movimentos.filter((m) => m.operacao === '28')
    const porNumero = agrupa(movOP, (m) => (m.numPedido.match(/(\d{4}\/\d+)/)?.[1]) ?? m.numPedido)
    const conta = registrar('producao', { titulo: 'Ordens de produção', explica: 'OP concluída deveria dar entrada da peça produzida e consumir os componentes. OP concluída sem consumo, ou com entrada diferente da quantidade, coloca peça no estoque que não existe.' })
    for (const op of dados.ordensProducao ?? []) {
      const id = op.identificacao ?? {}, outras = op.outrasInf ?? {}
      if (!sn(outras.cConcluida)) continue
      const data = isoDe(outras.dConclusao) ?? isoDe(op.infAdicionais?.dDtConclusao)
      if (!dentro(data)) continue
      const numero = txt(id.cNumOP)
      const movs = porNumero.get(numero.match(/(\d{4}\/\d+)/)?.[1] ?? numero) ?? []
      const prod = Number(id.nCodProduto)
      const entrou = movs.filter((m) => m.dir === 'E' && m.prod === prod).reduce((s, m) => s + m.qtde, 0)
      const consumiu = movs.filter((m) => m.dir === 'S').length
      const componentes = (op.itensDetalhes ?? op.itens ?? []).length
      const situacao = entrou === 0 ? 'sem_entrada' : !igual(entrou, num(id.nQtde)) ? 'quantidade' : componentes > 0 && consumiu === 0 ? 'sem_consumo' : 'ok'
      conta({ prod, doc: `OP ${numero}`, data, qtdDoc: num(id.nQtde), qtdMov: entrou, situacao, componentes, consumidos: consumiu })
    }
  }

  /* -------------------------------------------- uso dos ajustes */
  const usos = {}
  const usoPorProduto = new Map()
  for (const m of movimentos) {
    const a = m.idAjuste ? ajustesPorId.get(m.idAjuste) : null
    if (!a || a.tipo === 'TRF' || !m.dir) continue
    const uso = usoDoAjuste({ ...a, qtdeMov: m.dir === 'E' ? m.qtde : -m.qtde })
    const sinal = m.dir === 'E' ? 1 : -1
    const u = usos[uso] ?? { uso, titulo: USOS_AJUSTE[uso][0], explica: USOS_AJUSTE[uso][1], n: 0, entrouUn: 0, saiuUn: 0, entrouRs: 0, saiuRs: 0, exemplos: [] }
    u.n++
    if (sinal > 0) { u.entrouUn += m.qtde; u.entrouRs += m.qtde * m.cmc } else { u.saiuUn += m.qtde; u.saiuRs += m.qtde * m.cmc }
    if (u.exemplos.length < 60) u.exemplos.push({ data: m.data, prod: m.prod, produto: rotulo(m.prod), qtde: sinal * m.qtde, obs: consertarTexto(a.obs), tipo: `${a.tipo}/${a.motivo}` })
    usos[uso] = u
    const pu = usoPorProduto.get(m.prod) ?? {}
    pu[uso] = (pu[uso] ?? 0) + sinal * m.qtde
    usoPorProduto.set(m.prod, pu)
  }

  return {
    tipos,
    divergencias: divergencias.sort((a, b) => (a.data ?? '').localeCompare(b.data ?? '')),
    usos: Object.values(usos).sort((a, b) => (b.saiuRs + b.entrouRs) - (a.saiuRs + a.entrouRs)),
    usoPorProduto,
  }
}

export const SITUACOES = {
  ok: 'Bate',
  sem_movimento: 'Recebida sem entrada no estoque',
  nao_movimenta: 'Marcada para não movimentar estoque',
  quantidade: 'Quantidade diferente',
  divergente: 'Divergente',
  sem_baixa: 'Sem baixa no estoque',
  via_os: 'NF de OS sem baixa da peça',
  sem_estorno: 'Cancelada sem estorno',
  cancelada_com_baixa: 'OS cancelada com peça baixada',
  remessa: 'Peça enviada como remessa',
  aberta: 'OS ainda aberta',
  sem_pedido: 'OS faturada sem pedido de venda achado',
  consumo: 'Material de consumo (não é estoque)',
  sem_entrada: 'OP concluída sem entrada da peça',
  sem_consumo: 'OP concluída sem consumir componentes',
}

/* ------------------------------------------------- ponte do estoque */

/**
 * Do valor do estoque no início ao valor no fim, em R$ a custo: cada entrada
 * e cada saída do período, separando o que tem documento (compra, venda, OS,
 * ordem de produção) do que saiu ou entrou só por ajuste. Transferência
 * entre locais não muda o total e fica fora. A sobra que fecha a conta é o
 * efeito do custo médio mudar ao longo do ano.
 */
const PONTE = {
  compra: ['Compras (NF de fornecedor)', 'E', true],
  frete: ['Frete e custos de compra (CT-e)', 'E', true],
  producao: ['Produção (ordem de produção)', 'E', true],
  devolucao_cliente: ['Devolução de cliente', 'E', true],
  cancelamento: ['Venda/OS cancelada (volta ao estoque)', 'E', true],
  retorno_remessa: ['Retorno de remessa', 'E', true],
  aj_compra: ['Compra lançada como ajuste', 'E', false],
  aj_producao_ent: ['Produção fora da OP (ajuste)', 'E', false],
  aj_novo_cadastro: ['Saldo inicial de cadastro novo', 'E', false],
  aj_sobra: ['Inventário: sobrou', 'E', false],
  outras_entradas: ['Outras entradas', 'E', false],
  venda: ['Vendas (NF / pedido)', 'S', true],
  os: ['Ordens de serviço', 'S', true],
  consumo_producao: ['Consumo na produção (OP)', 'S', true],
  remessa: ['Remessa', 'S', true],
  devolucao_fornecedor: ['Devolução ao fornecedor', 'S', true],
  aj_garantia: ['Garantia (sem documento)', 'S', false],
  aj_uso_interno: ['Uso interno (sem documento)', 'S', false],
  aj_baixa_os: ['Peça de OS baixada por ajuste', 'S', false],
  aj_venda: ['Venda baixada por ajuste', 'S', false],
  aj_producao_sai: ['Consumo de produção fora da OP (ajuste)', 'S', false],
  aj_falta: ['Inventário: faltou', 'S', false],
  aj_erro: ['Erro / acerto de lançamento', 'S', false],
  outras_saidas: ['Outras saídas', 'S', false],
}

export function ponte(movimentos, ajustesPorId) {
  const soma = new Map()
  const add = (chave, rs, un) => {
    const r = soma.get(chave) ?? { chave, titulo: PONTE[chave][0], lado: PONTE[chave][1], documentado: PONTE[chave][2], rs: 0, un: 0, n: 0 }
    r.rs += rs; r.un += un; r.n++
    soma.set(chave, r)
  }
  for (const m of movimentos) {
    if (!m.dir) continue
    const a = m.idAjuste ? ajustesPorId.get(m.idAjuste) : null
    if (a?.tipo === 'TRF') continue
    const e = m.dir === 'E'
    const custo = m.valor
    if (a) {
      if (a.motivo === 'CMC') continue // só reavalia: entra no efeito do custo médio
      const uso = usoDoAjuste({ ...a, qtdeMov: e ? m.qtde : -m.qtde })
      const chave = e
        ? ({ compra: 'aj_compra', producao: 'aj_producao_ent', novo_cadastro: 'aj_novo_cadastro' }[uso] ?? 'aj_sobra')
        : ({ garantia: 'aj_garantia', uso_interno: 'aj_uso_interno', baixa_os: 'aj_baixa_os', venda: 'aj_venda', producao: 'aj_producao_sai', erro: 'aj_erro' }[uso] ?? 'aj_falta')
      add(chave, custo, m.qtde)
      continue
    }
    const op = m.operacao
    let chave
    if (op === '21' || op === '22') chave = e ? 'compra' : 'devolucao_fornecedor'
    else if (op === '15') chave = 'frete'
    else if (op === '23') chave = e ? 'outras_entradas' : 'devolucao_fornecedor'
    else if (op === '28') chave = e ? 'producao' : 'consumo_producao'
    else if (op === '11' || op === '12') chave = e ? 'cancelamento' : 'venda'
    else if (op === '01') chave = e ? 'cancelamento' : 'os'
    else if (op === '13') chave = e ? 'devolucao_cliente' : 'outras_saidas'
    else if (op === '14') chave = e ? 'retorno_remessa' : 'remessa'
    else if (op === '24') chave = e ? 'retorno_remessa' : 'outras_saidas'
    else chave = e ? 'outras_entradas' : 'outras_saidas'
    // m.valor já é o total a custo (quantidade × valor unitário da Omie).
    add(chave, m.valor, m.qtde)
  }
  return Object.keys(PONTE).filter((k) => soma.has(k)).map((k) => soma.get(k))
}
