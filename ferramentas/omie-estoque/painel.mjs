/**
 * Gera o painel: um único HTML, sem dependências externas, com os dados
 * embutidos. Abre direto no navegador e funciona offline (as fotos vêm do
 * endereço da Omie, então só elas precisam de internet).
 *
 * O painel é organizado por PRODUTO: cada peça com a ficha como está na Omie
 * e a resposta para duas perguntas — o cadastro foi bem alimentado? o estoque
 * foi usado do jeito certo? — e o que fazer para corrigir.
 *
 * Contém dados comerciais da Tecnoar (custos, fornecedores): é arquivo local,
 * não deve ser publicado.
 */
export function gerarPainel(r) {
  // Textos da Omie trazem caracteres de controle (resto de acento corrompido)
  // que quebram o parser de HTML: vão escapados, como o "<".
  const json = JSON.stringify(r).replace(/[<\u007f-\u009f\u2028\u2029]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Estoque Omie · Tecnoar</title>
<link rel="icon" href="data:,">
<style>${CSS}</style>
</head>
<body>
<header class="topo">
  <div class="topo-in">
    <a class="marca" href="#"><span class="ponto"></span>Estoque Omie</a>
    <nav id="menu"><a href="#" data-v="raiox">Raio-X</a><a href="#produtos" data-v="produtos">Produtos</a><a href="#gap" data-v="gap">Onde está o gap</a><a href="#operacao" data-v="operacao">Operação</a></nav>
    <span id="periodo"></span>
  </div>
</header>
<main id="tela"></main>
<script id="dados" type="application/json">${json}</script>
<script>${JS}</script>
</body>
</html>`
}

const CSS = `
:root{--fundo:#f5f6f8;--cartao:#fff;--texto:#1b2433;--suave:#667085;--linha:#e4e7ec;--navy:#0f2747;--laranja:#f07c1e;
--ok:#18794e;--ok-f:#e7f6ee;--aten:#a15c07;--aten-f:#fff4e0;--prob:#c4320a;--prob-f:#fdeee9;--foto:#eef0f3}
@media (prefers-color-scheme:dark){:root{--fundo:#0e1117;--cartao:#171b24;--texto:#e7eaf0;--suave:#98a2b3;--linha:#272d3a;
--ok:#4cc38a;--ok-f:#12291f;--aten:#f5b14c;--aten-f:#2e2312;--prob:#ff7a59;--prob-f:#33170f;--foto:#20252f}}
*{box-sizing:border-box}
body{margin:0;background:var(--fundo);color:var(--texto);font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:inherit}
.topo{background:var(--navy);color:#fff;position:sticky;top:0;z-index:5}
.topo-in{max-width:1280px;margin:0 auto;padding:0 20px;display:flex;align-items:center;gap:24px;height:56px}
.marca{display:flex;align-items:center;gap:10px;font-weight:700;text-decoration:none;font-size:16px;white-space:nowrap}
.ponto{width:10px;height:10px;border-radius:50%;background:var(--laranja)}
nav{display:flex;gap:4px}nav a{text-decoration:none;color:#c3cde0;padding:8px 12px;border-radius:8px}
nav a.ativo{background:rgba(255,255,255,.12);color:#fff}
#periodo{margin-left:auto;color:#9fb0cc;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
main{max-width:1280px;margin:0 auto;padding:24px 20px 60px}
h1{font-size:26px;margin:0 0 4px}h2{font-size:18px;margin:0 0 14px}.sub{color:var(--suave);margin:0 0 20px}
.cartao{background:var(--cartao);border:1px solid var(--linha);border-radius:14px;padding:20px}
.secao{margin-top:20px}

/* resumo */
.resumo{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-bottom:20px}
.resumo button{all:unset;cursor:pointer;background:var(--cartao);border:1px solid var(--linha);border-radius:14px;padding:18px 20px;display:block}
.resumo button[aria-pressed=true]{outline:2px solid var(--navy);outline-offset:-2px}
.resumo .n{font-size:34px;font-weight:700;line-height:1.1}.resumo .t{color:var(--suave);font-size:14px;margin-top:4px}
.resumo .ok .n{color:var(--ok)}.resumo .atencao .n{color:var(--aten)}.resumo .problema .n{color:var(--prob)}

/* filtros */
.barra{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:18px}
input,select{font:inherit;font-size:14px;padding:9px 12px;border:1px solid var(--linha);border-radius:10px;background:var(--cartao);color:var(--texto)}
input[type=search]{flex:1;min-width:220px}
label.marcar{display:flex;align-items:center;gap:6px;font-size:14px;color:var(--suave)}

/* grade de produtos */
.grade{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:14px}
.prod{background:var(--cartao);border:1px solid var(--linha);border-radius:14px;overflow:hidden;text-decoration:none;display:flex;flex-direction:column;transition:box-shadow .15s}
.prod:hover{box-shadow:0 6px 20px rgba(16,24,40,.1)}
.foto{aspect-ratio:4/3;background:var(--foto);display:flex;align-items:center;justify-content:center;position:relative}
.foto img{width:100%;height:100%;object-fit:contain;background:#fff}
.foto .sem{color:var(--suave);font-size:12px;text-align:center}.foto .sem svg{display:block;margin:0 auto 4px;opacity:.5}
.pilula{position:absolute;top:10px;left:10px;border-radius:20px;padding:2px 10px;font-size:12px;font-weight:600}
.pilula.ok,.tag.ok{background:var(--ok-f);color:var(--ok)}.pilula.atencao,.tag.atencao{background:var(--aten-f);color:var(--aten)}.pilula.problema,.tag.problema{background:var(--prob-f);color:var(--prob)}
.prod .corpo{padding:12px 14px 14px;display:flex;flex-direction:column;gap:2px;flex:1}
.cod{color:var(--suave);font-size:12.5px}.desc{font-weight:600;font-size:14.5px;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:2.6em}
.saldo{margin-top:8px;display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.saldo b{font-size:20px}.saldo span{color:var(--suave);font-size:13px}.neg{color:var(--prob)}
.mini{display:flex;gap:6px;margin-top:8px}.tag{font-size:11.5px;border-radius:6px;padding:2px 7px;font-weight:600}
.mais{display:block;margin:20px auto 0}
button.btn{font:inherit;font-size:14px;border:1px solid var(--linha);background:var(--cartao);color:var(--texto);border-radius:10px;padding:9px 16px;cursor:pointer}

/* ficha */
.voltar{display:inline-block;margin-bottom:16px;color:var(--suave);text-decoration:none}
.ficha{display:grid;grid-template-columns:minmax(0,400px) minmax(0,1fr);gap:24px;align-items:start}
.galeria .principal{aspect-ratio:1;background:#fff;border:1px solid var(--linha);border-radius:14px;display:flex;align-items:center;justify-content:center;overflow:hidden}
.galeria .principal img{width:100%;height:100%;object-fit:contain}
.galeria .miniaturas{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap}
.galeria .miniaturas img{width:64px;height:64px;object-fit:contain;background:#fff;border:1px solid var(--linha);border-radius:8px;cursor:pointer}
.veredito{border-radius:14px;padding:18px 20px;margin:16px 0}
.veredito.ok{background:var(--ok-f)}.veredito.atencao{background:var(--aten-f)}.veredito.problema{background:var(--prob-f)}
.veredito b{font-size:18px;display:block;margin-bottom:8px}
.veredito .linha{display:flex;gap:10px;align-items:center;margin:4px 0}
.numeros{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
.numeros div{background:var(--cartao);border:1px solid var(--linha);border-radius:12px;padding:12px}
.numeros small{color:var(--suave);display:block;font-size:12.5px}.numeros b{font-size:20px}
.corrigir{display:grid;gap:10px}
.item{border:1px solid var(--linha);border-left:4px solid var(--suave);border-radius:10px;padding:12px 14px;background:var(--cartao)}
.item.critico{border-left-color:var(--prob)}.item.atencao{border-left-color:var(--aten)}.item.info{border-left-color:#7a8aa6}
.item .t{font-weight:600}.item .d{color:var(--suave);font-size:14px;margin:2px 0 6px}.item .r{font-size:14px}.item .r::before{content:'Como resolver: ';font-weight:600}
table{width:100%;border-collapse:collapse;font-size:14px}th,td{padding:9px 10px;border-bottom:1px solid var(--linha);text-align:left}
th{color:var(--suave);font-weight:600;font-size:13px}td.n,th.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.rolagem{overflow-x:auto}
.campos{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:2px 20px}
.campo{padding:9px 0;border-bottom:1px solid var(--linha)}.campo small{display:block;color:var(--suave);font-size:12.5px}
.campo .vazio{color:var(--aten);font-style:italic}
details summary{cursor:pointer;color:var(--suave);margin-top:14px}
.conta{display:flex;flex-wrap:wrap;align-items:center;gap:10px;font-size:16px}
.conta .v{background:var(--fundo);border-radius:10px;padding:8px 14px;text-align:center}.conta .v small{display:block;color:var(--suave);font-size:12px}
.E{color:var(--ok)}.S{color:var(--laranja)}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-bottom:20px}
.kpis div{background:var(--cartao);border:1px solid var(--linha);border-radius:14px;padding:16px 18px}.kpis small{color:var(--suave)}.kpis b{display:block;font-size:24px;margin-top:4px}
svg text{fill:var(--suave);font-size:11px}
.vazia{color:var(--suave);text-align:center;padding:40px}
@media (max-width:860px){.ficha{grid-template-columns:1fr}.galeria .principal{aspect-ratio:auto;height:260px}.numeros,.kpis{grid-template-columns:repeat(2,1fr)}}
@media (max-width:600px){main{padding:16px}.resumo{grid-template-columns:1fr}#periodo{display:none}.grade{grid-template-columns:repeat(2,1fr);gap:10px}}
`

const JS = String.raw`
const R = JSON.parse(document.getElementById('dados').textContent)
const $ = (s, el = document) => el.querySelector(s)
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const q = (n, d = 3) => Number(n ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: d })
const brl = (n) => Number(n ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dt = (s) => s ? s.split('-').reverse().join('/') : '—'
const STATUS = { ok: 'Correto', atencao: 'Atenção', problema: 'Problema' }
const SEV = { critico: 0, atencao: 1, info: 2 }
const TIPO_ITEM = { '00': 'Mercadoria para revenda', '01': 'Matéria-prima', '02': 'Embalagem', '03': 'Produto em processo', '04': 'Produto acabado', '05': 'Subproduto', '06': 'Produto intermediário', '07': 'Material de uso e consumo', '08': 'Ativo imobilizado', '09': 'Serviços', '10': 'Outros insumos', '99': 'Outras', KT: 'Kit' }
const ICONE_CAIXA = '<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg>'
const AJUSTE = { 'TRF/TRF': 'Transferência entre locais', 'TRF/TPQ': 'Transferência por perda/quebra', 'SLD/INV': 'Ajuste de inventário (saldo)', 'SLD/INI': 'Saldo inicial', 'SLD/CMC': 'Ajuste de custo (CMC)',
  'ENT/INV': 'Entrada por inventário', 'ENT/OPE': 'Entrada de produção', 'ENT/INI': 'Saldo inicial', 'SAI/INV': 'Saída por inventário', 'SAI/PER': 'Baixa por perda/quebra', 'SAI/OPS': 'Consumo na produção' }
const LOCAIS = new Map(R.locais.map((l) => [l.id, l.nome]))
const nomeLocal = (id) => LOCAIS.get(id) ?? 'Local ' + id
const P = R.produtos
const porId = new Map(P.map((p) => [String(p.id), p]))

$('#periodo').textContent = dt(R.meta.de) + ' a ' + dt(R.meta.ate) + (R.meta.demo ? ' · DEMONSTRAÇÃO' : ' · coletado ' + new Date(R.meta.coletadoEm).toLocaleString('pt-BR'))

/* ------------------------------------------------------------- rotas */
const filtro = { status: '', busca: '', familia: '', ordem: 'status', saldo: false, limite: 60 }
function rotear() {
  const h = location.hash.slice(1)
  const vista = h.startsWith('operacao') ? 'operacao' : h.startsWith('gap') ? 'gap' : h.startsWith('produtos') || h.startsWith('p/') ? 'produtos' : 'raiox'
  document.querySelectorAll('#menu a').forEach((a) => a.classList.toggle('ativo', a.dataset.v === vista))
  const velho = $('#tela'), tela = velho.cloneNode(false); velho.replaceWith(tela)
  if (h.startsWith('p/')) ficha(tela, porId.get(h.slice(2)))
  else if (h.startsWith('operacao')) operacao(tela)
  else if (h.startsWith('gap')) gapTela(tela)
  else if (h.startsWith('produtos')) lista(tela)
  else raioX(tela)
}
window.addEventListener('hashchange', () => { rotear(); window.scrollTo(0, 0) })

/* ---------------------------------------------------------- catálogo */
function lista(tela) {
  const conta = (s) => P.filter((p) => p.status === s).length
  const cadOk = P.filter((p) => p.statusCadastro === 'ok').length, usoOk = P.filter((p) => p.statusUso === 'ok').length
  const familias = [...new Set(P.map((p) => p.familia).filter(Boolean))].sort()
  tela.innerHTML =
    '<h1>Produtos</h1><p class="sub">' + P.length + ' produtos na Omie. Cadastro completo em <b>' + cadOk + '</b>, estoque usado corretamente em <b>' + usoOk + '</b>.</p>' +
    (R.meta.erros?.length ? '<div class="cartao" style="margin-bottom:16px;color:var(--aten)">Parte dos dados não veio da Omie: ' + R.meta.erros.map((e) => esc(e.fonte)).join(', ') + '. Os vereditos podem estar incompletos.</div>' : '') +
    '<div class="resumo">' + ['ok', 'atencao', 'problema'].map((s) => '<button class="' + s + '" data-s="' + s + '" aria-pressed="' + (filtro.status === s) + '"><div class="n">' + conta(s) + '</div><div class="t">' + ({ ok: 'corretos', atencao: 'precisam de atenção', problema: 'com problema' })[s] + '</div></button>').join('') + '</div>' +
    '<div class="barra"><input type="search" placeholder="Buscar por código, descrição, marca ou EAN" value="' + esc(filtro.busca) + '">' +
    '<select id="fam"><option value="">Todas as famílias</option>' + familias.map((f) => '<option' + (f === filtro.familia ? ' selected' : '') + '>' + esc(f) + '</option>').join('') + '</select>' +
    '<select id="ord">' + [['status', 'Problemas primeiro'], ['valor', 'Maior valor em estoque'], ['saidas', 'Mais vendidos'], ['codigo', 'Código']].map(([v, t]) => '<option value="' + v + '"' + (v === filtro.ordem ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>' +
    '<label class="marcar"><input type="checkbox" id="comsaldo"' + (filtro.saldo ? ' checked' : '') + '> Só com saldo</label></div><div class="grade"></div><button class="btn mais" hidden>Mostrar mais</button>'

  const desenhar = () => {
    const t = filtro.busca.toLowerCase()
    let ls = P.filter((p) => (!filtro.status || p.status === filtro.status) && (!filtro.familia || p.familia === filtro.familia) && (!filtro.saldo || p.saldo !== 0) &&
      (!t || [p.codigo, p.descricao, p.marca, p.ean].join(' ').toLowerCase().includes(t)))
    if (filtro.ordem === 'valor') ls = [...ls].sort((a, b) => b.valor - a.valor)
    if (filtro.ordem === 'saidas') ls = [...ls].sort((a, b) => b.saidas - a.saidas)
    if (filtro.ordem === 'codigo') ls = [...ls].sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt-BR', { numeric: true }))
    $('.grade', tela).innerHTML = ls.length ? ls.slice(0, filtro.limite).map(cartao).join('') : '<div class="vazia">Nenhum produto com estes filtros.</div>'
    const mais = $('.mais', tela); mais.hidden = ls.length <= filtro.limite; mais.textContent = 'Mostrar mais (' + (ls.length - filtro.limite) + ')'
  }
  tela.addEventListener('click', (e) => {
    const b = e.target.closest('[data-s]'); if (b) { filtro.status = filtro.status === b.dataset.s ? '' : b.dataset.s; filtro.limite = 60; tela.querySelectorAll('[data-s]').forEach((x) => x.setAttribute('aria-pressed', x.dataset.s === filtro.status)); desenhar() }
    if (e.target.closest('.mais')) { filtro.limite += 60; desenhar() }
  })
  $('input[type=search]', tela).addEventListener('input', (e) => { filtro.busca = e.target.value; filtro.limite = 60; desenhar() })
  $('#fam', tela).addEventListener('change', (e) => { filtro.familia = e.target.value; desenhar() })
  $('#ord', tela).addEventListener('change', (e) => { filtro.ordem = e.target.value; desenhar() })
  $('#comsaldo', tela).addEventListener('change', (e) => { filtro.saldo = e.target.checked; desenhar() })
  desenhar()
}

function foto(url, alt) {
  return url ? '<img loading="lazy" src="' + esc(url) + '" alt="' + esc(alt) + '" onerror="this.replaceWith(Object.assign(document.createElement(\'div\'),{className:\'sem\',innerHTML:\'Foto indisponível\'}))">' : '<div class="sem">' + ICONE_CAIXA + 'Sem foto na Omie</div>'
}
function cartao(p) {
  return '<a class="prod" href="#p/' + p.id + '"><div class="foto">' + foto(p.imagens[0], p.descricao) + '<span class="pilula ' + p.status + '">' + STATUS[p.status] + '</span></div>' +
    '<div class="corpo"><span class="cod">' + esc(p.codigo) + (p.inativo ? ' · inativo' : '') + '</span><span class="desc">' + esc(p.descricao) + '</span>' +
    '<div class="saldo"><b class="' + (p.saldo < 0 ? 'neg' : '') + '">' + q(p.saldo) + ' <small style="font-size:13px;font-weight:400">' + esc(p.unidade) + '</small></b><span>' + brl(p.valor) + '</span></div>' +
    '<div class="mini"><span class="tag ' + p.statusCadastro + '">Cadastro ' + (p.statusCadastro === 'ok' ? '✓' : '!') + '</span><span class="tag ' + p.statusUso + '">Uso ' + (p.statusUso === 'ok' ? '✓' : '!') + '</span></div></div></a>'
}

/* ------------------------------------------------------------- ficha */
function ficha(tela, p) {
  if (!p) { tela.innerHTML = '<a class="voltar" href="#produtos">← Todos os produtos</a><div class="vazia">Produto não encontrado.</div>'; return }
  const alertas = R.achados.filter((a) => a.prod === p.id).sort((a, b) => SEV[a.severidade] - SEV[b.severidade])
  const cad = alertas.filter((a) => a.grupo === 'cadastro'), uso = alertas.filter((a) => a.grupo === 'uso')
  const frase = { ok: 'Este produto está correto na Omie.', atencao: 'Este produto precisa de atenção.', problema: 'Este produto tem problema no estoque.' }[p.status]
  const linhaVeredito = (nome, st, ls) => '<div class="linha"><span class="tag ' + st + '">' + STATUS[st] + '</span><span><b style="display:inline;font-size:15px">' + nome + ':</b> ' + (ls.filter((a) => a.severidade !== 'info').length ? ls.filter((a) => a.severidade !== 'info').map((a) => esc(R.regras[a.regra].titulo.toLowerCase())).join(', ') : nome === 'Cadastro' ? 'bem alimentado' + (ls.length ? ' (' + ls.length + ' sugestão(ões))' : '') : 'movimentado do jeito certo' + (ls.length ? ' (' + ls.length + ' observação(ões))' : '')) + '</span></div>'

  const estoque = p.estoque.length ? p.estoque : p.locais.map((l) => ({ nomeLocal: l.nomeLocal, fisico: l.fisico, reservado: l.reservado, disponivel: l.fisico - l.reservado, minimo: l.minimo, cmc: l.cmc }))
  const fecha = p.locais.every((l) => Math.abs(l.diferenca) < 5e-4)
  const ini = p.locais.reduce((s, l) => s + l.saldoIni, 0)

  tela.innerHTML = '<a class="voltar" href="#produtos">← Todos os produtos</a>' +
    '<div class="ficha"><div class="galeria"><div class="principal">' + foto(p.imagens[0], p.descricao) + '</div>' +
    (p.imagens.length > 1 ? '<div class="miniaturas">' + p.imagens.map((u) => '<img src="' + esc(u) + '" alt="">').join('') + '</div>' : '') + '</div>' +
    '<div><span class="cod">' + esc(p.codigo) + (p.familia ? ' · ' + esc(p.familia) : '') + (p.marca ? ' · ' + esc(p.marca) : '') + '</span><h1>' + esc(p.descricao) + '</h1>' +
    (p.inativo ? '<span class="tag atencao">Inativo na Omie</span> ' : '') + (p.bloqueado ? '<span class="tag atencao">Bloqueado</span> ' : '') + (p.foraDoCadastro ? '<span class="tag problema">Não está na lista de produtos da Omie</span>' : '') +
    '<div class="veredito ' + p.status + '"><b>' + frase + '</b>' + linhaVeredito('Cadastro', p.statusCadastro, cad) + linhaVeredito('Uso do estoque', p.statusUso, uso) + '</div>' +
    '<div class="numeros"><div><small>Saldo</small><b class="' + (p.saldo < 0 ? 'neg' : '') + '">' + q(p.saldo) + ' ' + esc(p.unidade) + '</b></div><div><small>Custo médio (CMC)</small><b>' + brl(p.cmc) + '</b></div><div><small>Valor em estoque</small><b>' + brl(p.valor) + '</b></div><div><small>Preço de venda</small><b>' + brl(p.preco) + '</b></div></div></div></div>' +

    (alertas.length ? '<div class="cartao secao"><h2>O que corrigir (' + alertas.length + ')</h2><div class="corrigir">' + alertas.map((a) => '<div class="item ' + a.severidade + '"><div class="t">' + esc(R.regras[a.regra].titulo) + '</div><div class="d">' + esc(a.detalhe) + '</div><div class="r">' + esc(R.resolver[a.regra] ?? '') + '</div></div>').join('') + '</div></div>' : '') +

    cartaoGap(p) +
    '<div class="cartao secao"><h2>Estoque por local</h2><div class="rolagem"><table><tr><th>Local</th><th class="n">Físico</th><th class="n">Reservado</th><th class="n">Disponível</th><th class="n">Mínimo</th><th class="n">CMC</th>' + (p.estoque.length ? '<th class="n">Prev. entrada</th><th class="n">Prev. saída</th><th>Última compra</th>' : '') + '</tr>' +
    estoque.map((e) => '<tr><td>' + esc(e.nomeLocal) + '</td><td class="n">' + q(e.fisico) + '</td><td class="n">' + q(e.reservado) + '</td><td class="n ' + (e.disponivel < 0 ? 'neg' : '') + '">' + q(e.disponivel) + '</td><td class="n">' + q(e.minimo) + '</td><td class="n">' + brl(e.cmc) + '</td>' +
      (p.estoque.length ? '<td class="n">' + q(e.previsaoEntrada) + '</td><td class="n">' + q(e.previsaoSaida) + '</td><td>' + (e.ultimaCompra ? dt(e.ultimaCompra) + ' · ' + brl(e.precoUltimaCompra) : '—') + '</td>' : '') + '</tr>').join('') + '</table></div></div>' +

    '<div class="cartao secao"><h2>Movimento de ' + dt(R.meta.de) + ' a ' + dt(R.meta.ate) + '</h2><div class="conta"><div class="v"><small>Saldo inicial</small>' + q(ini) + '</div>+<div class="v"><small>Entradas</small><span class="E">' + q(p.entradas) + '</span></div>−<div class="v"><small>Saídas</small><span class="S">' + q(p.saidas) + '</span></div>=<div class="v"><small>Calculado</small>' + q(ini + p.entradas - p.saidas) + '</div>' +
    '<span class="tag ' + (fecha ? 'ok' : 'problema') + '" style="font-size:13px">' + (fecha ? '✓ bate com o saldo da Omie' : '✗ a Omie mostra ' + q(p.saldo)) + '</span></div>' + kardex(p) + '</div>' +

    '<div class="cartao secao"><h2>Cadastro na Omie</h2>' + cadastro(p) + '</div>'

  tela.querySelectorAll('.miniaturas img').forEach((img) => img.addEventListener('click', () => { $('.principal', tela).innerHTML = foto(img.src, p.descricao) }))
}

function kardex(p) {
  const movs = R.movimentos.filter((m) => m.prod === p.id)
  if (!movs.length) return '<p class="sub" style="margin:16px 0 0">Nenhuma movimentação no período.</p>'
  const multi = new Set(movs.map((m) => m.local)).size > 1
  return '<details' + (movs.length <= 30 ? ' open' : '') + '><summary>' + movs.length + ' movimentações</summary><div class="rolagem"><table><tr><th>Data</th>' + (multi ? '<th>Local</th>' : '') + '<th>Operação</th><th>Documento</th><th class="n">Entrada</th><th class="n">Saída</th><th class="n">Saldo</th><th class="n">CMC</th></tr>' +
    movs.slice().reverse().map((m) => '<tr><td>' + dt(m.data) + '</td>' + (multi ? '<td>' + esc(nomeLocal(m.local)) + '</td>' : '') + '<td>' + esc(m.ajuste ? (AJUSTE[m.ajuste] ?? 'Ajuste ' + m.ajuste) : R.operacoes[m.operacao] ?? m.origem ?? m.operacao) + (m.cancelamento ? ' (cancelamento)' : '') + '</td><td>' + esc(m.doc) + '</td><td class="n E">' + (m.dir === 'E' ? q(m.qtde) : '') + '</td><td class="n S">' + (m.dir === 'S' ? q(m.qtde) : '') + '</td><td class="n">' + (m.saldo == null ? '—' : q(m.saldo)) + '</td><td class="n">' + brl(m.cmc) + '</td></tr>').join('') + '</table></div></details>'
}

/* Campos com o nome que aparecem na tela de produto da Omie. */
const CAMPOS = [
  ['codigo', 'Código'], ['descricao', 'Descrição'], ['unidade', 'Unidade'], ['ncm', 'NCM'], ['ean', 'Código EAN (GTIN)'],
  ['tipoItem', 'Tipo do item', (v) => v ? v + ' · ' + (TIPO_ITEM[v] ?? '') : ''], ['descricao_familia', 'Família'], ['marca', 'Marca'], ['modelo', 'Modelo'],
  ['valor_unitario', 'Valor unitário', (v) => v ? brl(v) : ''], ['peso_liq', 'Peso líquido (kg)'], ['peso_bruto', 'Peso bruto (kg)'],
  ['altura', 'Altura'], ['largura', 'Largura'], ['profundidade', 'Profundidade'], ['lead_time', 'Lead time (dias)'], ['dias_garantia', 'Dias de garantia'],
  ['origem_mercadoria', 'Origem da mercadoria', null, (c) => c.recomendacoes_fiscais?.origem_mercadoria], ['id_cest', 'CEST', null, (c) => c.recomendacoes_fiscais?.id_cest],
  ['inativo', 'Inativo', (v) => v === 'S' ? 'Sim' : v === 'N' ? 'Não' : v], ['bloqueado', 'Bloqueado', (v) => v === 'S' ? 'Sim' : v === 'N' ? 'Não' : v],
  ['codigo_produto', 'Código interno Omie'], ['codigo_produto_integracao', 'Código de integração'],
  ['dInc', 'Incluído em', null, (c) => c.info ? c.info.dInc + ' ' + (c.info.hInc ?? '') + ' · ' + (c.info.uInc ?? '') : ''],
  ['dAlt', 'Alterado em', null, (c) => c.info ? c.info.dAlt + ' ' + (c.info.hAlt ?? '') + ' · ' + (c.info.uAlt ?? '') : ''],
  ['descr_detalhada', 'Descrição detalhada'], ['obs_internas', 'Observações internas'],
]
const OBRIGATORIOS = new Set(['ncm', 'tipoItem', 'valor_unitario', 'unidade', 'descricao'])
function cadastro(p) {
  const c = p.cadastro
  if (!c) return '<p class="sub">Este produto aparece em movimentações, mas não veio na lista de produtos da Omie.</p>'
  const campos = CAMPOS.map(([k, rot, fmt, ler]) => {
    const bruto = ler ? ler(c) : c[k]
    const v = fmt ? fmt(bruto) : bruto
    const vazio = v == null || v === '' || v === 0
    return '<div class="campo"><small>' + rot + '</small>' + (vazio ? '<span class="vazio">' + (OBRIGATORIOS.has(k) ? 'não preenchido' : '—') + '</span>' : esc(v)) + '</div>'
  }).join('')
  return '<div class="campos">' + campos + '</div><details><summary>Todos os campos recebidos da Omie</summary><div class="campos" style="margin-top:10px">' +
    achatar(c).map(([k, v]) => '<div class="campo"><small>' + esc(k) + '</small>' + (v === '' ? '<span class="vazio">vazio</span>' : esc(v)) + '</div>').join('') + '</div></details>'
}
function achatar(o, prefixo = '') {
  return Object.entries(o ?? {}).flatMap(([k, v]) => v && typeof v === 'object' ? achatar(v, prefixo + k + (Array.isArray(o) ? '' : '.')) : [[prefixo + k, v ?? '']])
}

/* ------------------------------------------------------------ raio-x */
function raioX(tela) {
  const C = R.conciliacao, I = R.indicadores, G = R.gap
  const P = C.ponte
  const soma = (f) => P.filter(f).reduce((s, p) => s + p.rs, 0)
  const entDoc = soma((p) => p.lado === 'E' && p.documentado), saiDoc = soma((p) => p.lado === 'S' && p.documentado)
  const entSem = soma((p) => p.lado === 'E' && !p.documentado), saiSem = soma((p) => p.lado === 'S' && !p.documentado)
  const calculado = I.valorInicial + entDoc + entSem - saiDoc - saiSem
  const efeito = I.valorFinal - calculado
  const pct = (a, b) => b ? Math.round(1000 * a / b) / 10 : 100
  const maxBar = Math.max(I.valorInicial, I.valorFinal, ...P.map((p) => p.rs))
  const barra = (rs, cor) => '<div style="height:10px;background:var(--linha);border-radius:5px"><div style="height:100%;width:' + Math.max(0.5, 100 * Math.abs(rs) / maxBar).toFixed(1) + '%;background:' + cor + ';border-radius:5px"></div></div>'
  const linhaPonte = (titulo, rs, cor, sinal, extra) => '<tr><td style="width:38%">' + titulo + (extra ? '<div class="cod">' + extra + '</div>' : '') + '</td><td class="n" style="width:16%"><b>' + sinal + brl(Math.abs(rs)) + '</b></td><td>' + barra(rs, cor) + '</td></tr>'

  // Onde agir primeiro: do maior impacto para o menor, montado pelos dados.
  const acoes = []
  const uso = (k) => C.usos.find((u) => u.uso === k)
  const semObs = uso('sem_obs'), invent = uso('inventario')
  if (G.faltaRs > 0) acoes.push(['Inventário corrige o estoque sem dizer por quê', brl(G.faltaRs) + ' tirados e ' + brl(G.sobraRs) + ' colocados por ajuste em 12 meses; ' + q(G.semObs) + ' de ' + q(G.ajustes) + ' ajustes sem observação. Toda falta precisa de causa (garantia, uso, perda, erro) e de quem aprovou.', '#gap'])
  const rec = G.porGrupo.find((g) => g.grupo === 'recondicionado')
  if (rec && rec.gapRs < 0) acoes.push(['Recondicionados somem entre a produção e a venda', brl(-rec.gapRs) + ' líquidos cortados pelo inventário em ' + q(rec.produtos) + ' produtos. Conferir se cada OP concluída tem a peça pronta na prateleira e se troca/garantia gera documento.', '#gap'])
  const gar = uso('garantia')
  if (gar) acoes.push(['Garantia sai sem documento', q(gar.saiuUn) + ' peças (' + brl(gar.saiuRs) + ') baixadas por ajuste "SAI/OPS" (que na Omie é consumo de produção). Criar OS ou pedido de garantia para cada troca: hoje o custo de garantia não aparece em lugar nenhum.', '#raiox-usos'])
  const servicos = (G.negativos.find((n) => n.causa === 'servico') || {}).n
  if (servicos) acoes.push(['Serviços cadastrados como produto', q(servicos) + ' itens (mão de obra, deslocamento KM, "peças" genéricas) baixados pela OS como estoque, com saldo negativo em milhares. Migrar para Serviços e inativar.', '#gap'])
  const outrosUsos = ['uso_interno', 'baixa_os', 'venda'].map(uso).filter(Boolean)
  if (outrosUsos.length) acoes.push(['Uso interno, peça de OS e venda baixados por ajuste', outrosUsos.map((u) => u.titulo.toLowerCase() + ': ' + q(u.saiuUn) + ' un').join('; ') + '. Cada um tem documento próprio (OS, pedido) ou deveria ter centro de custo.', '#raiox-usos'])
  const div = C.tipos.reduce((s, t) => s + t.divergentes, 0)
  if (div) acoes.push(['Documentos que não mexeram no estoque como deveriam', q(div) + ' itens: ' + C.tipos.filter((t) => t.divergentes).map((t) => t.titulo.split(' (')[0].toLowerCase() + ' ' + q(t.divergentes)).join(', ') + '.', '#raiox-docs'])
  const tipo99 = R.achados.filter((a) => a.regra === 'cad_tipo_outras').length
  if (tipo99) acoes.push(['Cadastro: tipo do item errado', q(tipo99) + ' peças que movimentam estoque estão como "99 – Outras" em vez de "00 – Revenda".', '#produtos'])

  tela.innerHTML = '<h1>Raio-X do estoque</h1><p class="sub">Tudo o que entrou e saiu de ' + dt(R.meta.de) + ' a ' + dt(R.meta.ate) + ', conferido documento por documento.</p>' +
    '<div class="kpis"><div><small>Estoque no início</small><b>' + brl(I.valorInicial) + '</b></div><div><small>Estoque hoje</small><b>' + brl(I.valorFinal) + '</b></div>' +
    '<div><small>Entrou/saiu com documento</small><b><span class="E">' + brlC(entDoc) + '</span> / <span class="S">' + brlC(saiDoc) + '</span></b></div>' +
    '<div><small>Entrou/saiu sem documento</small><b><span class="E">' + brlC(entSem) + '</span> / <span class="neg">' + brlC(saiSem) + '</span></b></div></div>' +

    '<div class="cartao" style="font-size:16px;line-height:1.65"><b>Resumo.</b> Os documentos da Omie estão movimentando o estoque corretamente: ' +
    C.tipos.map((t) => t.titulo.split(' (')[0].toLowerCase() + ' ' + pct(t.ok, t.itens) + '%').join(', ') + ' dos itens batem. ' +
    '<b>O problema está no que não tem documento:</b> ' + brl(saiSem) + ' saíram e ' + brl(entSem) + ' entraram só por ajuste, ' +
    (saiSem > entSem ? 'uma perda líquida de <b class="neg">' + brl(saiSem - entSem) + '</b>.' : 'um ganho líquido de <b class="E">' + brl(entSem - saiSem) + '</b>.') + '</div>' +

    (acoes.length ? '<div class="cartao secao"><h2>Onde agir primeiro</h2><div class="corrigir">' + acoes.map((a, i) => '<a class="item ' + (i < 3 ? 'critico' : 'atencao') + '" href="' + a[2] + '" style="text-decoration:none;display:block"><div class="t">' + (i + 1) + '. ' + esc(a[0]) + '</div><div class="d" style="margin:2px 0 0">' + esc(a[1]) + '</div></a>').join('') + '</div></div>' : '') +

    '<div class="cartao secao"><h2>Do estoque inicial ao estoque de hoje</h2><div class="rolagem"><table>' +
    linhaPonte('<b>Estoque no início</b>', I.valorInicial, 'var(--navy)', '') +
    P.filter((p) => p.lado === 'E').map((p) => linhaPonte('+ ' + esc(p.titulo) + (p.documentado ? '' : ' <span class="tag atencao">sem documento</span>'), p.rs, p.documentado ? 'var(--ok)' : 'var(--aten)', '+', q(p.un) + ' un · ' + q(p.n) + ' lançamentos')).join('') +
    P.filter((p) => p.lado === 'S').map((p) => linhaPonte('− ' + esc(p.titulo) + (p.documentado ? '' : ' <span class="tag problema">sem documento</span>'), p.rs, p.documentado ? 'var(--laranja)' : 'var(--prob)', '−', q(p.un) + ' un · ' + q(p.n) + ' lançamentos')).join('') +
    linhaPonte('± Efeito do custo médio', efeito, 'var(--suave)', efeito < 0 ? '−' : '+', 'o custo médio das peças mudou durante o ano (compras mais caras/baratas, ajustes de CMC)') +
    linhaPonte('<b>Estoque hoje</b>', I.valorFinal, 'var(--navy)', '') + '</table></div></div>' +

    '<div class="cartao secao" id="raiox-docs"><h2>Documento × estoque</h2><p class="sub" style="margin-top:-6px">Cada documento conferido contra o movimento que ele gerou.</p><div class="rolagem"><table><tr><th>Documento</th><th class="n">Itens conferidos</th><th class="n">Batem</th><th class="n">Divergentes</th><th>O que se espera</th></tr>' +
    C.tipos.map((t) => '<tr><td><b>' + esc(t.titulo) + '</b></td><td class="n">' + q(t.itens) + '</td><td class="n E">' + pct(t.ok, t.itens) + '%</td><td class="n ' + (t.divergentes ? 'neg' : '') + '">' + q(t.divergentes) + '</td><td class="cod" style="max-width:420px">' + esc(t.explica) + (t.neutros ? ' (' + q(t.neutros) + ' itens são remessa, OS aberta ou material de consumo e não contam como erro.)' : '') + '</td></tr>').join('') + '</table></div>' +
    (C.divergencias.length ? '<details><summary>Ver os ' + q(C.divergencias.length) + ' itens divergentes</summary><div class="rolagem"><table style="margin-top:8px"><tr><th>Data</th><th>Documento</th><th>Produto</th><th class="n">No documento</th><th class="n">No estoque</th><th>Situação</th></tr>' +
      C.divergencias.map((d) => '<tr class="ir" data-p="' + d.prod + '" style="cursor:pointer"><td>' + dt(d.data) + '</td><td>' + esc(d.doc) + '</td><td>' + esc(nomeProd(d.prod)) + '</td><td class="n">' + q(d.qtdDoc) + '</td><td class="n">' + q(d.qtdMov) + '</td><td>' + esc(C.situacoes[d.situacao] || d.situacao) + '</td></tr>').join('') + '</table></div></details>' : '') + '</div>' +

    '<div class="cartao secao" id="raiox-usos"><h2>Para que os ajustes foram usados</h2><p class="sub" style="margin-top:-6px">Lido da observação de cada ajuste. Transferência entre locais não entra.</p><div class="corrigir">' +
    C.usos.map((u) => '<details class="item ' + (['garantia', 'venda', 'baixa_os', 'sem_obs'].includes(u.uso) ? 'critico' : ['inventario', 'uso_interno', 'compra', 'producao'].includes(u.uso) ? 'atencao' : 'info') + '"><summary style="margin:0;color:inherit"><span class="t">' + esc(u.titulo) + '</span> — ' + q(u.n) + ' ajustes · saiu ' + q(u.saiuUn) + ' un (' + brl(u.saiuRs) + ') · entrou ' + q(u.entrouUn) + ' un (' + brl(u.entrouRs) + ')</summary><div class="d">' + esc(u.explica) + '</div>' +
      '<div class="rolagem"><table>' + u.exemplos.map((x) => '<tr class="ir" data-p="' + x.prod + '" style="cursor:pointer"><td>' + dt(x.data) + '</td><td>' + esc(x.produto) + '</td><td class="n ' + (x.qtde < 0 ? 'neg' : 'E') + '">' + (x.qtde > 0 ? '+' : '') + q(x.qtde) + '</td><td class="cod">' + esc(x.obs || '—') + '</td></tr>').join('') + '</table></div>' + (u.n > u.exemplos.length ? '<div class="cod">Mostrando ' + u.exemplos.length + ' de ' + q(u.n) + '.</div>' : '') + '</details>').join('') + '</div></div>'

  tela.addEventListener('click', (e) => { const tr = e.target.closest('tr[data-p]'); if (tr) location.hash = 'p/' + tr.dataset.p })
  // Links internos (#raiox-docs, #raiox-usos) levam à seção, não ao topo.
  const alvo = location.hash.slice(1)
  if (alvo.startsWith('raiox-')) setTimeout(() => { const el = document.getElementById(alvo); if (el) { el.scrollIntoView(); const d = el.querySelector('details'); if (d) d.open = true } }, 0)
}
const brlC = (n) => { const v = Math.abs(n); return v >= 1e6 ? 'R$ ' + q(n / 1e6, 2) + ' mi' : v >= 1e3 ? 'R$ ' + q(n / 1e3, 0) + ' mil' : brl(n) }

/* --------------------------------------------------------------- gap */
const GRUPO = {
  recondicionado: ['Recondicionados (produção)', 'A ordem de produção soma a peça no estoque. Se a OP é encerrada sem a peça existir, ou a peça sai em garantia, troca ou empréstimo sem documento, só a contagem descobre.'],
  revenda: ['Revenda (compra)', 'Peça vendida ou usada em OS sem lançamento, compra recebida com quantidade diferente da real, ou perda/quebra sem baixa.'],
  servico: ['Serviços cadastrados como produto', 'Não é peça: é mão de obra/deslocamento cadastrado como produto.'],
}
const CAUSA_TXT = {
  servico: ['Serviço cadastrado como produto', 'Mão de obra, deslocamento e "peças" genéricas cadastradas como produto. A OS baixa e nada entra. Não é perda de peça: é cadastro errado.'],
  local_errado: ['Estoque no local errado', 'O produto tem saldo, mas em outro local (Montagem, Faturamento mensal, Socorro). Faltou transferir antes de vender ou consumir.'],
  sem_entrada: ['Saiu sem nunca ter entrado', 'Nenhuma compra ou produção registrada no período: a compra não foi lançada ou a peça nunca entrou pelo sistema.'],
  saiu_mais: ['Saiu mais do que entrou', 'Teve compra ou produção, mas saiu mais do que entrou.'],
  herdado: ['Já vinha negativo', 'Estava negativo antes do período e não foi corrigido.'],
}
const miniFoto = (p) => p && p.imagens[0] ? '<img src="' + esc(p.imagens[0]) + '" alt="" loading="lazy" style="width:40px;height:40px;object-fit:contain;background:#fff;border-radius:6px;border:1px solid var(--linha)">' : '<span style="display:inline-block;width:40px;height:40px;border-radius:6px;background:var(--foto)"></span>'
const nomeProd = (id) => { const p = porId.get(String(id)); return p ? p.codigo + ' · ' + p.descricao : String(id) }

function gapTela(tela) {
  const G = R.gap
  const liq = G.sobraRs - G.faltaRs
  const grupos = G.porGrupo.slice().sort((a, b) => a.gapRs - b.gapRs)
  tela.innerHTML = '<h1>Onde está o gap</h1><p class="sub">O que o inventário teve de corrigir de ' + dt(R.meta.de) + ' a ' + dt(R.meta.ate) + ': a diferença entre o que o sistema dizia e o que estava na prateleira.</p>' +
    '<div class="cartao" style="font-size:17px;line-height:1.6;margin-bottom:20px">O inventário <b class="neg">tirou ' + brl(G.faltaRs) + '</b> e <b class="E">colocou ' + brl(G.sobraRs) + '</b>. ' +
    (liq < 0 ? 'O estoque do sistema estava <b class="neg">' + brl(-liq) + ' acima do real</b>.' : 'O estoque real estava <b class="E">' + brl(liq) + ' acima do sistema</b>.') +
    ' Foram ' + q(G.ajustes) + ' ajustes de inventário/perda, <b>' + q(G.semObs) + ' sem nenhuma observação</b> (' + Math.round(100 * G.semObs / Math.max(G.ajustes, 1)) + '%).</div>' +
    '<div class="cartao"><h2>Onde se concentra</h2><div class="rolagem"><table><tr><th>Grupo</th><th class="n">Produtos ajustados</th><th class="n">Faltou</th><th class="n">Sobrou</th><th class="n">Líquido</th></tr>' +
    grupos.map((g) => '<tr><td><b>' + esc((GRUPO[g.grupo] || [g.grupo])[0]) + '</b><div class="cod" style="max-width:520px">' + esc((GRUPO[g.grupo] || ['', ''])[1]) + '</div></td><td class="n">' + q(g.produtos) + '</td><td class="n neg">' + brl(g.faltaRs) + '</td><td class="n E">' + brl(g.sobraRs) + '</td><td class="n ' + (g.gapRs < 0 ? 'neg' : 'E') + '"><b>' + brl(g.gapRs) + '</b></td></tr>').join('') + '</table></div></div>' +
    '<div class="cartao secao"><h2>Mês a mês</h2><div id="graf-gap"></div></div>' +
    '<div class="cartao secao"><h2>Onde mais faltou</h2><div class="barra" id="f-grupo">' + [['', 'Todos'], ['recondicionado', 'Recondicionados'], ['revenda', 'Revenda']].map(([v, t], i) => '<button class="btn" data-g="' + v + '" aria-pressed="' + (i === 0) + '">' + t + '</button>').join('') + '</div><div id="lista-falta"></div></div>' +
    '<div class="cartao secao"><h2>Onde mais sobrou</h2><div id="lista-sobra"></div></div>' +
    '<div class="cartao secao"><h2>Estoque negativo</h2><p class="sub" style="margin-top:-6px">Por que cada produto ficou negativo.</p><div class="corrigir">' +
    G.negativos.map((n) => '<details class="item ' + (n.causa === 'servico' ? 'info' : n.causa === 'local_errado' ? 'atencao' : 'critico') + '"><summary style="margin:0;color:inherit"><span class="t">' + esc(CAUSA_TXT[n.causa][0]) + '</span> — ' + q(n.n) + ' item(ns), ' + q(n.un) + ' un, ' + brl(n.rs) + '</summary><div class="d">' + esc(CAUSA_TXT[n.causa][1]) + '</div>' +
      '<table>' + n.itens.slice(0, 40).map((i) => '<tr class="ir" data-p="' + i.prod + '" style="cursor:pointer"><td>' + esc(nomeProd(i.prod)) + '</td><td>' + esc(nomeLocal(i.local)) + '</td><td class="n neg">' + q(i.saldo) + '</td><td class="n">' + brl(i.rs) + '</td></tr>').join('') + '</table>' + (n.itens.length > 40 ? '<div class="cod">… e mais ' + (n.itens.length - 40) + '</div>' : '') + '</details>').join('') + '</div></div>'

  grafico($('#graf-gap', tela), G.porMes, [['falta', 'Faltou (saiu por ajuste)', 'var(--prob)'], ['sobra', 'Sobrou (entrou por ajuste)', 'var(--ok)']])
  const tabelaGap = (lista) => lista.length ? '<div class="rolagem"><table><tr><th></th><th>Produto</th><th class="n">Início</th><th class="n">Entrou por documento</th><th class="n">Saiu por documento</th><th class="n">Deveria ter</th><th class="n">Contagem deixou</th><th class="n">Ajustes</th><th class="n">Inventário</th></tr>' +
    lista.map((g) => { const p = porId.get(String(g.prod)); return '<tr class="ir" data-p="' + g.prod + '" style="cursor:pointer"><td>' + miniFoto(p) + '</td><td>' + esc(nomeProd(g.prod)) + '</td><td class="n">' + q(g.ini) + '</td><td class="n E">' + q(g.entrouDoc) + '</td><td class="n S">' + q(g.saiuDoc) + '</td><td class="n">' + q(g.esperado) + '</td><td class="n">' + q(g.fim) + '</td><td class="n">' + q(g.ajustes) + '</td><td class="n ' + (g.gapRs < 0 ? 'neg' : 'E') + '"><b>' + (g.gapUn > 0 ? '+' : '') + q(g.gapUn) + ' un · ' + brl(g.gapRs) + '</b></td></tr>' }).join('') + '</table></div>' : '<p class="vazia">Nada.</p>'
  const desenhar = (grupo) => {
    const lista = G.produtos.filter((g) => g.gapRs < 0 && (!grupo || g.grupo === grupo))
    $('#lista-falta', tela).innerHTML = tabelaGap(lista.slice(0, 30)) + (lista.length > 30 ? '<div class="cod" style="margin-top:8px">Mostrando 30 de ' + lista.length + '.</div>' : '')
  }
  desenhar('')
  $('#lista-sobra', tela).innerHTML = tabelaGap(G.produtos.filter((g) => g.gapRs > 0).sort((a, b) => b.gapRs - a.gapRs).slice(0, 15))
  tela.addEventListener('click', (e) => {
    const b = e.target.closest('[data-g]'); if (b) { tela.querySelectorAll('[data-g]').forEach((x) => x.setAttribute('aria-pressed', x === b)); desenhar(b.dataset.g); return }
    const tr = e.target.closest('tr[data-p]'); if (tr) location.hash = 'p/' + tr.dataset.p
  })
}

/* Na ficha: o que os documentos explicam e o que o inventário corrigiu. */
function cartaoGap(p) {
  const f = p.fluxo
  if (!f) return ''
  const g = p.gap
  const negs = p.locais.filter((l) => l.causaNegativo)
  const linha = (rot, v, cls) => v ? '<tr><td>' + rot + '</td><td class="n ' + (cls || '') + '">' + q(v) + '</td></tr>' : ''
  const ini = p.locais.reduce((s, l) => s + l.saldoIni, 0)
  const entrou = f.compra + f.producao + f.devolucao + f.outrasEnt, saiu = f.venda + f.os + f.consumo + f.outrasSai
  const esperado = ini + entrou - saiu
  return '<div class="cartao secao"><h2>De onde vem o saldo</h2>' +
    (negs.length ? negs.map((l) => '<div class="item ' + (l.causaNegativo === 'servico' ? 'info' : 'critico') + '" style="margin-bottom:10px"><div class="t">Negativo em ' + esc(nomeLocal(l.local)) + ': ' + esc(CAUSA_TXT[l.causaNegativo][0]) + '</div><div class="d" style="margin:0">' + esc(CAUSA_TXT[l.causaNegativo][1]) + '</div></div>').join('') : '') +
    '<div class="conta"><div class="v"><small>Início</small>' + q(ini) + '</div>+<div class="v"><small>Entrou por documento</small><span class="E">' + q(entrou) + '</span></div>−<div class="v"><small>Saiu por documento</small><span class="S">' + q(saiu) + '</span></div>=<div class="v"><small>Deveria ter</small>' + q(esperado) + '</div>' +
    (g ? '<div class="v"><small>Inventário corrigiu</small><span class="' + (g.gapUn < 0 ? 'neg' : 'E') + '">' + (g.gapUn > 0 ? '+' : '') + q(g.gapUn) + ' · ' + brl(g.gapRs) + '</span></div>' : '') +
    '<div class="v"><small>Saldo hoje</small>' + q(p.saldo) + '</div></div>' +
    (g ? '<p class="sub" style="margin:12px 0 0">' + (g.gapUn < 0 ? 'Na contagem havia <b>' + q(-g.gapUn) + ' a menos</b> do que os documentos explicam: saíram sem documento, ou entraram no sistema sem existir.' : 'Na contagem havia <b>' + q(g.gapUn) + ' a mais</b>: entraram sem documento (compra ou devolução não lançada).') + ' Foram ' + q(g.ajustes) + ' ajuste(s) de inventário.</p>' : '') +
    '<details><summary>Detalhe dos movimentos</summary><table style="max-width:420px;margin-top:8px">' +
    linha('Compra', f.compra, 'E') + linha('Produção (OP)', f.producao, 'E') + linha('Devolução / cancelamento', f.devolucao, 'E') + linha('Outras entradas', f.outrasEnt, 'E') +
    linha('Venda', f.venda, 'S') + linha('Ordem de serviço', f.os, 'S') + linha('Consumo em produção / garantia', f.consumo, 'S') + linha('Outras saídas', f.outrasSai, 'S') +
    linha('Transferência recebida', f.transfEnt) + linha('Transferência enviada', f.transfSai) +
    linha('Inventário: sobrou', f.invEnt, 'E') + linha('Inventário: faltou', f.invSai, 'neg') + '</table></details></div>'
}

/* ---------------------------------------------------------- operação */
function operacao(tela) {
  const I = R.indicadores
  const semProduto = R.achados.filter((a) => a.prod == null).sort((a, b) => SEV[a.severidade] - SEV[b.severidade])
  tela.innerHTML = '<h1>Operação</h1><p class="sub">Tudo que entrou e saiu do estoque de ' + dt(R.meta.de) + ' a ' + dt(R.meta.ate) + '.</p>' +
    '<div class="kpis"><div><small>Valor em estoque hoje</small><b>' + brl(I.valorFinal) + '</b></div><div><small>Entrou</small><b class="E">' + brl(I.valorEntradas) + '</b></div><div><small>Saiu</small><b class="S">' + brl(I.valorSaidas) + '</b></div><div><small>Parado (sem saída)</small><b>' + brl(I.valorParado) + '</b></div></div>' +
    '<div class="cartao"><h2>Entradas e saídas por mês</h2><div id="graf"></div></div>' +
    (I.ajustes.length ? '<div class="cartao secao"><h2>Ajustes de estoque</h2><p class="sub" style="margin-top:-6px">Transferência entre locais e produção são processo normal. Inventário e perda em excesso mostram que compra, venda ou OS não estão movimentando o estoque.</p><table><tr><th>Tipo</th><th class="n">Lançamentos</th><th class="n">Unidades</th><th class="n">Valor</th></tr>' + I.ajustes.map((a) => '<tr><td>' + esc(AJUSTE[a.chave] ?? a.chave) + '</td><td class="n">' + q(a.n) + '</td><td class="n">' + q(a.qtde) + '</td><td class="n">' + brl(a.valor) + '</td></tr>').join('') + '</table></div>' : '') +
    '<div class="cartao secao"><h2>Por tipo de operação</h2><table><tr><th>Operação</th><th class="n">Lançamentos</th><th class="n">Entrou (un)</th><th class="n">Saiu (un)</th><th class="n">Valor</th></tr>' + I.porOperacao.map((o) => '<tr><td>' + esc(o.nome) + '</td><td class="n">' + q(o.n) + '</td><td class="n E">' + q(o.ent) + '</td><td class="n S">' + q(o.sai) + '</td><td class="n">' + brl(o.valor) + '</td></tr>').join('') + '</table></div>' +
    (semProduto.length ? '<div class="cartao secao"><h2>Documentos com problema (' + semProduto.length + ')</h2><div class="corrigir">' + semProduto.map((a) => '<div class="item ' + a.severidade + '"><div class="t">' + esc(R.regras[a.regra].titulo) + '</div><div class="d">' + esc(a.detalhe) + '</div>' + (R.resolver[a.regra] ? '<div class="r">' + esc(R.resolver[a.regra]) + '</div>' : '') + '</div>').join('') + '</div></div>' : '')
  grafico($('#graf', tela), I.porMes)
}
/** Barras duplas por mês. series: [[campo, rótulo, cor], [campo, rótulo, cor]]. */
function grafico(el, dados, series = [['valEnt', 'Entrou', 'var(--ok)'], ['valSai', 'Saiu', 'var(--laranja)']]) {
  if (!dados.length) { el.innerHTML = '<p class="vazia">Sem movimentações.</p>'; return }
  const [[ka, ra, ca], [kb, rb, cb]] = series
  const L = 900, A = 240, m = { t: 10, r: 10, b: 28, l: 70 }
  const max = Math.max(1, ...dados.flatMap((d) => [d[ka], d[kb]]))
  const w = (L - m.l - m.r) / dados.length, bw = Math.min(24, w / 2 - 3), y = (v) => m.t + (A - m.t - m.b) * (1 - v / max)
  const curto = (v) => v >= 1e6 ? q(v / 1e6, 1) + ' mi' : v >= 1e3 ? q(v / 1e3, 0) + ' mil' : q(v, 0)
  let s = ''
  for (let i = 0; i <= 4; i++) { const v = max * i / 4; s += '<line x1="' + m.l + '" x2="' + (L - m.r) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="var(--linha)"/><text x="' + (m.l - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">R$ ' + curto(v) + '</text>' }
  dados.forEach((d, i) => { const cx = m.l + w * i + w / 2
    s += '<rect x="' + (cx - bw - 1) + '" y="' + y(d[ka]) + '" width="' + bw + '" height="' + (A - m.b - y(d[ka])) + '" rx="3" fill="' + ca + '"><title>' + ra + ' ' + brl(d[ka]) + '</title></rect><rect x="' + (cx + 1) + '" y="' + y(d[kb]) + '" width="' + bw + '" height="' + (A - m.b - y(d[kb])) + '" rx="3" fill="' + cb + '"><title>' + rb + ' ' + brl(d[kb]) + '</title></rect><text x="' + cx + '" y="' + (A - 9) + '" text-anchor="middle">' + d.mes.slice(5) + '/' + d.mes.slice(2, 4) + '</text>' })
  const leg = (r, c) => '<span><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:' + c + '"></span> ' + r + '</span>'
  el.innerHTML = '<div style="display:flex;gap:16px;font-size:13px;color:var(--suave);margin-bottom:6px">' + leg(ra, ca) + leg(rb, cb) + '</div><svg viewBox="0 0 ' + L + ' ' + A + '" width="100%">' + s + '</svg>'
}

rotear()
`
