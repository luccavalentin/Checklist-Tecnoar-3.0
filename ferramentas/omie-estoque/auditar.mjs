import { isoDeOmie } from './omie.mjs'
import { conciliar, consertarTexto, ponte, SITUACOES } from './conciliar.mjs'

/**
 * Auditoria do estoque a partir dos dados crus da Omie.
 *
 * Cada regra abaixo diz o que verifica e por que, citando a documentação da
 * API Omie que define o comportamento esperado. O painel mostra este mesmo
 * texto: quem lê um alerta precisa saber de onde ele veio.
 *
 * Regras que cruzam documento com movimento (ex.: "recebimento concluído
 * gerou entrada?") dependem de a Omie preencher os ids de ligação
 * (idRecebimento, idDoc, idPedido). Se quase nada casar, o problema é a
 * ligação, não 300 notas erradas — a regra vira um único aviso.
 */

export const REGRAS = {
  conciliacao: {
    titulo: 'Saldo não fecha com as movimentações',
    severidade: 'critico',
    porque: 'Estoque físico da véspera + entradas − saídas do período deveria ser igual ao físico final (ListarPosEstoque × ListarMovimentoEstoque). Na Tecnoar a causa mais comum é ajuste de inventário (SLD) seguido de documento lançado com data anterior a ele: o ajuste grava a diferença do dia em que foi feito, e o documento retroativo muda a conta por baixo.',
  },
  operacao_sentido: {
    titulo: 'Sentido do movimento incoerente com a operação',
    severidade: 'critico',
    porque: 'A documentação define "operacao": 11 Venda, 12 Venda PDV, 14 Remessa, 16 Complementar de saída e 23 Devolução ao fornecedor são SAÍDAS; 13 Devolução de venda, 21/22 Compra, 24 Retorno de remessa e 26 Complementar de entrada são ENTRADAS. No cancelamento o sentido se inverte.',
  },
  movimento_futuro: {
    titulo: 'Movimento com data futura',
    severidade: 'critico',
    porque: 'dtMov posterior à data da coleta: o saldo de hoje não reflete o físico.',
  },
  movimento_retroativo: {
    titulo: 'Movimento lançado longe da emissão',
    severidade: 'info',
    porque: 'dtMov e dtEmissao separados por mais de 30 dias: lançamento retroativo altera saldos e CMC de períodos já fechados.',
  },
  movimento_duplicado: {
    titulo: 'Possível movimento em duplicidade',
    severidade: 'atencao',
    porque: 'Mesmo documento, mesmo produto, mesmo sentido e mesma quantidade mais de uma vez. Pode ser legítimo (item repetido na nota), mas é o padrão clássico de nota importada duas vezes.',
  },
  servico_como_produto: {
    titulo: 'Serviço cadastrado como produto',
    severidade: 'atencao',
    porque: 'Mão de obra, deslocamento ou "peças" genéricas cadastradas como produto de estoque: a OS baixa o item a cada uso e nada nunca entra, então o saldo afunda sem custo e polui o estoque.',
  },
  negativo_local_errado: {
    titulo: 'Negativo num local, com saldo em outro',
    severidade: 'atencao',
    porque: 'A peça saiu de um local de estoque (ex.: Montagem, Faturamento mensal) mas estava em outro: faltou a transferência antes da saída.',
  },
  gap_inventario: {
    titulo: 'Inventário corrigindo o estoque',
    severidade: 'atencao',
    porque: 'O que entrou e saiu por documento não explica o que estava na prateleira, e o inventário (SLD/INV) teve de corrigir. Falta = o sistema tinha peça que não existia (saída sem documento, ou produção/compra lançada sem a peça existir). Sobra = entrou peça sem documento.',
  },
  saldo_negativo: {
    titulo: 'Saldo negativo',
    severidade: 'critico',
    porque: 'Saída maior que o estoque existente. A Omie aceita se a empresa permitir, mas indica entrada não lançada (compra sem recebimento) ou saída em duplicidade, e distorce o CMC.',
  },
  sem_custo: {
    titulo: 'Produto com saldo e sem custo (CMC zero)',
    severidade: 'critico',
    porque: 'nCMC é o custo médio contábil. Saldo positivo com CMC zero subavalia o estoque e o custo da venda — normalmente entrada por ajuste sem "valor".',
  },
  reservado_maior: {
    titulo: 'Reservado maior que o físico',
    severidade: 'atencao',
    porque: 'ListarPosEstoque: "reservado" acima de "fisico" significa pedidos prometendo peça que não existe.',
  },
  abaixo_minimo: {
    titulo: 'Abaixo do estoque mínimo',
    severidade: 'info',
    porque: 'nSaldo menor que estoque_minimo cadastrado na Omie: candidato a reposição.',
  },
  inativo_com_saldo: {
    titulo: 'Produto inativo com saldo',
    severidade: 'atencao',
    porque: 'Cadastro com inativo = "S" ainda carrega estoque: some das telas de venda, mas continua valendo no balanço.',
  },
  servico_com_saldo: {
    titulo: 'Item do tipo Serviço com saldo',
    severidade: 'atencao',
    porque: 'tipoItem 09 (Serviços) não deveria controlar estoque.',
  },
  parado: {
    titulo: 'Estoque parado',
    severidade: 'info',
    porque: 'Saldo positivo sem nenhuma saída no período coletado: capital parado.',
  },
  ajuste_sem_valor: {
    titulo: 'Entrada por ajuste sem valor',
    severidade: 'atencao',
    porque: 'IncluirAjusteEstoque: o campo "valor" compõe o CMC. Entrada (ENT) com valor zero derruba o custo médio do produto.',
  },
  ajuste_sem_obs: {
    titulo: 'Ajustes sem observação',
    severidade: 'info',
    porque: 'Ajuste manual (origem AJU) sem "obs" não deixa rastro de quem/por quê.',
  },
  recebimento_sem_entrada: {
    titulo: 'Recebimento concluído sem entrada no estoque',
    severidade: 'critico',
    porque: 'Recebimento com cRecebido = "S" e item sem cNaoGerarMovEstoque deveria gerar movimento com o mesmo idRecebimento.',
  },
  recebimento_nao_movimenta: {
    titulo: 'Item de compra marcado para não movimentar estoque',
    severidade: 'atencao',
    porque: 'cNaoGerarMovEstoque = "S" em produto de revenda/matéria-prima: a mercadoria entrou fisicamente e não no sistema.',
  },
  recebimento_parado: {
    titulo: 'NF de compra sem recebimento concluído',
    severidade: 'atencao',
    porque: 'NF-e de fornecedor emitida há mais de 7 dias e ainda não concluída (cRecebido = "N"): a peça está na prateleira e não no saldo.',
  },
  recebimento_duplicado: {
    titulo: 'Mesma NF-e recebida mais de uma vez',
    severidade: 'critico',
    porque: 'Dois recebimentos ativos com a mesma chave de acesso (cChaveNfe) dobram a entrada.',
  },
  recebimento_qtde: {
    titulo: 'Quantidade recebida diferente da NF',
    severidade: 'info',
    porque: 'nQtdeRecebida diferente de nQtdeNFe: conversão de unidade ou recebimento parcial — conferir.',
  },
  nf_sem_saida: {
    titulo: 'NF-e de saída sem baixa no estoque',
    severidade: 'critico',
    porque: 'NF-e emitida (tpNF = 1) não cancelada deveria gerar saída com o idDoc da nota, salvo item com nao_movimentar_estoque = "S" no pedido.',
  },
  nf_cancelada_sem_estorno: {
    titulo: 'NF-e cancelada sem estorno do estoque',
    severidade: 'critico',
    porque: 'Ao cancelar a nota a Omie gera o movimento inverso (cancelamento = "S"). Se a soma dos movimentos da nota não zera, a peça continua baixada.',
  },
  pedido_nao_movimenta: {
    titulo: 'Venda faturada com item que não baixa estoque',
    severidade: 'atencao',
    porque: 'inf_adic.nao_movimentar_estoque = "S" ("Não gerar a saída de estoque deste item ao emitir NF-e"): a peça saiu e o saldo não.',
  },
  pedido_parado_faturar: {
    titulo: 'Pedido de venda parado na etapa Faturar',
    severidade: 'info',
    porque: 'Etapa 50 há mais de 15 dias sem faturamento: o item fica reservado e some do disponível.',
  },
  compra_recebido_maior: {
    titulo: 'Recebido mais que o pedido de compra',
    severidade: 'atencao',
    porque: 'nQtdeRec maior que nQtde no pedido de compra.',
  },
  compra_atrasada: {
    titulo: 'Pedido de compra atrasado',
    severidade: 'info',
    porque: 'Data de previsão vencida com quantidade ainda a receber.',
  },
  ligacao_documentos: {
    titulo: 'Não foi possível ligar documentos a movimentos',
    severidade: 'info',
    porque: 'Os ids de ligação da Omie (idRecebimento/idDoc/idPedido) não casaram com os documentos em quantidade suficiente para a regra ser confiável. A regra foi suspensa em vez de gerar alarmes falsos.',
  },
  fonte_falhou: {
    titulo: 'Fonte de dados não coletada',
    severidade: 'atencao',
    porque: 'A consulta à Omie falhou; as regras que dependem dela não rodaram.',
  },
  uso_por_ajuste: {
    titulo: 'Estoque mantido na mão (por ajuste)',
    severidade: 'atencao',
    porque: 'Pelo menos 30% das movimentações do produto são ajustes manuais (operação 00). O caminho certo é compra entrar por recebimento de NF-e e venda/OS sair por NF ou pedido.',
  },
  cad_sem_ncm: {
    titulo: 'Cadastro sem NCM',
    severidade: 'atencao',
    porque: 'NCM é obrigatório para emitir NF-e do produto (cadastro geral/produtos, campo "ncm").',
  },
  cad_sem_tipo: {
    titulo: 'Cadastro sem tipo do item',
    severidade: 'atencao',
    porque: '"tipoItem" (00 Revenda, 01 Matéria-prima, 07 Uso e consumo…) define se o item controla estoque e como entra no SPED.',
  },
  cad_sem_preco: {
    titulo: 'Cadastro sem preço de venda',
    severidade: 'atencao',
    porque: '"valor_unitario" zerado: o pedido de venda sai sem preço sugerido.',
  },
  cad_sem_minimo: {
    titulo: 'Sem estoque mínimo definido',
    severidade: 'info',
    porque: 'Produto com saída no período e sem estoque mínimo: a Omie não consegue sugerir reposição.',
  },
  cad_sem_ean: {
    titulo: 'Cadastro sem código de barras (EAN)',
    severidade: 'info',
    porque: 'Sem EAN não dá para conferir a mercadoria pelo leitor no recebimento.',
  },
  cad_sem_imagem: {
    titulo: 'Cadastro sem foto',
    severidade: 'info',
    porque: 'Sem imagem o mecânico e o balcão dependem só da descrição para achar a peça.',
  },
  cad_tipo_outras: {
    titulo: 'Tipo do item "99 – Outras" em peça de estoque',
    severidade: 'atencao',
    porque: 'Produto que é comprado e vendido deveria ser "00 – Mercadoria para revenda" (ou 04 – Produto acabado, se montado). "99 – Outras" vai assim para o SPED e esconde o item dos relatórios de revenda.',
  },
  cad_sem_familia: {
    titulo: 'Cadastro sem família',
    severidade: 'info',
    porque: 'Sem família o produto não entra nos relatórios agrupados da Omie.',
  },
}

/** O que fazer na Omie para resolver cada alerta — em linguagem de balcão. */
export const RESOLVER = {
  conciliacao: 'Abra o produto na Omie > Estoque > Movimentação e procure lançamentos com data retroativa ou excluídos. Depois faça um inventário (ajuste SLD/INV) com o saldo contado.',
  operacao_sentido: 'Abra o documento indicado e confira se a operação escolhida é a correta (ex.: devolução lançada como venda).',
  movimento_futuro: 'Corrija a data do documento na Omie.',
  movimento_retroativo: 'Evite lançar documentos com data antiga: muda o saldo e o custo de meses já fechados.',
  movimento_duplicado: 'Confira se o documento foi importado duas vezes e exclua a duplicata.',
  servico_como_produto: 'Cadastre como serviço (Omie > Serviços) e lance na OS como serviço. Depois zere o saldo deste produto e inative-o.',
  negativo_local_errado: 'Transfira entre locais antes de vender/consumir. Para acertar agora, transfira do local que tem saldo.',
  gap_inventario: 'Compare as datas dos ajustes com as OS, ordens de produção e garantias da época: a peça que faltou saiu sem documento ou a produção foi encerrada sem a peça existir. Exija observação em todo ajuste.',
  saldo_negativo: 'Procure a compra que não foi recebida na Omie (Compras > Recebimento de NF-e) ou a venda lançada duas vezes. Não corrija só com ajuste.',
  sem_custo: 'Lance a entrada com valor (recebimento da NF de compra) ou um ajuste de CMC (tipo SLD, motivo CMC).',
  reservado_maior: 'Revise os pedidos de venda abertos que reservam este item e cancele os que não vão sair.',
  abaixo_minimo: 'Comprar ou revisar o mínimo cadastrado.',
  inativo_com_saldo: 'Ou reative o produto, ou zere o saldo com ajuste justificado (perda/baixa).',
  servico_com_saldo: 'Mude o tipo do item ou zere o saldo: serviço não tem estoque.',
  parado: 'Avalie devolver ao fornecedor, promover ou baixar como perda.',
  ajuste_sem_valor: 'Refaça o ajuste de entrada informando o valor unitário, ou faça ajuste de CMC.',
  ajuste_sem_obs: 'Exija observação (quem e por quê) em todo ajuste manual.',
  recebimento_sem_entrada: 'Abra o recebimento na Omie e confira se o item foi marcado para não movimentar estoque; reverta e conclua de novo.',
  recebimento_nao_movimenta: 'Reverta o recebimento, desmarque "Não gerar movimento de estoque" no item e conclua de novo.',
  recebimento_parado: 'Conclua o recebimento da NF na Omie (Compras > Recebimento de NF-e).',
  recebimento_duplicado: 'Cancele/exclua o recebimento repetido.',
  recebimento_qtde: 'Confira a conversão de unidade do item no recebimento.',
  nf_sem_saida: 'Confira no pedido se o item estava marcado para não movimentar estoque.',
  nf_cancelada_sem_estorno: 'Abra a movimentação do produto e confira o estorno do cancelamento; se não houve, faça ajuste de entrada referenciando a nota.',
  pedido_nao_movimenta: 'No pedido, aba Informações adicionais do item, desmarque "Não movimentar estoque" nos próximos.',
  pedido_parado_faturar: 'Fature ou cancele o pedido: ele segura a peça como reservada.',
  compra_recebido_maior: 'Confira o pedido de compra e o recebimento vinculado.',
  compra_atrasada: 'Cobre o fornecedor ou encerre o pedido.',
  uso_por_ajuste: 'Treinar o uso: compra entra pelo recebimento da NF; peça usada em OS/venda sai pelo pedido/NF.',
  cad_sem_ncm: 'Preencha o NCM no cadastro do produto (aba Recomendações fiscais).',
  cad_sem_tipo: 'Preencha o Tipo do item no cadastro do produto.',
  cad_sem_preco: 'Preencha o valor unitário de venda no cadastro.',
  cad_sem_minimo: 'Defina o estoque mínimo no produto (aba Estoque).',
  cad_sem_ean: 'Cadastre o código de barras da embalagem.',
  cad_sem_imagem: 'Anexe uma foto da peça no cadastro do produto.',
  cad_tipo_outras: 'No cadastro do produto, aba Recomendações fiscais, troque o Tipo do item para 00 – Mercadoria para revenda.',
  cad_sem_familia: 'Classifique o produto em uma família.',
}

const CAUSA_NEGATIVO = {
  servico: 'serviço cadastrado como produto',
  local_errado: 'tem saldo em outro local',
  herdado: 'já estava negativo antes do período',
  sem_entrada: 'saiu sem nenhuma compra ou produção registrada',
  saiu_mais: 'saiu mais do que entrou por compra/produção',
}

const REGRAS_CADASTRO = new Set(['servico_como_produto', 'cad_tipo_outras', 'cad_sem_ncm', 'cad_sem_tipo', 'cad_sem_preco', 'cad_sem_minimo', 'cad_sem_ean', 'cad_sem_imagem', 'cad_sem_familia'])

/* ---------------------------------------------------------- utilidades */

const num = (v) => {
  if (typeof v === 'number' && isFinite(v)) return v
  if (typeof v === 'string' && v.trim()) {
    const direto = Number(v)
    if (isFinite(direto)) return direto
    const br = Number(v.replace(/\./g, '').replace(',', '.')) // "1.234,5"
    return isFinite(br) ? br : 0
  }
  return 0
}
const txt = (v) => (v == null ? '' : consertarTexto(String(v)))
const sn = (v) => txt(v).toUpperCase() === 'S'
const semAcento = (s) => txt(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const igual = (a, b) => Math.abs(a - b) < 0.0005
const diasEntre = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000)
const chave = (local, prod) => `${local}|${prod}`

const OP_SAIDA = new Set(['01', '11', '12', '14', '16', '23'])
const OP_ENTRADA = new Set(['13', '21', '22', '24', '26'])
export const OPERACOES = {
  '00': 'Ajuste no estoque', '01': 'Ordem de serviço', '15': 'Frete (CT-e)', '11': 'Venda de produto', '12': 'Venda pelo PDV', '13': 'Devolução de venda',
  '14': 'Remessa de produto', '16': 'NF complementar de saída', '21': 'Compra de produto',
  '22': 'Compra (importação)', '23': 'Devolução ao fornecedor', '24': 'Retorno de remessa',
  '26': 'NF complementar de entrada', '28': 'Ordem de produção',
}
// Uso e consumo, ativo imobilizado e serviço não são estoque. "99 Outras" é
// estoque sim: na Tecnoar é o tipo da maioria das peças vendidas.
const TIPOS_SEM_ESTOQUE = new Set(['07', '08', '09'])
const controlaEstoque = (p) => !p || !TIPOS_SEM_ESTOQUE.has(p.tipoItem)
// CFOPs de entrada que legitimamente não entram no estoque de revenda:
// uso e consumo (1.556/1.407), ativo (1.551/1.406), conserto/demonstração (1.915/1.912).
const CFOP_SEM_ESTOQUE = /.(55[1-7]|40[67]|91[2-6])$/
// Ajuste "na mão": inventário, perda, saldo inicial. Transferência entre
// locais (TRF/TPQ) e produção (OPE/OPS) são processo normal.
const MOTIVOS_MANUAIS = new Set(['INV', 'PER', 'INI'])
const ajusteManual = (a) => a.tipo !== 'TRF' && MOTIVOS_MANUAIS.has(a.motivo)

/* ------------------------------------------------------------ auditoria */

export function auditar(dados) {
  const hoje = new Date().toISOString().slice(0, 10)
  const de = isoDeOmie(dados.meta.de)
  const ate = isoDeOmie(dados.meta.ate)
  const diasPeriodo = diasEntre(de, ate) + 1
  const achados = []
  const falhou = new Set((dados.meta.erros ?? []).map((e) => e.fonte.split(' (')[0].split(' em ')[0]))
  const fonteOk = (prefixo) => ![...falhou].some((f) => f.startsWith(prefixo))

  const achar = (regra, extra) => achados.push({ regra, severidade: REGRAS[regra].severidade, ...extra })

  for (const e of dados.meta.erros ?? []) achar('fonte_falhou', { detalhe: `${e.fonte}: ${e.erro}` })

  /* ---------------------------------------------------- cadastros */
  const locais = new Map((dados.locais ?? []).map((l) => [Number(l.codigo_local_estoque), {
    id: Number(l.codigo_local_estoque), codigo: txt(l.codigo), nome: txt(l.descricao) || txt(l.codigo),
    padrao: sn(l.padrao), inativo: sn(l.inativo), tipo: txt(l.tipo),
  }]))
  const nomeLocal = (id) => locais.get(Number(id))?.nome ?? (Number(id) ? `Local ${id}` : 'Padrão')

  const produtos = new Map()
  for (const p of dados.produtos ?? []) {
    produtos.set(Number(p.codigo_produto), {
      id: Number(p.codigo_produto), codigo: txt(p.codigo), descricao: txt(p.descricao), unidade: txt(p.unidade),
      tipoItem: txt(p.tipoItem), inativo: sn(p.inativo), bloqueado: sn(p.bloqueado),
      familia: txt(p.descricao_familia ?? p.nome_familia), marca: txt(p.marca), preco: num(p.valor_unitario),
      ncm: txt(p.ncm), ean: txt(p.ean), raw: p,
    })
  }
  const garantirProduto = (id, codigo, descricao) => {
    id = Number(id)
    if (!produtos.has(id)) produtos.set(id, { id, codigo: txt(codigo), descricao: txt(descricao), unidade: '', tipoItem: '', inativo: false, bloqueado: false, familia: '', marca: '', preco: 0, foraDoCadastro: true })
    const p = produtos.get(id)
    if (!p.codigo && codigo) p.codigo = txt(codigo)
    if (!p.descricao && descricao) p.descricao = txt(descricao)
    return p
  }
  const rotulo = (id) => {
    const p = produtos.get(Number(id))
    return p ? `${p.codigo || id} · ${p.descricao}` : `Produto ${id}`
  }

  /* ---------------------------------------------------- posições */
  const lerPosicao = (lista) => {
    const m = new Map()
    for (const i of lista ?? []) {
      garantirProduto(i.nCodProd, i.cCodigo, i.cDescricao)
      m.set(chave(Number(i.codigo_local_estoque), Number(i.nCodProd)), {
        // Na Omie nSaldo = físico − reservado (conferido em todos os itens da
        // Tecnoar). O kardex movimenta o físico, então é ele que vale aqui.
        saldo: num(i.fisico ?? i.nSaldo), disponivel: num(i.nSaldo), fisico: num(i.fisico), reservado: num(i.reservado), pendente: num(i.nPendente),
        cmc: num(i.nCMC), minimo: num(i.estoque_minimo), preco: num(i.nPrecoUnitario),
      })
    }
    return m
  }
  const posIni = lerPosicao(dados.posicaoInicial)
  const posFim = lerPosicao(dados.posicaoFinal)

  /* ---------------------------------------------------- movimentos */
  const movimentos = (dados.movimentos ?? []).map((m) => {
    const tipo = semAcento(m.tipo)
    const dir = tipo.startsWith('e') ? 'E' : tipo.startsWith('s') ? 'S' : null
    const qtde = Math.abs(num(m.qtde))
    const cmc = num(m.cmc)
    // Na Omie "valor" é UNITÁRIO: custo de entrada (compra, produção) ou o
    // custo médio na saída. Frete (CT-e) entra com quantidade zero e valor cheio.
    const valorDoc = Math.abs(num(m.valor))
    garantirProduto(m.idProd, '', m.descricao)
    return {
      id: Number(m.idMov), item: Number(m.idItem ?? 0), data: isoDeOmie(m.dtMov), emissao: isoDeOmie(m.dtEmissao),
      local: Number(m.codigo_local_estoque ?? 0), prod: Number(m.idProd), dir, qtde, cmc,
      valor: qtde > 0 ? qtde * (valorDoc || cmc) : valorDoc, saldo: m.saldo == null ? null : num(m.saldo),
      operacao: txt(m.operacao).padStart(2, '0'), origem: txt(m.desOrigem), codOrigem: txt(m.codOrigem),
      numDoc: txt(m.numDoc), numPedido: txt(m.numPedido),
      idDoc: Number(m.idDoc ?? 0), idPedido: Number(m.idPedido ?? 0), idRecebimento: Number(m.idRecebimento ?? 0),
      idAjuste: Number(m.idAjuste ?? 0), cancelamento: sn(m.cancelamento), devolucao: sn(m.devolucao),
    }
  }).sort((a, b) => (a.data ?? '').localeCompare(b.data ?? '') || a.id - b.id || a.item - b.item)

  const movOk = fonteOk('Movimentações')
  const porChave = new Map()
  for (const m of movimentos) {
    const k = chave(m.local, m.prod)
    if (!porChave.has(k)) porChave.set(k, [])
    porChave.get(k).push(m)

    if (m.data && m.data > hoje) achar('movimento_futuro', { prod: m.prod, local: m.local, mov: m.id, detalhe: `${rotulo(m.prod)} — ${m.data}, ${m.dir === 'E' ? 'entrada' : 'saída'} de ${m.qtde} (${m.origem || OPERACOES[m.operacao] || ''} ${m.numDoc})` })
    if (m.data && m.emissao && Math.abs(diasEntre(m.emissao, m.data)) > 30) {
      achar('movimento_retroativo', { prod: m.prod, local: m.local, mov: m.id, detalhe: `${rotulo(m.prod)} — emissão ${m.emissao}, movimento ${m.data} (${m.origem} ${m.numDoc})` })
    }

    const base = OP_SAIDA.has(m.operacao) ? 'S' : OP_ENTRADA.has(m.operacao) ? 'E' : null
    if (base && m.dir) {
      const esperado = m.cancelamento ? (base === 'S' ? 'E' : 'S') : base
      if (m.dir !== esperado) {
        achar('operacao_sentido', { prod: m.prod, local: m.local, mov: m.id, detalhe: `${rotulo(m.prod)} — operação ${m.operacao} (${OPERACOES[m.operacao]}) registrada como ${m.dir === 'E' ? 'ENTRADA' : 'SAÍDA'}${m.cancelamento ? ' (cancelamento)' : ''}, doc ${m.numDoc || m.idDoc} em ${m.data}` })
      }
    }
  }

  // Duplicidade: mesmo documento + produto + sentido + quantidade, MAIS vezes
  // do que a NF tem linhas iguais (produto repetido em duas linhas é normal).
  // Frete (CT-e) entra com quantidade zero e não conta.
  const linhasNaNota = new Map()
  for (const n of dados.notas ?? []) {
    for (const d of n.det ?? []) {
      const k = `${n.compl?.nIdNF}|${d.nfProdInt?.nCodProd}|${Math.abs(num(d.prod?.qCom))}`
      linhasNaNota.set(k, (linhasNaNota.get(k) ?? 0) + 1)
    }
  }
  const vistos = new Map()
  for (const m of movimentos) {
    const doc = m.idDoc || m.idRecebimento || m.idPedido
    if (!doc || m.cancelamento || m.qtde === 0) continue
    const k = [m.operacao, doc, m.prod, m.local, m.dir, m.qtde].join('|')
    vistos.set(k, (vistos.get(k) ?? 0) + 1)
    const permitido = Math.max(1, linhasNaNota.get(`${m.idDoc}|${m.prod}|${m.qtde}`) ?? 0)
    if (vistos.get(k) === permitido + 1) achar('movimento_duplicado', { prod: m.prod, local: m.local, mov: m.id, detalhe: `${rotulo(m.prod)} — ${m.origem || OPERACOES[m.operacao]} ${m.numDoc || doc}: ${m.dir === 'E' ? 'entrada' : 'saída'} de ${m.qtde} lançada ${vistos.get(k)}× (a nota tem ${permitido} linha(s))` })
  }

  /* ----------------------------------------------------- conciliação */
  const chaves = new Set([...posIni.keys(), ...posFim.keys(), ...porChave.keys()])
  const linhas = []
  const posicaoOk = fonteOk('Posição de estoque')
  for (const k of chaves) {
    const [local, prod] = k.split('|').map(Number)
    const ini = posIni.get(k)
    const fim = posFim.get(k)
    const movs = porChave.get(k) ?? []
    let ent = 0, sai = 0, valEnt = 0, valSai = 0, ultimo = null, ultimaSaida = null
    for (const m of movs) {
      if (m.dir === 'E') { ent += m.qtde; valEnt += m.valor }
      if (m.dir === 'S') { sai += m.qtde; valSai += m.valor; ultimaSaida = m.data }
      ultimo = m.data
    }
    const saldoIni = ini?.saldo ?? 0
    const saldoFim = fim?.saldo ?? 0
    const diferenca = saldoIni + ent - sai - saldoFim
    const cmc = fim?.cmc || ini?.cmc || 0
    const linha = {
      local, prod, saldoIni, ent, sai, saldoFim, diferenca, cmc,
      valor: Math.max(saldoFim, 0) * cmc, valEnt, valSai, movimentos: movs.length, ultimo, ultimaSaida,
      fisico: fim?.fisico ?? 0, reservado: fim?.reservado ?? 0, pendente: fim?.pendente ?? 0, minimo: fim?.minimo ?? 0,
      preco: fim?.preco ?? 0,
      cobertura: sai > 0 ? Math.round(saldoFim / (sai / diasPeriodo)) : null,
    }
    linhas.push(linha)

    if (movOk && posicaoOk && !igual(diferenca, 0)) {
      achar('conciliacao', { prod, local, detalhe: `${rotulo(prod)} (${nomeLocal(local)}): ${fmt(saldoIni)} + ${fmt(ent)} − ${fmt(sai)} = ${fmt(saldoIni + ent - sai)}, mas a Omie mostra ${fmt(saldoFim)} (diferença ${fmt(-diferenca)})` })
    }
    if (!fim) continue
    const p = produtos.get(prod)
    if (fim.saldo > 0 && fim.cmc <= 0) achar('sem_custo', { prod, local, detalhe: `${rotulo(prod)} (${nomeLocal(local)}): ${fmt(fim.saldo)} un sem custo médio` })
    if (fim.reservado > 0 && fim.reservado > Math.max(fim.fisico, 0)) achar('reservado_maior', { prod, local, detalhe: `${rotulo(prod)}: reservado ${fmt(fim.reservado)}, físico ${fmt(fim.fisico)}` })
    if (fim.minimo > 0 && fim.saldo < fim.minimo) achar('abaixo_minimo', { prod, local, detalhe: `${rotulo(prod)}: saldo ${fmt(fim.saldo)}, mínimo ${fmt(fim.minimo)}` })
    if (p?.inativo && fim.saldo !== 0) achar('inativo_com_saldo', { prod, local, detalhe: `${rotulo(prod)}: saldo ${fmt(fim.saldo)} (R$ ${fmt(linha.valor)})` })
    if (p?.tipoItem === '09' && fim.saldo !== 0) achar('servico_com_saldo', { prod, local, detalhe: `${rotulo(prod)}: saldo ${fmt(fim.saldo)}` })
    if (movOk && diasPeriodo >= 90 && fim.saldo > 0 && sai === 0) achar('parado', { prod, local, valor: linha.valor, detalhe: `${rotulo(prod)}: ${fmt(fim.saldo)} un, R$ ${fmt(linha.valor)} sem saída em ${diasPeriodo} dias` })
  }

  /* --------------------------------------------------------- ajustes */
  const ajustes = (dados.ajustes ?? []).map((a) => ({
    id: Number(a.id_ajuste), data: isoDeOmie(a.data), local: Number(a.codigo_local_estoque ?? 0), prod: Number(a.id_prod),
    tipo: txt(a.tipo).toUpperCase(), motivo: txt(a.motivo).toUpperCase(), origem: txt(a.origem).toUpperCase(),
    qtde: num(a.quantidade ?? a.quan), valor: num(a.valor), obs: txt(a.obs),
  }))
  const ajustesPorProduto = new Map()
  const ajustesPorId = new Map(ajustes.map((a) => [a.id, a]))
  let semObs = 0, manuais = 0
  for (const a of ajustes) {
    garantirProduto(a.prod)
    if (a.tipo === 'ENT' && a.valor <= 0) achar('ajuste_sem_valor', { prod: a.prod, local: a.local, detalhe: `${rotulo(a.prod)} — ${a.data}: entrada de ${fmt(a.qtde)} (motivo ${a.motivo || '—'}) sem valor` })
    if (!ajusteManual(a)) continue
    manuais++
    ajustesPorProduto.set(a.prod, [...(ajustesPorProduto.get(a.prod) ?? []), a])
    if (!a.obs) semObs++
  }
  if (semObs > 0) achar('ajuste_sem_obs', { detalhe: `${semObs} de ${manuais} ajuste(s) manuais (inventário/perda) sem observação` })

  /* ------------------------------------------ fluxo, gap e negativos */
  // Separa o que entrou e saiu POR DOCUMENTO (compra, produção, venda, OS) do
  // que foi corrigido por inventário. A correção do inventário é o gap: a
  // diferença entre o que o sistema achava que existia e o que estava na
  // prateleira. Transferência entre locais não muda o total e fica à parte.
  const fluxoVazio = () => ({ compra: 0, producao: 0, devolucao: 0, outrasEnt: 0, venda: 0, os: 0, consumo: 0, outrasSai: 0, transfEnt: 0, transfSai: 0, invEnt: 0, invSai: 0, invEntRs: 0, invSaiRs: 0, invN: 0 })
  const fluxoChave = new Map()
  const fluxoProd = new Map()
  const gapMes = new Map()
  for (const m of movimentos) {
    if (!m.dir) continue
    const a = m.idAjuste ? ajustesPorId.get(m.idAjuste) : null
    const e = m.dir === 'E'
    let campo
    if (a?.tipo === 'TRF') campo = e ? 'transfEnt' : 'transfSai'
    else if (a && ajusteManual(a)) campo = e ? 'invEnt' : 'invSai'
    else if (m.operacao === '21' || m.operacao === '22') campo = e ? 'compra' : 'outrasSai'
    else if (m.operacao === '28' || a?.motivo === 'OPE' || a?.motivo === 'OPS') campo = e ? 'producao' : 'consumo'
    else if (m.operacao === '11' || m.operacao === '12') campo = e ? 'devolucao' : 'venda' // entrada em venda = cancelamento
    else if (m.operacao === '01') campo = e ? 'devolucao' : 'os'
    else if (m.operacao === '13' || m.operacao === '24') campo = e ? 'devolucao' : 'outrasSai'
    else campo = e ? 'outrasEnt' : 'outrasSai'
    for (const [mapa, k] of [[fluxoChave, chave(m.local, m.prod)], [fluxoProd, m.prod]]) {
      if (!mapa.has(k)) mapa.set(k, fluxoVazio())
      const f = mapa.get(k)
      f[campo] += m.qtde
      if (campo === 'invEnt') { f.invEntRs += m.qtde * m.cmc; f.invN++ }
      if (campo === 'invSai') { f.invSaiRs += m.qtde * m.cmc; f.invN++ }
    }
    if (campo === 'invEnt' || campo === 'invSai') {
      const mes = (m.data ?? '').slice(0, 7)
      const g = gapMes.get(mes) ?? { mes, sobra: 0, falta: 0 }
      g[campo === 'invEnt' ? 'sobra' : 'falta'] += m.qtde * m.cmc
      gapMes.set(mes, g)
    }
  }

  // Mão de obra, deslocamento e "peças" genéricas cadastradas como produto: a
  // OS baixa estoque de algo que nunca entra, e o saldo afunda sem custo.
  const SERVICO = /\bM\.?\s?O\b|M[ÃA]O DE OBRA|DESLOCAMENTO|SERVI[CÇ]O|\bKM\b|FRETE|INSTALA[CÇ]|REMO[CÇ][AÃ]O|PE[CÇ]AS (RECONDICIONADAS|EXT)/i
  const grupoDe = (p, f, cmc) => {
    const entrou = f ? f.compra + f.producao + f.invEnt : 0
    if (!entrou && (SERVICO.test(p?.descricao ?? '') || (cmc === 0 && (f?.os ?? 0) > 0 && !(f?.venda)))) return 'servico'
    if (p?.tipoItem === '04' || /RECON/i.test(p?.descricao ?? '') || (f?.producao ?? 0) > 0) return 'recondicionado'
    return 'revenda'
  }

  const totalProduto = new Map()
  for (const l of linhas) totalProduto.set(l.prod, (totalProduto.get(l.prod) ?? 0) + l.saldoFim)
  const negativos = {}
  for (const l of linhas) {
    l.fluxo = fluxoChave.get(chave(l.local, l.prod)) ?? fluxoVazio()
    if (l.saldoFim >= 0) continue
    const fp = fluxoProd.get(l.prod) ?? fluxoVazio()
    let causa
    if (grupoDe(produtos.get(l.prod), fp, l.cmc) === 'servico') causa = 'servico'
    else if (totalProduto.get(l.prod) >= 0) causa = 'local_errado'
    else if (l.saldoIni < 0 && l.saldoFim >= l.saldoIni) causa = 'herdado'
    else if (fp.compra + fp.producao === 0) causa = 'sem_entrada'
    else causa = 'saiu_mais'
    l.causaNegativo = causa
    const n = negativos[causa] ?? { causa, n: 0, un: 0, rs: 0, itens: [] }
    n.n++; n.un += l.saldoFim; n.rs += l.saldoFim * l.cmc
    n.itens.push({ prod: l.prod, local: l.local, saldo: l.saldoFim, rs: l.saldoFim * l.cmc })
    negativos[causa] = n
    const onde = `${rotulo(l.prod)} (${nomeLocal(l.local)}): saldo ${fmt(l.saldoFim)}`
    if (causa === 'servico') achar('servico_como_produto', { prod: l.prod, local: l.local, detalhe: `${onde} — baixado ${fmt(l.fluxo.os + l.fluxo.venda)} vez(es) em OS/venda no período e nunca entrou` })
    else if (causa === 'local_errado') achar('negativo_local_errado', { prod: l.prod, local: l.local, detalhe: `${onde}, mas o produto soma ${fmt(totalProduto.get(l.prod))} contando os outros locais` })
    else achar('saldo_negativo', { prod: l.prod, local: l.local, detalhe: `${onde} — ${CAUSA_NEGATIVO[causa]} (entrou ${fmt(l.fluxo.compra + l.fluxo.producao)} por compra/produção, saiu ${fmt(l.fluxo.venda + l.fluxo.os + l.fluxo.consumo)} por venda/OS/produção)` })
  }
  for (const n of Object.values(negativos)) n.itens.sort((a, b) => a.rs - b.rs || a.saldo - b.saldo)

  // Gap por produto: o que o inventário teve de corrigir.
  const gapProdutos = []
  for (const [prod, f] of fluxoProd) {
    if (!f.invN) continue
    const p = produtos.get(prod)
    const l = linhas.filter((x) => x.prod === prod)
    const ini = l.reduce((s, x) => s + x.saldoIni, 0)
    const fim = l.reduce((s, x) => s + x.saldoFim, 0)
    const entrouDoc = f.compra + f.producao + f.devolucao + f.outrasEnt
    const saiuDoc = f.venda + f.os + f.consumo + f.outrasSai
    const g = {
      prod, grupo: grupoDe(p, f, l[0]?.cmc ?? 0), ini, entrouDoc, saiuDoc, esperado: ini + entrouDoc - saiuDoc, fim,
      gapUn: f.invEnt - f.invSai, gapRs: f.invEntRs - f.invSaiRs, sobraRs: f.invEntRs, faltaRs: f.invSaiRs, ajustes: f.invN,
    }
    gapProdutos.push(g)
    if (f.invN >= 3 || Math.abs(g.gapRs) >= 1000) {
      achar('gap_inventario', { prod, detalhe: `${rotulo(prod)}: ${f.invN} ajuste(s) de inventário, líquido ${fmt(g.gapUn)} un (R$ ${fmt(Math.round(g.gapRs))}). Pelos documentos: ${fmt(ini)} no início + ${fmt(entrouDoc)} entraram (compra ${fmt(f.compra)}, produção ${fmt(f.producao)}) − ${fmt(saiuDoc)} saíram (venda ${fmt(f.venda)}, OS ${fmt(f.os)}, consumo ${fmt(f.consumo)}) = ${fmt(g.esperado)}; a contagem deixou ${fmt(fim)}.` })
    }
  }
  const gapPorGrupo = {}
  for (const g of gapProdutos) {
    const r = gapPorGrupo[g.grupo] ?? { grupo: g.grupo, produtos: 0, sobraRs: 0, faltaRs: 0, gapRs: 0, ajustes: 0 }
    r.produtos++; r.sobraRs += g.sobraRs; r.faltaRs += g.faltaRs; r.gapRs += g.gapRs; r.ajustes += g.ajustes
    gapPorGrupo[g.grupo] = r
  }

  /* --------------------------------- conciliação documento × estoque */
  const conc = conciliar(dados, { movimentos, ajustesPorId, rotulo, nomeLocal, de, ate })
  const divergenciasPorProduto = new Map()
  for (const d of conc.divergencias) divergenciasPorProduto.set(d.prod, [...(divergenciasPorProduto.get(d.prod) ?? []), d])

  /* ---------------------------------------------------- recebimentos */
  const movPorReceb = agrupar(movimentos.filter((m) => m.idRecebimento), (m) => `${m.idRecebimento}|${m.prod}`)
  const recebimentos = (dados.recebimentos ?? []).map((r) => {
    const c = r.cabec ?? {}
    const info = r.infoCadastro ?? {}
    return {
      id: Number(c.nIdReceb), chave: txt(c.cChaveNfe), numero: txt(c.cNumeroNFe), serie: txt(c.cSerieNFe),
      fornecedor: txt(c.cRazaoSocial || c.cNome), emissao: isoDeOmie(c.dEmissaoNFe), valor: num(c.nValorNFe),
      etapa: txt(c.cEtapa), recebido: sn(info.cRecebido), cancelado: sn(info.cCancelada), faturado: sn(info.cFaturado),
      devolvido: sn(info.cDevolvido), dataRecebimento: isoDeOmie(info.dRec),
      itens: (r.itensRecebimento ?? []).map((i) => {
        const ic = i.itensCabec ?? {}
        const aj = i.itensAjustes ?? {}
        return {
          prod: Number(ic.nIdProduto ?? 0), codigo: txt(ic.cCodigoProduto), descricao: txt(ic.cDescricaoProduto),
          qtdeNF: num(ic.nQtdeNFe), qtdeRecebida: num(aj.nQtdeRecebida), unitario: num(ic.nPrecoUnit),
          total: num(ic.vTotalItem), cfop: txt(aj.cCFOPEntrada || ic.cCFOP), naoMovimenta: sn(aj.cNaoGerarMovEstoque),
          ignorado: sn(ic.cIgnorarItem), local: Number(aj.codigo_local_estoque ?? 0),
        }
      }),
    }
  })
  {
    const porChaveNfe = agrupar(recebimentos.filter((r) => r.chave && !r.cancelado), (r) => r.chave)
    for (const [ch, lista] of porChaveNfe) {
      if (lista.length > 1) achar('recebimento_duplicado', { detalhe: `NF ${lista[0].numero} de ${lista[0].fornecedor} (chave …${ch.slice(-8)}) em ${lista.length} recebimentos: ${lista.map((r) => r.id).join(', ')}` })
    }
    const esperados = []
    for (const r of recebimentos) {
      if (r.cancelado) continue
      if (!r.recebido && r.emissao && diasEntre(r.emissao, ate) > 7) {
        achar('recebimento_parado', { detalhe: `NF ${r.numero} de ${r.fornecedor}, emitida ${r.emissao}, R$ ${fmt(r.valor)}, etapa ${r.etapa || '—'}` })
      }
      for (const i of r.itens) {
        if (!i.prod || i.ignorado) continue
        garantirProduto(i.prod, i.codigo, i.descricao)
        const p = produtos.get(i.prod)
        if (i.naoMovimenta && controlaEstoque(p) && !CFOP_SEM_ESTOQUE.test(i.cfop)) {
          achar('recebimento_nao_movimenta', { prod: i.prod, detalhe: `NF ${r.numero} de ${r.fornecedor} (${r.emissao}): ${rotulo(i.prod)}, ${fmt(i.qtdeNF)} un, CFOP ${i.cfop}` })
        }
        if (i.qtdeRecebida > 0 && i.qtdeNF > 0 && !igual(i.qtdeRecebida, i.qtdeNF)) {
          achar('recebimento_qtde', { prod: i.prod, detalhe: `NF ${r.numero}: ${rotulo(i.prod)} — NF ${fmt(i.qtdeNF)}, recebido ${fmt(i.qtdeRecebida)}` })
        }
        const dentro = !r.dataRecebimento || (r.dataRecebimento >= de && r.dataRecebimento <= ate)
        if (r.recebido && !i.naoMovimenta && dentro) esperados.push({ r, i })
      }
    }
    ligarDocumentos(esperados, ({ r, i }) => movPorReceb.has(`${r.id}|${i.prod}`), 'Recebimentos', movOk,
      ({ r, i }) => achar('recebimento_sem_entrada', { prod: i.prod, detalhe: `NF ${r.numero} de ${r.fornecedor} (recebimento ${r.id}, ${r.dataRecebimento ?? r.emissao}): ${rotulo(i.prod)}, ${fmt(i.qtdeRecebida || i.qtdeNF)} un` }))
  }

  /* --------------------------------------------- pedidos de venda */
  const naoMovimentar = new Set()
  const pedidosVenda = (dados.pedidosVenda ?? []).map((v) => {
    const c = v.cabecalho ?? {}
    const info = v.infoCadastro ?? {}
    const itens = (v.det ?? []).map((d) => ({
      prod: Number(d.produto?.codigo_produto ?? 0), descricao: txt(d.produto?.descricao), qtde: num(d.produto?.quantidade),
      unitario: num(d.produto?.valor_unitario), cfop: txt(d.produto?.cfop), naoMovimenta: sn(d.inf_adic?.nao_movimentar_estoque),
    }))
    const p = {
      id: Number(c.codigo_pedido), origem: txt(c.origem_pedido), numero: txt(c.numero_pedido), etapa: txt(c.etapa), previsao: isoDeOmie(c.data_previsao),
      inclusao: isoDeOmie(info.dInc), faturado: sn(info.faturado), cancelado: sn(info.cancelado),
      faturamento: isoDeOmie(info.dFat), valor: num(v.total_pedido?.valor_total_pedido), itens,
    }
    for (const i of itens) if (i.naoMovimenta) naoMovimentar.add(`${p.id}|${i.prod}`)
    return p
  })
  for (const p of pedidosVenda) {
    if (p.cancelado) continue
    for (const i of p.itens) {
      if (p.faturado && i.naoMovimenta) achar('pedido_nao_movimenta', { prod: i.prod, detalhe: `Pedido ${p.numero}: ${rotulo(i.prod)}, ${fmt(i.qtde)} un` })
    }
    const ref = p.inclusao ?? p.previsao
    if (p.etapa === '50' && !p.faturado && ref && diasEntre(ref, ate) > 15) {
      achar('pedido_parado_faturar', { detalhe: `Pedido ${p.numero} (${ref}), R$ ${fmt(p.valor)}, ${p.itens.length} item(ns)` })
    }
  }

  /* ----------------------------------------------- NF-e emitidas */
  const movPorDoc = agrupar(movimentos.filter((m) => m.idDoc), (m) => `${m.idDoc}|${m.prod}`)
  const movPorPedido = agrupar(movimentos.filter((m) => m.idPedido), (m) => `${m.idPedido}|${m.prod}`)
  const notas = (dados.notas ?? []).map((n) => {
    const ide = n.ide ?? {}
    const compl = n.compl ?? {}
    return {
      id: Number(compl.nIdNF ?? 0), numero: txt(ide.nNF), serie: txt(ide.serie), emissao: isoDeOmie(ide.dEmi),
      tipo: txt(ide.tpNF), finalidade: txt(ide.finNFe), cancelada: Boolean(txt(ide.dCan)), cancelamento: isoDeOmie(ide.dCan),
      pedido: Number(compl.nIdPedido ?? 0), destinatario: txt(n.nfDestInt?.razao_social ?? n.nfDestInt?.cRazao ?? ''),
      valor: num(n.total?.ICMSTot?.vNF ?? n.total?.vNF),
      itens: (n.det ?? []).map((d) => ({
        prod: Number(d.nfProdInt?.nCodProd ?? 0), codigo: txt(d.prod?.cProd), descricao: txt(d.prod?.xProd),
        qtde: num(d.prod?.qCom), unitario: num(d.prod?.vUnCom), cfop: txt(d.prod?.CFOP), local: Number(d.prod?.codigo_local_estoque ?? 0),
      })),
    }
  })
  {
    const esperados = []
    for (const n of notas) {
      for (const i of n.itens) {
        if (!i.prod) continue
        garantirProduto(i.prod, i.codigo, i.descricao)
        if (n.tipo === '1' && !n.cancelada && (n.finalidade === '1' || n.finalidade === '4') && !naoMovimentar.has(`${n.pedido}|${i.prod}`) && !CFOP_SEM_ESTOQUE.test(i.cfop)) {
          const p = produtos.get(i.prod)
          if (controlaEstoque(p)) esperados.push({ n, i })
        }
        if (n.cancelada) {
          const movs = movPorDoc.get(`${n.id}|${i.prod}`) ?? []
          if (movs.length) {
            const liquido = movs.reduce((s, m) => s + (m.dir === 'E' ? m.qtde : -m.qtde), 0)
            if (!igual(liquido, 0)) achar('nf_cancelada_sem_estorno', { prod: i.prod, detalhe: `NF ${n.numero} cancelada em ${n.cancelamento}: ${rotulo(i.prod)} ainda com ${fmt(liquido)} líquido` })
          }
        }
      }
    }
    // Pedido gerado de OS: a Omie baixa o estoque na OS (operação 01), com o id
    // da OS — que não vem na NF. Vale a baixa da peça pela OS em até 30 dias antes.
    const pedidoPorId = new Map(pedidosVenda.map((p) => [p.id, p]))
    const baixasOS = agrupar(movimentos.filter((m) => m.operacao === '01' && m.dir === 'S'), (m) => m.prod)
    const baixouNaOS = (n, i) => pedidoPorId.get(n.pedido)?.origem === 'OS' &&
      (baixasOS.get(i.prod) ?? []).some((m) => m.data <= n.emissao && diasEntre(m.data, n.emissao) <= 30)
    ligarDocumentos(esperados, ({ n, i }) => movPorDoc.has(`${n.id}|${i.prod}`) || (n.pedido && movPorPedido.has(`${n.pedido}|${i.prod}`)) || baixouNaOS(n, i), 'NF-e de saída', movOk,
      ({ n, i }) => achar('nf_sem_saida', { prod: i.prod, detalhe: `NF ${n.numero} de ${n.emissao}: ${rotulo(i.prod)}, ${fmt(i.qtde)} un, CFOP ${i.cfop}` }))
  }

  /* --------------------------------------------- pedidos de compra */
  const pedidosCompra = (dados.pedidosCompra ?? []).map((p) => {
    const c = p.cabecalho_consulta ?? {}
    return {
      id: Number(c.nCodPed), numero: txt(c.cNumero), etapa: txt(c.cEtapa), inclusao: isoDeOmie(c.dIncData), previsao: isoDeOmie(c.dDtPrevisao),
      itens: (p.produtos_consulta ?? []).map((i) => ({
        prod: Number(i.nCodProd ?? 0), codigo: txt(i.cProduto), descricao: txt(i.cDescricao),
        qtde: num(i.nQtde), recebido: num(i.nQtdeRec), unitario: num(i.nValUnit), total: num(i.nValTot),
      })),
    }
  })
  for (const p of pedidosCompra) {
    let falta = 0
    for (const i of p.itens) {
      if (i.prod) garantirProduto(i.prod, i.codigo, i.descricao)
      if (i.recebido > i.qtde + 0.0005) achar('compra_recebido_maior', { prod: i.prod, detalhe: `Pedido ${p.numero}: ${rotulo(i.prod)} — pedido ${fmt(i.qtde)}, recebido ${fmt(i.recebido)}` })
      falta += Math.max(i.qtde - i.recebido, 0)
    }
    p.aReceber = falta
    if (falta > 0 && p.previsao && p.previsao < ate) achar('compra_atrasada', { detalhe: `Pedido ${p.numero}: previsão ${p.previsao}, faltam ${fmt(falta)} un em ${p.itens.length} item(ns)` })
  }

  /* ---------------------------------- cadastro e uso, produto a produto */
  const fichas = dados.estoqueProduto ?? {}
  const imagensDe = (p) => {
    const urls = [
      ...(p.raw?.imagens ?? []).map((i) => i.url_imagem ?? i.cUrlImagem),
      ...(fichas[p.id]?.listaImagens ?? []).map((i) => i.cUrlImagem),
    ].filter(Boolean)
    return [...new Set(urls)]
  }
  for (const p of produtos.values()) {
    if (p.foraDoCadastro || p.tipoItem === '09') continue
    const movs = [...porChave.entries()].filter(([k]) => k.endsWith(`|${p.id}`)).flatMap(([, v]) => v)
    const usado = movs.length > 0 || linhas.some((l) => l.prod === p.id && l.saldoFim !== 0)
    if (p.inativo && !usado) continue
    const r = (regra, detalhe) => achar(regra, { prod: p.id, detalhe })
    if (!p.ncm) r('cad_sem_ncm', `${rotulo(p.id)}: NCM em branco`)
    if (!p.tipoItem) r('cad_sem_tipo', `${rotulo(p.id)}: tipo do item em branco`)
    if (p.preco <= 0) r('cad_sem_preco', `${rotulo(p.id)}: valor unitário zero`)
    if (!p.ean) r('cad_sem_ean', `${rotulo(p.id)}: sem EAN`)
    if (!imagensDe(p).length) r('cad_sem_imagem', `${rotulo(p.id)}: nenhuma imagem`)
    if (!p.familia && !p.raw?.codigo_familia) r('cad_sem_familia', `${rotulo(p.id)}: sem família`)
    const saidas = movs.filter((m) => m.dir === 'S').length
    const temMinimo = linhas.some((l) => l.prod === p.id && l.minimo > 0) || (fichas[p.id]?.listaEstoque ?? []).some((e) => num(e.nEstoqueMinimo) > 0)
    if (saidas > 0 && !temMinimo) r('cad_sem_minimo', `${rotulo(p.id)}: ${saidas} saída(s) no período e mínimo zero`)
    const porAjuste = movs.filter((m) => m.idAjuste && ajustesPorId.has(m.idAjuste) && ajusteManual(ajustesPorId.get(m.idAjuste))).length
    if (movs.length >= 4 && porAjuste / movs.length >= 0.3) r('uso_por_ajuste', `${rotulo(p.id)}: ${porAjuste} de ${movs.length} movimentações foram ajustes de inventário/perda`)
    if (p.tipoItem === '99' && movs.length > 0) r('cad_tipo_outras', `${rotulo(p.id)}: tipo 99 com ${movs.length} movimentação(ões) de estoque`)
  }

  /* ------------------------------------------------------ indicadores */
  const indicadores = calcularIndicadores({ linhas, movimentos, ajustes, produtos, diasPeriodo })

  for (const a of achados) {
    if (a.prod != null) a.produto = rotulo(a.prod)
    if (a.local != null) a.nomeLocal = nomeLocal(a.local)
  }
  const ordem = { critico: 0, atencao: 1, info: 2 }
  achados.sort((a, b) => ordem[a.severidade] - ordem[b.severidade] || a.regra.localeCompare(b.regra))

  for (const l of linhas) {
    const p = produtos.get(l.prod)
    Object.assign(l, { codigo: p?.codigo ?? '', descricao: p?.descricao ?? '', unidade: p?.unidade ?? '', familia: p?.familia ?? '', inativo: p?.inativo ?? false, nomeLocal: nomeLocal(l.local) })
    l.alertas = achados.filter((a) => a.prod === l.prod && (a.local == null || a.local === l.local)).length
    l.abc = indicadores.abc.get(l.prod) ?? null
  }
  for (const a of achados) a.grupo = REGRAS_CADASTRO.has(a.regra) ? 'cadastro' : 'uso'

  /* A ficha de cada produto, como a Omie mostra, mais o veredito. */
  const pior = (lista) => lista.some((a) => a.severidade === 'critico') ? 'problema' : lista.some((a) => a.severidade === 'atencao') ? 'atencao' : 'ok'
  const fichasProduto = []
  for (const p of produtos.values()) {
    const suas = linhas.filter((l) => l.prod === p.id)
    const alertas = achados.filter((a) => a.prod === p.id)
    const movs = suas.reduce((s, l) => s + l.movimentos, 0)
    if (p.tipoItem === '09' && !suas.length) continue
    if (p.inativo && !movs && !suas.some((l) => l.saldoFim !== 0)) continue
    const ficha = fichas[p.id]
    const estoque = (ficha?.listaEstoque ?? []).map((e) => ({
      local: Number(e.nIdlocal), nomeLocal: txt(e.cDescricaoLocal) || nomeLocal(e.nIdlocal),
      // A Omie devolve "fisico"/"reservado"/"nSaldo", não os nFisico/nDisponivel da documentação.
      fisico: num(e.nFisico ?? e.fisico), reservado: num(e.nReservado ?? e.reservado),
      disponivel: e.nDisponivel != null ? num(e.nDisponivel) : num(e.nSaldo ?? e.fisico) - num(e.nReservado ?? e.reservado),
      previsaoEntrada: num(e.nPrevisaoEntrada), previsaoSaida: num(e.nPrevisaoSaida), cmc: num(e.nCMC),
      preco: num(e.nPrecoUnitario), precoUltimaCompra: num(e.nPrecoUltComp), ultimaCompra: isoDeOmie(e.dDtUltComp),
      minimo: num(e.nEstoqueMinimo),
    }))
    const saldo = suas.reduce((s, l) => s + l.saldoFim, 0)
    const cad = alertas.filter((a) => a.grupo === 'cadastro')
    const uso = alertas.filter((a) => a.grupo === 'uso')
    fichasProduto.push({
      id: p.id, codigo: p.codigo, descricao: p.descricao, unidade: p.unidade, familia: p.familia, marca: p.marca,
      ncm: p.ncm, ean: p.ean, tipoItem: p.tipoItem, inativo: p.inativo, bloqueado: p.bloqueado, preco: p.preco,
      foraDoCadastro: Boolean(p.foraDoCadastro), imagens: imagensDe(p), cadastro: p.raw ?? null,
      saldo, valor: suas.reduce((s, l) => s + l.valor, 0), cmc: suas.find((l) => l.cmc)?.cmc ?? estoque[0]?.cmc ?? 0,
      reservado: suas.reduce((s, l) => s + l.reservado, 0), entradas: suas.reduce((s, l) => s + l.ent, 0), saidas: suas.reduce((s, l) => s + l.sai, 0),
      movimentos: movs, ultimoMovimento: suas.map((l) => l.ultimo).filter(Boolean).sort().at(-1) ?? null,
      abc: indicadores.abc[p.id] ?? null, locais: suas, estoque,
      statusCadastro: pior(cad), statusUso: pior(uso), status: pior(alertas),
      divergencias: divergenciasPorProduto.get(p.id) ?? [], usos: conc.usoPorProduto.get(p.id) ?? null,
      fluxo: fluxoProd.get(p.id) ?? null, gap: gapProdutos.find((g) => g.prod === p.id) ?? null,
    })
  }
  fichasProduto.sort((a, b) => ({ problema: 0, atencao: 1, ok: 2 }[a.status] - { problema: 0, atencao: 1, ok: 2 }[b.status]) || b.valor - a.valor)

  // Só o que o painel mostra: com milhares de produtos e movimentos, o HTML
  // passaria de dezenas de MB carregando documentos que a tela não usa.
  for (const f of fichasProduto) if (f.cadastro) f.cadastro = semVazios(f.cadastro)
  return {
    meta: { ...dados.meta, de, ate, diasPeriodo, auditadoEm: new Date().toISOString() },
    regras: REGRAS, resolver: RESOLVER, operacoes: OPERACOES, achados, indicadores, produtos: fichasProduto,
    conciliacao: {
      tipos: conc.tipos, situacoes: SITUACOES, usos: conc.usos, ponte: ponte(movimentos, ajustesPorId),
      divergencias: conc.divergencias.map(({ produto, ...d }) => d),
    },
    gap: {
      sobraRs: gapProdutos.reduce((s, g) => s + g.sobraRs, 0), faltaRs: gapProdutos.reduce((s, g) => s + g.faltaRs, 0),
      ajustes: manuais, semObs, porMes: [...gapMes.values()].sort((a, b) => a.mes.localeCompare(b.mes)),
      porGrupo: Object.values(gapPorGrupo), produtos: gapProdutos.sort((a, b) => a.gapRs - b.gapRs),
      negativos: Object.values(negativos).sort((a, b) => a.rs - b.rs), causasNegativo: CAUSA_NEGATIVO,
    },
    locais: [...locais.values()],
    movimentos: movimentos.map((m) => {
      const aj = m.idAjuste ? ajustesPorId.get(m.idAjuste) : null
      return {
        data: m.data, local: m.local, prod: m.prod, dir: m.dir, qtde: m.qtde, cmc: m.cmc, saldo: m.saldo,
        operacao: m.operacao, origem: m.origem, doc: m.numDoc || m.numPedido || '', cancelamento: m.cancelamento || undefined,
        ajuste: aj ? `${aj.tipo}/${aj.motivo}` : m.idAjuste ? 'ajuste' : undefined,
      }
    }),
  }

  /** Cruza documento × movimento só se a ligação da Omie se mostrar confiável. */
  function ligarDocumentos(esperados, casou, nome, movimentosColetados, aoFaltar) {
    if (!movimentosColetados || esperados.length === 0) return
    const faltando = esperados.filter((e) => !casou(e))
    const taxa = 1 - faltando.length / esperados.length
    if (esperados.length >= 10 && taxa < 0.2) {
      achar('ligacao_documentos', { detalhe: `${nome}: só ${Math.round(taxa * 100)}% dos ${esperados.length} itens esperados casaram com um movimento. Conferir manualmente alguns exemplos antes de confiar nesta regra.` })
      return
    }
    faltando.forEach(aoFaltar)
  }
}

function calcularIndicadores({ linhas, movimentos, ajustes, produtos, diasPeriodo }) {
  const soma = (arr, f) => arr.reduce((s, x) => s + f(x), 0)
  const porMes = new Map()
  const porOperacao = new Map()
  const saidaPorProduto = new Map()
  const entradaPorProduto = new Map()
  for (const m of movimentos) {
    if (!m.dir) continue
    const mes = (m.data ?? '').slice(0, 7)
    if (!porMes.has(mes)) porMes.set(mes, { mes, ent: 0, sai: 0, valEnt: 0, valSai: 0, n: 0 })
    const pm = porMes.get(mes)
    pm.n++
    if (m.dir === 'E') { pm.ent += m.qtde; pm.valEnt += m.valor } else { pm.sai += m.qtde; pm.valSai += m.valor }

    const op = m.operacao || '—'
    if (!porOperacao.has(op)) porOperacao.set(op, { operacao: op, nome: OPERACOES[op] ?? (m.origem || 'Outros'), n: 0, ent: 0, sai: 0, valor: 0 })
    const po = porOperacao.get(op)
    po.n++
    po.valor += m.valor
    if (m.dir === 'E') po.ent += m.qtde; else po.sai += m.qtde

    const alvo = m.dir === 'S' ? saidaPorProduto : entradaPorProduto
    const atual = alvo.get(m.prod) ?? { prod: m.prod, qtde: 0, valor: 0, n: 0 }
    atual.qtde += m.qtde; atual.valor += m.valor; atual.n++
    alvo.set(m.prod, atual)
  }

  // Curva ABC pelo valor das saídas (consumo): A = 80%, B = até 95%, C = resto.
  const abc = new Map()
  const consumo = [...saidaPorProduto.values()].sort((a, b) => b.valor - a.valor)
  const total = soma(consumo, (x) => x.valor) || 1
  let acumulado = 0
  for (const c of consumo) {
    acumulado += c.valor
    abc.set(c.prod, acumulado / total <= 0.8 ? 'A' : acumulado / total <= 0.95 ? 'B' : 'C')
  }

  const nome = (id) => { const p = produtos.get(id); return p ? `${p.codigo || id} · ${p.descricao}` : String(id) }
  const top = (mapa) => [...mapa.values()].sort((a, b) => b.valor - a.valor).slice(0, 15).map((x) => ({ ...x, produto: nome(x.prod) }))

  const valorFinal = soma(linhas, (l) => l.valor)
  const valorInicial = soma(linhas, (l) => Math.max(l.saldoIni, 0) * l.cmc)
  const custoSaidas = soma(movimentos.filter((m) => m.dir === 'S' && ['11', '12'].includes(m.operacao)), (m) => m.valor)
  const valorMedio = (valorInicial + valorFinal) / 2

  const ajustesResumo = new Map()
  for (const a of ajustes) {
    const k = `${a.tipo}/${a.motivo || '—'}`
    const r = ajustesResumo.get(k) ?? { chave: k, tipo: a.tipo, motivo: a.motivo, n: 0, qtde: 0, valor: 0 }
    r.n++; r.qtde += a.qtde; r.valor += a.valor
    ajustesResumo.set(k, r)
  }

  const comSaldo = linhas.filter((l) => l.saldoFim > 0)
  return {
    valorFinal, valorInicial,
    skus: new Set(linhas.map((l) => l.prod)).size,
    skusComSaldo: new Set(comSaldo.map((l) => l.prod)).size,
    negativos: linhas.filter((l) => l.saldoFim < 0).length,
    semCusto: comSaldo.filter((l) => l.cmc <= 0).length,
    abaixoMinimo: linhas.filter((l) => l.minimo > 0 && l.saldoFim < l.minimo).length,
    parados: comSaldo.filter((l) => l.sai === 0).length,
    valorParado: soma(comSaldo.filter((l) => l.sai === 0), (l) => l.valor),
    conciliados: linhas.filter((l) => Math.abs(l.diferenca) < 0.0005).length,
    entradas: soma(movimentos.filter((m) => m.dir === 'E'), (m) => m.qtde),
    saidas: soma(movimentos.filter((m) => m.dir === 'S'), (m) => m.qtde),
    valorEntradas: soma(movimentos.filter((m) => m.dir === 'E'), (m) => m.valor),
    valorSaidas: soma(movimentos.filter((m) => m.dir === 'S'), (m) => m.valor),
    custoVendas: custoSaidas,
    giroAnualizado: valorMedio > 0 ? (custoSaidas / valorMedio) * (365 / diasPeriodo) : null,
    porMes: [...porMes.values()].sort((a, b) => a.mes.localeCompare(b.mes)),
    porOperacao: [...porOperacao.values()].sort((a, b) => b.valor - a.valor),
    topSaidas: top(saidaPorProduto),
    topEntradas: top(entradaPorProduto),
    ajustes: [...ajustesResumo.values()].sort((a, b) => b.n - a.n),
    abc,
  }
}

/** Tira do cadastro cru os campos vazios/zerados (a maioria são impostos não usados). */
function semVazios(o) {
  if (Array.isArray(o)) return o.map(semVazios)
  if (!o || typeof o !== 'object') return o
  const r = {}
  for (const [k, v] of Object.entries(o)) {
    const limpo = semVazios(v)
    if (limpo === '' || limpo === 0 || limpo == null) continue
    if (typeof limpo === 'object' && !Object.keys(limpo).length) continue
    r[k] = limpo
  }
  return r
}

function agrupar(lista, f) {
  const m = new Map()
  for (const x of lista) {
    const k = f(x)
    if (!m.has(k)) m.set(k, [])
    m.get(k).push(x)
  }
  return m
}

function fmt(n) {
  return Number(n ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 })
}
