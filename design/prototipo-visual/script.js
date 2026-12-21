/* Protótipo do visual: tudo aqui é exemplo e vive só nesta página. */
const $ = (s, r = document) => r.querySelector(s)
const $$ = (s, r = document) => [...r.querySelectorAll(s)]
const ic = (n, c = '') => `<svg class="i ${c}" viewBox="0 0 24 24" aria-hidden="true">${ICONES[n]}</svg>`
const placa = (p) => `<span class="placa">${p}</span>`
const limpo = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const doisDig = (n) => String(n).padStart(2, '0')
const cron = (s) => `${doisDig(Math.floor(s / 60))}:${doisDig(s % 60)}`
const inicio = Date.now()
const espera = () => 14 * 60 + 32 + Math.floor((Date.now() - inicio) / 1000)
let limpar = () => {}

function recado(t) {
  const r = $('#recado')
  r.textContent = t
  r.classList.add('ve')
  clearTimeout(recado.t)
  recado.t = setTimeout(() => r.classList.remove('ve'), 2600)
}

/* ── dados de exemplo ── */
const ESTADOS = {
  diag: ['Em diagnóstico', '#7f98bb'],
  serv: ['Em serviço', '#ffffff'],
  peca: ['Esperando peça', '#00a8e8'],
  pronto: ['Prontos para sair', '#35c79a'],
}
const PATIO = [
  ['BRA2E19', 'Scania R 450', 'serv', 1], ['FTK8C31', 'Volvo FH 540', 'serv'], ['GHJ4D07', 'Axor 2544', 'serv', 1], ['QRS1A55', 'VW Constellation', 'serv'],
  ['EXP7B20', 'Iveco Hi-Way', 'serv'], ['DTM3F88', 'Carreta Randon', 'serv'], ['LWN9G14', 'Volvo VM 270', 'serv'],
  ['PNX6H42', 'Actros 2651', 'peca', 1], ['RUV0J73', 'DAF XF', 'peca'], ['OKB5C16', 'Scania P 360', 'peca'],
  ['SJD2K90', 'Volvo FM 370', 'diag'], ['CVT8L05', 'Carreta Facchini', 'diag'], ['MBA4M61', 'Atego 2430', 'diag'], ['HYU1N37', 'VW Delivery', 'diag'],
  ['ZEF3P29', 'Scania G 420', 'pronto'], ['WKL7Q84', 'Bitrem Librelato', 'pronto'],
]
const estado = { despachado: null, chamado: 'a', papo: 0, numero: 'todos', pessoa: null, coluna: 0, nova: false }
const semMecanico = () => (estado.despachado ? 0 : 1)

/* ── casca ── */
const TELAS = {
  '/visao-geral': visaoGeral, '/sos': sos, '/tarefas': tarefas, '/atendimento': atendimento,
}
MENU[0][1].splice(1, 0, ['Atendimento', '/atendimento', 'message-circle'])
const abertos = new Set(['Início', 'SOS Tecnoar'])
const rota = () => (TELAS[location.hash.slice(1)] ? location.hash.slice(1) : '/visao-geral')
const contador = (r) =>
  r === '/sos' && semMecanico() ? '<b class="agir">1</b>' : r === "/atendimento" ? `<b>${PAPOS.reduce((s, p) => s + (p.num === "meu" ? 0 : p.nova), 0)}</b>` : r === "/tarefas" ? '<b>3</b>' : ''

function casca() {
  const r = rota()
  const fino = $('#app').classList.contains('fino')
  const rol = $('#lado .rola')?.scrollTop ?? 0
  $('#lado').innerHTML = `
    <div class="marca"><img src="arquivos/logo.svg" alt="Tecnoar Freios">
      <button class="quadrado" data-ac="recolher" aria-label="Recolher menu">${ic('arrow-left')}</button></div>
    <div class="rola">${MENU.map(([g, itens]) => {
      // Menu recolhido: só o que se usa o dia todo.
      const lista = fino ? itens.filter((i) => TELAS[i[1]]) : itens
      if (!lista.length) return ''
      return `<div class="grupo ${abertos.has(g) ? 'aberto' : ''}"><button data-grupo="${g}" aria-expanded="${abertos.has(g)}">${g}${ic('chevron-down')}</button><ul>${lista
        .map(([n, h, i, sub]) => `<li><a href="#${h}" class="${sub ? 'sub' : ''}" ${h === r ? 'aria-current="page"' : ''} ${fino ? `aria-label="${n}" title="${n}"` : ''}>${ic(i)}<span>${n}</span>${contador(h)}</a></li>`)
        .join('')}</ul></div>`
    }).join('')}</div>
    <div class="rodape">${fino ? `<button class="quadrado" data-ac="recolher" aria-label="Expandir menu">${ic('chevron-right')}</button>` : '<span>Protótipo com dados de exemplo</span>'}</div>`
  $('#lado .rola').scrollTop = rol
  const escuro = document.documentElement.dataset.tema === 'escuro'
  $('#topo').className = 'escuro'
  $('#topo').innerHTML = `
    <button class="quadrado menu" data-ac="gaveta" aria-label="Abrir menu">${ic('menu')}</button>
    <label class="busca"><span class="sr">Buscar</span>${ic('search')}<input placeholder="Placa, cliente, OS ou peça"><kbd>Ctrl K</kbd></label>
    <button class="quadrado" data-ac="tema" aria-label="Usar tema ${escuro ? 'claro' : 'escuro'}">${ic(escuro ? 'sun' : 'moon')}</button>
    <button class="quadrado sino" data-diz="Os avisos abrem aqui, no sistema de verdade" aria-label="Avisos: 2 novos">${ic('bell')}<i></i></button>
    <span class="pessoa"><span class="rosto">AL</span><span>Admin Local</span></span>`
  $('#pe').innerHTML = [['/visao-geral', 'layout-dashboard', 'Geral'], ['/sos', 'siren', 'SOS'], ['/tarefas', MENU[0][1][2][2], 'Tarefas'], ['/atendimento', 'message-circle', 'Conversas']]
    .map(([h, i, n]) => `<a href="#${h}" ${h === r ? 'aria-current="page"' : ''}>${ic(i)}${n}${contador(h)}</a>`).join('')
}

function abrir() {
  limpar()
  limpar = () => {}
  const r = rota()
  $('#app').classList.toggle('fino', r === '/atendimento' && innerWidth < 1760 && innerWidth > 860)
  fecharGaveta()
  casca()
  TELAS[r]()
  scrollTo(0, 0)
}
const fecharGaveta = () => { $('#lado').classList.remove('aberto'); $('#veu').hidden = true }

/* ── visão geral ── */
function disco() {
  const n = PATIO.length
  const pt = (r, a) => `${(200 + r * Math.cos(a)).toFixed(1)} ${(200 + r * Math.sin(a)).toFixed(1)}`
  const setor = (r1, r2, a, b) => `M${pt(r1, a)}A${r1} ${r1} 0 0 1 ${pt(r1, b)}L${pt(r2, b)}A${r2} ${r2} 0 0 0 ${pt(r2, a)}Z`
  let vaos = ''
  PATIO.forEach(([p, m, e, tarde], i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n + 0.03
    const b = a + (2 * Math.PI) / n - 0.06
    vaos += `<g class="vao" data-i="${i}" data-e="${e}" tabindex="0" role="img" aria-label="${p}, ${m}, ${ESTADOS[e][0]}${tarde ? ', passa do prazo hoje' : ''}">
      <path class="alvo" d="${setor(196, 116, a, b)}" fill="transparent"/>
      <path class="cor" style="animation-delay:${i * 22}ms" d="${setor(178, 128, a, b)}" fill="${ESTADOS[e][1]}"/>
      ${tarde ? `<path class="cor" style="animation-delay:${i * 22 + 250}ms" d="${setor(195, 184, a, b)}" fill="#ff7d26"/>` : ''}</g>`
  })
  let furos = ''
  for (let i = 0; i < 32; i++) furos += `<circle cx="${pt(i % 2 ? 114 : 105, (i * Math.PI) / 16).split(' ')[0]}" cy="${pt(i % 2 ? 114 : 105, (i * Math.PI) / 16).split(' ')[1]}" r="2.6"/>`
  return `<div class="disco"><svg viewBox="0 0 400 400" role="group" aria-label="Veículos no pátio por situação">
    <circle cx="200" cy="200" r="181" fill="none" stroke="#1d3860" stroke-width="1.5"/><circle cx="200" cy="200" r="98" fill="#071325"/><g fill="#1d3860">${furos}</g>${vaos}</svg><div class="cubo" id="cubo"></div></div>`
}
const etapas = ['Recepção', 'Ordem de serviço', 'Checklist de entrada', 'Checklist de saída', 'Saída do pátio']
const curso = (n) => `<div class="curso" aria-hidden="true">${etapas.map((_, i) => `<i class="${i < n ? 'f' : i === n ? 'a' : ''}"></i>`).join('')}</div><span class="miudo">${etapas[n]}</span>`

function visaoGeral() {
  const linha = (d) => 'M' + d.map((v, i) => `${((i * 640) / 20).toFixed(1)} ${(180 - v * 0.86).toFixed(1)}`).join('L')
  const dez = [0, 9, 14, 26, 31, 33, 47, 58, 66, 71, 74, 90, 101, 113, 120, 124, 139, 151, 163, 176, 184]
  const nov = [0, 6, 15, 22, 27, 34, 41, 46, 57, 60, 69, 76, 85, 90, 99, 108, 115, 121, 130, 141, 148]
  $('#pag').innerHTML = `
  <section class="faixa"><div class="abre">
    <div><p class="dia">Segunda-feira, 21 de dezembro</p>
      <h1><em>Três caminhões</em> passam do prazo hoje</h1>
      <div class="estados">${Object.entries(ESTADOS).map(([k, [n, c]]) => `<button data-estado="${k}" aria-pressed="false" style="--c:${c}"><i></i><strong>${PATIO.filter((x) => x[2] === k).length}</strong><span>${n}</span></button>`).join('')}</div></div>
    ${disco()}
  </div></section>
  <div class="corpo">
    <section class="hoje">
      ${semMecanico() ? `<div class="chama"><h2>Socorro sem mecânico</h2><div class="tempo" data-cron></div>
        <p><b>Carreta parada em Osasco.</b> Av. dos Autonomistas, 2.940. Transportes Horizonte, freio travado na pista.</p>
        <a class="bt" href="#/sos">Escolher mecânico ${ic('arrow-right')}</a></div>`
      : `<div class="chama" style="background:var(--ok-fundo);color:var(--tinta)"><h2>Socorro em andamento</h2><div class="tempo">3</div><p>Todos os chamados têm mecânico a caminho.</p><a class="bt" href="#/sos">Ver no mapa ${ic('arrow-right')}</a></div>`}
      <div class="prazo"><div class="titulo"><h2>Passam do prazo hoje</h2><button class="elo" data-diz="Abre a lista de ordens de serviço">Todas as OS ${ic('chevron-right')}</button></div><ul>
        ${[['BRA2E19', 'Scania R 450', 'Troca de cuícas traseiras, com Marcos', 3, '+2h10'], ['PNX6H42', 'Actros 2651', 'Falta a válvula relé M22, chega às 15h', 2, '+1h25'], ['GHJ4D07', 'Axor 2544', 'Regulagem do pedal, com Rafael', 2, '+0h40']]
          .map(([p, v, o, e, d]) => `<li>${placa(p)}<div><strong>${v}</strong><small>${o}</small></div><div class="etapa">${curso(e)}</div><div class="demora">${d}</div></li>`).join('')}
      </ul></div>
    </section>
    <div class="lado-a-lado">
      <section><div class="titulo"><h2>Faturado em dezembro</h2><button class="elo" data-diz="Abre o Financeiro">Financeiro ${ic('chevron-right')}</button></div>
        <p class="valor"><small>R$</small>184.320</p><p><span class="sobe">R$ 36 mil a mais</span> que em novembro até o dia 21</p>
        <svg class="grafico" viewBox="0 0 640 200" preserveAspectRatio="none" role="img" aria-label="Faturamento acumulado de dezembro, acima do de novembro"><line x1="0" x2="640" y1="181" y2="181" stroke="var(--linha-2)" vector-effect="non-scaling-stroke"/><path d="${linha(dez)}L640 180L0 180Z" fill="var(--tinta)" opacity=".07"/><path d="${linha(nov)}" fill="none" stroke="var(--linha-2)" stroke-width="2.5" stroke-dasharray="2 6" stroke-linecap="round" vector-effect="non-scaling-stroke"/><path d="${linha(dez)}" fill="none" stroke="var(--tinta)" stroke-width="4" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>
        <p class="miudo">Linha cheia: dezembro. Pontilhada: novembro.</p>
      </section>
      <section class="pecas"><div class="titulo" style="margin-bottom:14px"><h2>Peças acabando</h2><button class="elo" data-diz="Abre o Estoque">Estoque ${ic('chevron-right')}</button></div><ul>
        ${[[0, 'Reparo da válvula do pedal Volvo FH', 'Mínimo 4, usada em 2 OS abertas'], [1, 'Reparo da válvula APM Knorr', 'Mínimo 5'], [2, 'Parafuso sextavado M6 x 25', 'Mínimo 10'], [2, 'Kit de reparo do compressor LP4951', 'Mínimo 4']]
          .map(([t, n, m]) => `<li><span class="tem ${t ? '' : 'zero'}">${t}</span><div><strong>${n}</strong><span class="miudo">${m}</span></div><button class="bt leve m" data-pedir>Pedir</button></li>`).join('')}
      </ul></section>
    </div>
  </div>`
  const cubo = $('#cubo')
  let filtro = null
  const cheio = () => {
    cubo.innerHTML = filtro ? `<strong>${PATIO.filter((p) => p[2] === filtro).length}</strong><span>${ESTADOS[filtro][0].toLowerCase()}</span>` : `<strong>${PATIO.length}</strong><span>no pátio</span>`
  }
  cheio()
  $$('.vao').forEach((g) => {
    const mostra = () => {
      const [p, m, e, t] = PATIO[g.dataset.i]
      cubo.innerHTML = `${placa(p)}<b>${m}</b><small>${t ? 'Passa do prazo hoje' : ESTADOS[e][0]}</small>`
    }
    g.onmouseenter = g.onfocus = g.onclick = mostra
    g.onmouseleave = g.onblur = cheio
  })
  $$('[data-estado]').forEach((b) => (b.onclick = () => {
    filtro = filtro === b.dataset.estado ? null : b.dataset.estado
    $$('[data-estado]').forEach((x) => x.setAttribute('aria-pressed', x.dataset.estado === filtro))
    $('.disco').classList.toggle('filtra', !!filtro)
    $$('.vao').forEach((g) => g.classList.toggle('sim', g.dataset.e === filtro))
    cheio()
  }))
  $$('[data-pedir]').forEach((b) => (b.onclick = () => { b.innerHTML = `${ic('check')} Pedida`; b.disabled = true; recado('Peça incluída no próximo pedido de compra') }))
  relogio()
}
function relogio() {
  const bate = () => $$('[data-cron]').forEach((e) => (e.textContent = cron(espera())))
  bate()
  const t = setInterval(bate, 1000)
  limpar = () => clearInterval(t)
}

/* ── central sos ── */
const CHAMADOS = {
  a: { em: [318, 672], icone: 'truck', quem: 'Transportes Horizonte', oque: 'Carreta parada, freio travado', onde: 'Av. dos Autonomistas, Osasco', placa: 'DTM3F88' },
  b: { em: [816, 894], icone: 'disc-3', quem: 'Rápido Sul Cargas', oque: 'Problema nos freios', onde: 'Av. Pedro Álvares Cabral, Vila Mariana', placa: 'FTK8C31', mec: 'Marcos Lima', sig: 'ML', de: [896, 732], rota: 'r1', min: 15, km: '6,9 km' },
  c: { em: [1501, 279], icone: 'circle-dot', quem: 'Frota Bandeirantes', oque: 'Roda ou pneu', onde: 'Rod. Hélio Smidt, Guarulhos', placa: 'RUV0J73', mec: 'Luiz Leal', sig: 'LL', de: [937, 537], rota: 'r2', min: 31, km: '24 km' },
}
const LIVRES = [['Rafael Nunes', 'RN', '9,2 km', 21], ['Sérgio Prado', 'SP', '14 km', 28], ['Davi Moura', 'DM', '19 km', 37]]
const gota = '<svg class="gota" viewBox="0 0 46 58"><path d="M23 56C20 50 3 37.500 3 22.500a20 20 0 0 1 40 0C43 37.500 26 50 23 56Z" fill="var(--cor)" stroke="#fff" stroke-width="3"/></svg>'

function sos() {
  const d = estado.despachado
  const idos = [['b', CHAMADOS.b], ['c', CHAMADOS.c]]
  if (d) idos.unshift(['a', { ...CHAMADOS.a, mec: d[0], sig: d[1], de: [623, 632], min: d[3], km: d[2] }])
  const sel = estado.chamado
  const item = ([k, c]) => `<button class="item" data-ch="${k}" aria-pressed="${sel === k}"><span class="linha"><strong>${c.quem}</strong><b>${c.min} min</b></span><span class="t">${c.oque}</span><span class="t">${c.onde}</span><span class="vai"><span class="rosto p">${c.sig}</span>${c.mec} a caminho</span></button>`
  $('#pag').innerHTML = `
  <section class="faixa baixa"><h1>${d ? 'Todos com mecânico' : 'Um socorro esperando'}</h1>
    <div class="contas"><div><strong>${idos.length}</strong>a caminho</div><div><strong>0</strong>no local</div><div><strong>${d ? 2 : 3}</strong>mecânicos livres</div><div><strong>4 min</strong>para aceitar, em média</div></div></section>
  <section class="palco"><div class="fila">
    ${d ? '' : `<button class="item quente" data-ch="a" aria-pressed="${sel === 'a'}"><span class="linha"><strong>Sem mecânico</strong>${placa(CHAMADOS.a.placa)}</span><span class="tempo" data-cron></span><strong>${CHAMADOS.a.quem}</strong><span class="t">${CHAMADOS.a.oque}</span><span class="t">${CHAMADOS.a.onde}</span></button>`}
    <h2>A caminho, chegam em</h2>${idos.map(item).join('')}</div>
    <div class="quadro-mapa"><div class="chapa solta">
      <svg class="rotas" viewBox="0 0 1800 1200">${['r2', 'r1'].map((r) => `<path d="${ROTAS[r].d}" stroke="#fff" stroke-width="13"/><path d="${ROTAS[r].d}" stroke="#1455ad" stroke-width="9"/><path d="${ROTAS[r].d}" stroke="#2b7de9" stroke-width="6"/>`).join('')}</svg>
      <span class="pino casa" style="left:623px;top:632px;color:#fff" title="Oficina Tecnoar">${ic('building-2')}</span>
      ${[['b', 'r1'], ['c', 'r2']].map(([k, r]) => `<span class="dica" style="left:${ROTAS[r].meio[0]}px;top:${ROTAS[r].meio[1]}px">${CHAMADOS[k].min} min<span>${CHAMADOS[k].km}</span></span><span class="pino gente" style="left:${CHAMADOS[k].de[0]}px;top:${CHAMADOS[k].de[1]}px" title="${CHAMADOS[k].mec}">${CHAMADOS[k].sig}</span>`).join('')}
      <span class="pino gente ${d ? '' : 'livre'}" style="left:560px;top:690px" title="${d ? d[0] : 'Rafael Nunes, livre'}">${d ? d[1] : 'RN'}</span>
      ${Object.entries(CHAMADOS).map(([k, c]) => `<button class="pino ${k === 'a' && !d ? 'quente' : ''}" style="left:${c.em[0]}px;top:${c.em[1]}px;--cor:${k === 'a' && !d ? '#fc6400' : '#0a1a31'}" data-ch="${k}" aria-pressed="${sel === k}" aria-label="${c.quem}: ${c.oque}">${gota}${ic(c.icone)}</button>`).join('')}
    </div>
    <div class="lupa"><button data-zoom="1.25" aria-label="Aproximar">${ic('plus')}</button><button data-zoom=".8" aria-label="Afastar">${ic('minus')}</button><button data-zoom="0" aria-label="Ver tudo">${ic('scan')}</button></div>
    <div class="ficha" id="ficha"></div><span class="credito">© OpenStreetMap</span></div></section>`
  ficha(idos)
  mapa()
  $$('[data-ch]').forEach((b) => (b.onclick = () => {
    estado.chamado = b.dataset.ch
    $$('[data-ch]').forEach((x) => x.setAttribute('aria-pressed', x.dataset.ch === estado.chamado))
    ficha(idos)
    mapa.foco()
    if (innerWidth <= 860 && b.classList.contains('item')) $('.quadro-mapa').scrollIntoView({ block: 'center', behavior: 'smooth' })
  }))
  relogio()
}
function ficha(idos) {
  const c = CHAMADOS[estado.chamado]
  const ido = idos.find(([k]) => k === estado.chamado)?.[1]
  $('#ficha').innerHTML = `<div class="topo"><div><h3>${c.quem}</h3><span class="miudo">${c.oque}</span></div>${placa(c.placa)}</div>
    ${ido ? `<p><b>${ido.mec}</b> chega em ${ido.min} min, faltam ${ido.km}.</p><button class="bt leve m" style="margin-top:14px" data-diz="Ligando para ${ido.mec}">${ic('phone')} Ligar para o mecânico</button>`
    : `<ul class="livres">${LIVRES.map(([n, s, km, m], i) => `<li ${i > 1 ? 'class="some"' : ''}><span class="rosto">${s}</span><div><strong>${n}</strong><span class="miudo">${m} min, ${km}</span></div><button class="bt m ${i ? 'leve' : 'agir'}" data-mandar="${i}">Enviar</button></li>`).join('')}</ul>`}`
  $$('[data-mandar]').forEach((b) => (b.onclick = () => {
    estado.despachado = LIVRES[b.dataset.mandar]
    recado(`${estado.despachado[0]} recebeu o chamado`)
    limpar(); casca(); sos()
  }))
}
function mapa() {
  const q = $('.quadro-mapa'), ch = $('.chapa')
  let z = innerWidth < 860 ? 0.6 : 0.85, x = 0, y = 0
  const poe = () => {
    z = Math.max(Math.max(q.clientWidth / 1800, q.clientHeight / 1200), Math.min(1.7, z))
    x = Math.min(0, Math.max(q.clientWidth - 1800 * z, x))
    y = Math.min(0, Math.max(q.clientHeight - 1200 * z, y))
    ch.style.transform = `translate(${x}px,${y}px) scale(${z})`
    ch.style.setProperty('--k', Math.min(1.7, 0.96 / z))
  }
  const centro = (px, py, fx = 0.5, fy = 0.5) => { x = q.clientWidth * fx - px * z; y = q.clientHeight * fy - py * z; poe() }
  const tudo = () => { z = 0; poe(); centro(880, 600) }
  mapa.foco = () => {
    ch.classList.remove('solta')
    const c = CHAMADOS[estado.chamado]
    z = Math.max(z, innerWidth < 860 ? 0.7 : 1)
    const cel = innerWidth < 860
    centro(...(c.de ? [(c.em[0] + c.de[0]) / 2, (c.em[1] + c.de[1]) / 2] : c.em), cel ? 0.5 : 0.42, cel ? 0.3 : 0.42)
  }
  if (innerWidth < 860) { z = 0.62; centro(318, 672, 0.42, 0.34) } else { z = 0; poe(); centro(910, 600) }
  let ant = null
  q.onpointerdown = (e) => { if (e.target.closest('button,.ficha,.lupa')) return; ant = [e.clientX, e.clientY]; ch.classList.add('solta'); q.setPointerCapture(e.pointerId) }
  q.onpointermove = (e) => { if (!ant) return; x += e.clientX - ant[0]; y += e.clientY - ant[1]; ant = [e.clientX, e.clientY]; poe() }
  q.onpointerup = q.onpointercancel = () => (ant = null)
  $$('[data-zoom]').forEach((b) => (b.onclick = () => {
    ch.classList.remove('solta')
    const f = +b.dataset.zoom
    if (!f) return tudo()
    const cx = (q.clientWidth / 2 - x) / z, cy = (q.clientHeight / 2 - y) / z
    z *= f; poe(); centro(cx, cy)
  }))
}

/* ── tarefas ── */
const GENTE = { MA: 'Marcos', LL: 'Luiz', RE: 'Renata', GE: 'Gestão' }
const COLUNAS = ['A fazer', 'Fazendo', 'Esperando aprovação', 'Concluídas']
const TAREFAS = [
  { t: 'Devolver molas trocadas ao fornecedor', q: 'MA', c: 0, p: 3, atraso: 4, d: 'era 17/12' },
  { t: 'Ligar para clientes sem retorno há 60 dias', q: 'RE', c: 0, p: 4, d: 'hoje', nota: 'Gestão perguntou: consegue terminar hoje?' },
  { t: 'Conferir validade dos extintores', q: 'MA', c: 0, p: 3, d: 'quinta' },
  { t: 'Pedir segunda via da nota do compressor', q: 'GE', c: 0, p: 2, d: 'amanhã' },
  { t: 'Separar cuícas para o pedido de sexta', q: 'MA', c: 1, p: 2, d: 'amanhã', nota: 'Pediu mais 3 dias: a entrega atrasou' },
  { t: 'Fechar a grade de revisões de janeiro', q: 'RE', c: 1, p: 2, d: 'quarta' },
  { t: 'Organizar a bancada de válvulas', q: 'LL', c: 2, p: 1, d: 'amanhã' },
  { t: 'Drenar o compressor', q: 'MA', c: 3 }, { t: 'Trocar lâmpadas do box 3', q: 'LL', c: 3 }, { t: 'Conferir caixa de sábado', q: 'RE', c: 3 },
  { t: 'Etiquetar as peças em teste', q: 'LL', c: 3 }, { t: 'Enviar notas ao contador', q: 'GE', c: 3 },
]
function tarefas() {
  const ve = TAREFAS.map((x, i) => ({ ...x, i })).filter((x) => !estado.pessoa || x.q === estado.pessoa)
  const de = (c) => ve.filter((x) => x.c === c)
  const forca = (p) => `<span class="forca ${p === 4 ? 'urgente' : ''}" role="img" aria-label="Prioridade ${['', 'baixa', 'normal', 'alta', 'urgente'][p]}" title="Prioridade ${['', 'baixa', 'normal', 'alta', 'urgente'][p]}">${[1, 2, 3, 4].map((n) => `<i class="${n <= p ? 'f' : ''}"></i>`).join('')}</span>`
  const cartao = (x) => x.c === 3
    ? `<li class="feita" draggable="true" data-t="${x.i}">${ic('check')}<span>${limpo(x.t)}, ${GENTE[x.q]}</span></li>`
    : `<li class="tarefa" draggable="true" data-t="${x.i}">${x.atraso ? `<div class="tarja"><span>${x.atraso} dias de atraso</span></div>` : ''}<div class="miolo"><h3>${limpo(x.t)}</h3>
      ${x.nota ? `<p class="nota">${ic('message-circle')}<span>${x.nota}</span></p>` : ''}
      <div class="pe"><span class="rosto p">${x.q}</span>${GENTE[x.q]} ${forca(x.p)}<span class="quando">${x.d}</span></div>
      <button class="bt leve m mover" style="position:static;width:100%;margin-top:12px" data-anda="${x.i}">${x.c === 2 ? 'Aprovar' : x.c === 1 ? 'Entregar' : 'Começar'}</button></div></li>`
  $('#pag').innerHTML = `
  <section class="faixa baixa"><h1>Tarefas da equipe</h1>
    <div class="gente-filtro" role="group" aria-label="Filtrar por pessoa"><button data-p="" aria-pressed="${!estado.pessoa}">Todos</button>${Object.entries(GENTE).map(([s, n]) => `<button data-p="${s}" aria-pressed="${estado.pessoa === s}"><span class="rosto p">${s}</span>${n}</button>`).join('')}</div>
    <button class="bt agir fim" data-nova>${ic('plus')} Nova tarefa</button></section>
  <div class="abas-col">${COLUNAS.map((n, c) => `<button data-col="${c}" aria-pressed="${estado.coluna === c}"><b>${de(c).length}</b>${c === 2 ? 'Aprovar' : c === 3 ? 'Feitas' : n}</button>`).join('')}</div>
  <section class="kanban">${COLUNAS.map((n, c) => `<div class="col ${estado.coluna === c ? 'vista' : ''}" data-c="${c}"><header><h2>${n}</h2><b>${de(c).length}</b></header><ul>
    ${c === 0 && estado.nova ? '<li class="nova"><textarea rows="2" placeholder="O que precisa ser feito?" aria-label="Nova tarefa"></textarea><div><button class="bt agir m" data-criar>Criar</button><button class="bt leve m" data-cancela>Cancelar</button></div></li>' : ''}
    ${de(c).map(cartao).join('') || '<li class="vazio">Nada aqui.</li>'}</ul></div>`).join('')}</section>`
  const mover = (i, c) => { TAREFAS[i].c = c; if (c === 3) { TAREFAS[i].atraso = 0 } tarefas(); recado(`Movida para ${COLUNAS[c]}`) }
  $$('[data-p]').forEach((b) => (b.onclick = () => { estado.pessoa = b.dataset.p || null; tarefas() }))
  $$('[data-col]').forEach((b) => (b.onclick = () => { estado.coluna = +b.dataset.col; tarefas() }))
  $$('[data-anda]').forEach((b) => (b.onclick = () => mover(b.dataset.anda, TAREFAS[b.dataset.anda].c + 1)))
  $('[data-nova]').onclick = () => { estado.nova = true; estado.coluna = 0; tarefas(); $('.nova textarea').focus() }
  if (estado.nova) {
    const criar = () => { const v = $('.nova textarea').value.trim(); if (!v) return $('.nova textarea').focus(); TAREFAS.unshift({ t: v, q: estado.pessoa ?? 'GE', c: 0, p: 2, d: 'sem prazo' }); estado.nova = false; tarefas() }
    $('[data-criar]').onclick = criar
    $('[data-cancela]').onclick = () => { estado.nova = false; tarefas() }
    $('.nova textarea').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); criar() } if (e.key === 'Escape') { estado.nova = false; tarefas() } }
  }
  let na = null
  $$('[data-t]').forEach((t) => {
    t.ondragstart = (e) => { na = t.dataset.t; e.dataTransfer.effectAllowed = 'move'; t.classList.add('vai-indo') }
    t.ondragend = () => t.classList.remove('vai-indo')
  })
  $$('.col').forEach((c) => {
    c.ondragover = (e) => { e.preventDefault(); c.classList.add('alvo') }
    c.ondragleave = () => c.classList.remove('alvo')
    c.ondrop = (e) => { e.preventDefault(); if (na != null) mover(na, +c.dataset.c) }
  })
}

/* ── atendimento ── */
const NUMEROS = [
  ['Equipe', [['rec', 'Recepção', '#fc6400', 'IA responde', 'bot'], ['soc', 'Socorro 24h', '#d9382c', 'IA responde', 'bot']]],
  ['Por setor', [['pec', 'Peças', '#00a8e8', 'Só o setor Peças', 'users'], ['ofi', 'Oficina', '#35c79a', 'Só o setor Oficina', 'users'], ['fin', 'Financeiro', '#a98bf0', 'Só o Financeiro', 'users']]],
  ['Particular', [['meu', 'Meu WhatsApp', '#c9d5e6', 'Só você vê', 'lock']]],
]
const numero = (id) => NUMEROS.flatMap((g) => g[1]).find((n) => n[0] === id)
const PAPOS = [
  { n: 'Jonas Ferraz', s: 'JF', num: 'rec', h: '15:21', nova: 2, ia: true,
    m: [['', 'Boa tarde. Meu Scania tá perdendo ar, o ponteiro cai com o motor desligado', '15:12'], ['ia', 'Boa tarde, Jonas. Dá para resolver. Em quanto tempo o ponteiro cai de 8 para 6 bar?', '15:12'], ['', 'Uns 10 minutos. E chia atrás da cabine', '15:18'], ['ia', 'Entendi. Com chiado atrás da cabine, costuma ser vazamento no secador ou numa conexão. Qual é a placa?', '15:18'], ['', 'EXP7B20. Consigo levar amanhã cedo?', '15:21']],
    sug: 'Consegue sim, Jonas. Amanhã às 8h temos box livre. Venha sem carga, se puder, e não rode com o ponteiro abaixo de 6 bar. Posso confirmar?',
    d: [['Placa', 'EXP7B20'], ['Veículo', 'Scania R 450'], ['Problema', 'Vazamento de ar'], ['Onde', 'Atrás da cabine'], ['Urgência', 'Pode rodar'], ['Quem paga', 'Falta perguntar', 1]] },
  { n: 'Transportes Horizonte', s: 'TH', num: 'soc', h: '15:19', nova: 1, ia: false,
    m: [['', 'Motorista parado na Autonomistas, freio travou', '15:04'], ['ia', 'Vou passar para a central agora. O motorista está em local seguro?', '15:04'], ['', 'Está no acostamento com o triângulo', '15:06'], ['p', 'A IA passou para a equipe: é socorro na estrada'], ['', 'Alguém já saiu?', '15:19']],
    sug: 'O chamado está aberto e estamos escolhendo o mecânico mais próximo. Assim que ele sair, mando o nome e o tempo de chegada.',
    d: [['Placa', 'DTM3F88'], ['Veículo', 'Carreta Randon'], ['Problema', 'Freio travado'], ['Local', 'Osasco, acostamento'], ['Urgência', 'Emergência']] },
  { n: 'Cleide, Rápido Sul', s: 'CR', num: 'pec', h: '14:58', nova: 1, ia: true,
    m: [['', 'Vocês têm cuíca 30x30 haste longa? Preciso de 4', '14:58']],
    sug: 'Temos 7 no estoque, Cleide. Separo as 4 para retirar hoje ou prefere que a gente entregue?',
    d: [['Peça', 'Cuíca 30x30 haste longa'], ['Quantidade', '4'], ['Em estoque', '7'], ['Placa', 'Falta perguntar', 1]] },
  { n: 'Osvaldo Reis', s: 'OR', num: 'ofi', h: '14:31', nova: 0, ia: false,
    m: [['', 'Como tá meu Axor?', '14:20'], ['eu', 'Osvaldo, falta regular o pedal. Fica pronto às 17h.', '14:29'], ['', 'Show, passo aí', '14:31']],
    sug: 'Combinado, Osvaldo. Aviso por aqui quando o Axor estiver no box de saída.',
    d: [['Placa', 'GHJ4D07'], ['Veículo', 'Axor 2544'], ['OS', 'Em serviço'], ['Previsão', 'Hoje, 17h']] },
  { n: 'Frota Bandeirantes', s: 'FB', num: 'fin', h: '11:40', nova: 1, ia: true,
    m: [['', 'Preciso da segunda via do boleto de dezembro', '11:40']],
    sug: 'Claro. Vou pedir ao Financeiro a segunda via do boleto de dezembro e envio por aqui ainda hoje.',
    d: [['Assunto', 'Segunda via de boleto'], ['Mês', 'Dezembro']] },
  { n: 'Neide', s: 'NE', num: 'meu', h: '10:05', nova: 0, ia: null,
    m: [['', 'Chega que horas pro almoço?', '10:02'], ['eu', 'Meio-dia e meia', '10:05']], d: [] },
]
function atendimento(lendo) {
  const lista = PAPOS.map((p, i) => ({ ...p, i })).filter((p) => (estado.numero === 'todos' ? p.num !== 'meu' : p.num === estado.numero))
  if (!lista.some((p) => p.i === estado.papo)) estado.papo = lista[0]?.i ?? 0
  const p = PAPOS[estado.papo], num = numero(p.num)
  const conta = (id) => PAPOS.filter((x) => (id === 'todos' ? x.num !== 'meu' : x.num === id)).reduce((s, x) => s + x.nova, 0) || ''
  const bot = ([id, n, c, s, i]) => `<button data-num="${id}" aria-pressed="${estado.numero === id}" style="--c:${c}"><i></i><strong>${n}</strong><b>${conta(id)}</b>${s ? `<small>${ic(i)}${s}</small>` : ''}</button>`
  $('#pag').innerHTML = `<section class="zap ${lendo ? 'lendo' : ''}">
    <div class="numeros" role="group" aria-label="Números de WhatsApp">${bot(['todos', 'Todos', '#7f98bb'])}${NUMEROS.map(([g, ns]) => `<h2>${g}</h2>${ns.map(bot).join('')}`).join('')}</div>
    <div class="caixa"><div class="cab"><h1>${estado.numero === 'todos' ? 'Conversas' : numero(estado.numero)[1]}</h1><span class="miudo">${lista.length} aberta${lista.length === 1 ? '' : 's'}</span></div>
      ${lista.map((x) => { const u = x.m.filter((m) => m[0] !== 'p').at(-1); return `<button class="papo" data-papo="${x.i}" ${x.i === estado.papo ? 'aria-current="true"' : ''}><span class="rosto g" style="--c:${numero(x.num)[2]}">${x.s}<i></i></span><strong>${x.n}</strong><time>${x.h}</time><span class="resumo">${u[0] === 'eu' ? 'Você: ' : u[0] === 'ia' ? 'IA: ' : ''}${limpo(u[1])}</span>${x.nova ? `<span class="espera ${x.num === 'soc' ? 'agir' : ''}">${x.nova}</span>` : '<span></span>'}</button>` }).join('')}</div>
    <div class="conversa"><div class="cab"><button class="quadrado volta" data-volta aria-label="Voltar para as conversas">${ic('arrow-left')}</button><span class="rosto g">${p.s}</span><div><h2>${p.n}</h2><span class="miudo">${num[1]}</span></div>
      ${p.ia === null ? `<span class="miudo" style="margin-left:auto;display:flex;gap:6px;align-items:center">${ic('lock')} Só você vê</span>` : `<button class="chave" role="switch" aria-checked="${p.ia}" data-ia aria-label="IA responde esta conversa"><span>IA responde</span><i></i></button><button class="quadrado abrir-painel" data-painel aria-label="Dados do cliente">${ic('info')}</button>`}</div>
      <div class="msgs">${p.m.map(([a, t, h]) => (a === 'p' ? `<p class="passou">${t}</p>` : `<div class="msg ${a}">${limpo(t)}<small>${a === 'ia' ? 'Tecno IA, ' : a === 'eu' ? 'Você, ' : ''}${h}</small></div>`)).join('')}</div>
      <form class="escreve"><textarea rows="1" placeholder="Escreva para ${p.n.split(/[ ,]/)[0]}" aria-label="Mensagem"></textarea><button class="bt agir" aria-label="Enviar">${ic('send')}</button></form></div>
    <aside class="painel">${p.ia === null ? '<h3>Conversa particular</h3><p class="miudo">Nem a gestão nem a IA leem o que chega no seu número. Só você.</p>' : `
      <div class="sugestao"><header><img src="arquivos/tecno_ia_3d.webp" alt=""><h3>${p.usada ? 'Resposta enviada' : 'A IA responderia'}</h3><button class="quadrado volta" data-painel aria-label="Fechar" style="margin-left:auto">${ic('x')}</button></header>${p.usada ? '<p class="miudo">Ela lê a próxima mensagem e sugere de novo.</p>' : `<blockquote>${p.sug}</blockquote><button class="bt" data-usar style="margin:0">Usar esta resposta</button>`}</div>
      <h3>O que ela já entendeu</h3><dl>${p.d.map(([k, v, f]) => `<div><dt>${k}</dt><dd class="${f ? 'falta' : ''}">${v}</dd></div>`).join('')}</dl>
      <button class="bt leve" data-diz="${p.num === 'soc' ? 'Abre o chamado na Central SOS' : 'Abre a OS já preenchida com estes dados'}">${p.num === 'soc' ? 'Ver o chamado' : 'Abrir ordem de serviço'}</button>
      <button class="bt leve" data-diz="Escolha a pessoa ou o setor">Transferir</button>`}</aside></section>`
  const msgs = $('.msgs'); msgs.scrollTop = msgs.scrollHeight
  const denovo = () => { atendimento(lendo); casca() }
  $$('[data-num]').forEach((b) => (b.onclick = () => { estado.numero = b.dataset.num; atendimento() }))
  $$('[data-papo]').forEach((b) => (b.onclick = () => { estado.papo = +b.dataset.papo; atendimento(true) }))
  $('[data-volta]').onclick = () => atendimento()
  $$('[data-painel]').forEach((b) => (b.onclick = () => $('.zap').classList.toggle('painel-aberto')))
  const ia = $('[data-ia]')
  if (ia) ia.onclick = () => { p.ia = !p.ia; denovo(); recado(p.ia ? 'A IA volta a responder esta conversa' : 'IA pausada: agora é com você') }
  const u = $('[data-usar]')
  if (u) u.onclick = () => { $('.escreve textarea').value = p.sug; $('.zap').classList.remove('painel-aberto'); $('.escreve textarea').focus() }
  const enviar = (e) => {
    e?.preventDefault()
    const v = $('.escreve textarea').value.trim()
    if (!v) return
    const d = new Date()
    p.m.push(['eu', v, `${doisDig(d.getHours())}:${doisDig(d.getMinutes())}`]); p.nova = 0; p.usada ||= v === p.sug
    denovo()
  }
  $('.escreve').onsubmit = enviar
  $('.escreve textarea').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) enviar(e) }
}

/* ── geral ── */
addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#/"]')
  if (a && !TELAS[a.getAttribute('href').slice(1)]) { e.preventDefault(); return recado('Esta tela ainda não está no protótipo') }
  const g = e.target.closest('[data-grupo]')
  if (g) { const n = g.dataset.grupo; abertos.has(n) ? abertos.delete(n) : abertos.add(n); return casca() }
  const diz = e.target.closest('[data-diz]')
  if (diz) return recado(diz.dataset.diz)
  const ac = e.target.closest('[data-ac]')?.dataset.ac
  if (ac === 'tema') {
    const t = document.documentElement.dataset.tema === 'escuro' ? 'claro' : 'escuro'
    document.documentElement.dataset.tema = t
    try { localStorage.tecnoarTema = t } catch {}
    casca()
  }
  if (ac === 'recolher') { if (innerWidth <= 860) return fecharGaveta(); $('#app').classList.toggle('fino'); casca() }
  if (ac === 'gaveta') { $('#lado').classList.add('aberto'); $('#veu').hidden = false }
  if (e.target.id === 'veu') fecharGaveta()
})
addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('.busca input').focus() }
  if (e.key === 'Escape') fecharGaveta()
})
addEventListener('hashchange', abrir)
abrir()
