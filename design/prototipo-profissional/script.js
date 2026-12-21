const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)]
const ic = (n) => { const d = ICONES[n] ?? ''; return d.startsWith('<svg') ? d : `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>` }
const av = (s) => `<span class="av">${s}</span>`
let relogio
const recado = (t) => { const r = $('#recado'); r.textContent = t; r.classList.add('v'); clearTimeout(relogio); relogio = setTimeout(() => r.classList.remove('v'), 2600) }
const pares = (l) => `<dl class="dados">${l.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>`

/* ---------- dados de exemplo ---------- */
// número, placa, veículo, cliente, situação, classe, mecânico, entrada, previsão, atrasada, valor, etapa
const OS = [
  ['4821', 'BRA2E19', 'Scania R 450', 'Rápido Sul Cargas', 'Em serviço', 'andando', 'Marcos Lima', '18/12', 'Hoje, 11:00', 1, 6480, 3],
  ['4823', 'PNX6H42', 'Mercedes Actros 2651', 'Transportes Horizonte', 'Esperando peça', 'parado', 'Rafael Nunes', '18/12', 'Hoje, 12:00', 1, 3215, 3],
  ['4826', 'GHJ4D07', 'Mercedes Axor 2544', 'Frota Bandeirantes', 'Em serviço', 'andando', 'Rafael Nunes', '19/12', 'Hoje, 17:30', 0, 1890, 3],
  ['4827', 'EXP7B20', 'Scania R 450', 'Jonas Ferraz', 'Em aprovação', 'espera', 'Luiz Leal', '19/12', 'Amanhã, 10:00', 0, 4120, 2],
  ['4829', 'DTM3F88', 'Volvo FH 460', 'Transportes Horizonte', 'Diagnóstico', '', 'Sérgio Prado', '21/12', 'Amanhã, 16:00', 0, 0, 2],
  ['4830', 'KLA9C31', 'Iveco Stralis 570', 'Rápido Sul Cargas', 'Diagnóstico', '', 'Marcos Lima', '21/12', '23/12, 12:00', 0, 0, 1],
  ['4819', 'RSV1J55', 'Volvo VM 270', 'Cleide Ramos', 'Pronto', 'pronto', 'Davi Moura', '17/12', 'Hoje, 15:30', 0, 2760, 5],
  ['4818', 'FTU8A02', 'DAF XF 530', 'Frota Bandeirantes', 'Pronto', 'pronto', 'Luiz Leal', '16/12', 'Hoje, 17:00', 0, 5340, 5],
]
const real = (n) => n ? n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : 'A orçar'
const CHAMADOS = [
  { id: 'a', n: 'Transportes Horizonte', t: 'Caminhão parado, freio travado', e: 'Av. dos Autonomistas, 2940, Osasco', q: 'há 14 min' },
  { id: 'b', n: 'Rápido Sul Cargas', t: 'Problema nos freios', e: 'Av. Pedro Álvares Cabral, Vila Mariana', q: '15 min', m: ['ML', 'Marcos Lima a caminho'] },
  { id: 'c', n: 'Frota Bandeirantes', t: 'Roda ou pneu', e: 'Rod. Hélio Smidt, Guarulhos', q: '31 min', m: ['LL', 'Luiz Leal a caminho'] },
]
const LIVRES = [['RN', 'Rafael Nunes', '21 min, 9,2 km'], ['SP', 'Sérgio Prado', '28 min, 14 km'], ['DM', 'Davi Moura', '37 min, 19 km']]
// coluna, título, iniciais, pessoa, prazo, observação, atraso
const TAREFAS = [
  [0, 'Devolver molas trocadas ao fornecedor', 'ML', 'Marcos', '17/12', '', '4 dias de atraso'],
  [0, 'Ligar para clientes sem retorno há 60 dias', 'RC', 'Renata', 'Hoje', 'Gestão perguntou se termina hoje'],
  [0, 'Conferir validade dos extintores', 'ML', 'Marcos', '24/12', 'São seis: pátio, estoque e recepção'],
  [0, 'Pedir segunda via da nota do compressor', 'GS', 'Gustavo', 'Amanhã'],
  [1, 'Separar cuícas para o pedido de sexta', 'ML', 'Marcos', 'Amanhã', 'Pediu mais 3 dias, a entrega atrasou'],
  [1, 'Fechar a grade de revisões de janeiro', 'RC', 'Renata', '23/12'],
  [2, 'Organizar a bancada de válvulas', 'LL', 'Luiz', 'Amanhã'],
  [3, 'Drenar o compressor', 'ML', 'Marcos', 'Feita hoje'],
  [3, 'Trocar lâmpadas do box 3', 'LL', 'Luiz', 'Feita hoje'],
]
const COLUNAS = ['A fazer', 'Fazendo', 'Em aprovação', 'Concluídas']
const NUMS = [['Da equipe'], ['Recepção', 'phone', 1], ['Socorro 24h', 'phone', 1], ['Por setor'], ['Peças', 'phone', 1], ['Financeiro', 'phone', 1], ['Particular'], ['Meu WhatsApp', 'lock', 0]]
const CONVERSAS = [
  ['JF', 'Jonas Ferraz', 'EXP7B20. Consigo levar amanhã cedo?', '15:21', 'Recepção', 1], ['TH', 'Transportes Horizonte', 'Alguém já saiu?', '15:19', 'Socorro 24h', 1],
  ['CR', 'Cleide Ramos', 'Vocês têm cuíca 30x30 hoje?', '14:58', 'Peças', 1], ['OR', 'Osvaldo Reis', 'Combinado, obrigado', '14:31', 'Recepção', 0], ['FB', 'Frota Bandeirantes', 'Preciso da segunda via do boleto', '11:40', 'Financeiro', 1],
]
const MSGS = [[0, 'Boa tarde. Meu Scania está perdendo ar, o ponteiro cai com o motor desligado', '15:12'], [1, 'Boa tarde, Jonas. Em quanto tempo o ponteiro cai de 8 para 6 bar?', 'IA, 15:12'], [0, 'Uns 10 minutos. E chia atrás da cabine', '15:18'], [1, 'Entendi. Pode ser vazamento no secador de ar ou numa conexão. Qual é a placa?', 'IA, 15:18'], [0, 'EXP7B20. Consigo levar amanhã cedo?', '15:21']]
const SUGESTAO = 'Consegue sim, Jonas. Amanhã às 8h temos vaga. Se puder, venha sem carga. Posso confirmar?'
const CANAIS = [
  ['Recepção', '(11) 4000-0101', 'Equipe', 'Todos que atendem', 1, 'Conectado', 'andando'], ['Socorro 24h', '(11) 4000-0102', 'Equipe', 'Todos que atendem', 1, 'Conectado', 'andando'],
  ['Peças', '(11) 4000-0103', 'Setor', 'Peças atende, Oficina vê', 0, 'Conectado', 'andando'], ['Financeiro', '(11) 4000-0104', 'Setor', 'Só Financeiro', 0, 'Desconectado', 'parado'],
  ['Particular de Gustavo', 'Só o dono vê', 'Particular', 'Só o dono', null, 'Conectado', 'andando'],
]
const SEMANAS = [['05/10', 38], ['12/10', 44], ['19/10', 41], ['26/10', 52], ['02/11', 47], ['09/11', 39], ['16/11', 55], ['23/11', 49], ['30/11', 58], ['07/12', 61], ['14/12', 54], ['21/12', 12]]

/* ---------- telas ---------- */
const linhaOS = (o) => `<tr data-os="${o[0]}" tabindex="0"><td class="c-os"><b>${o[0]}</b></td><td class="c-veic"><b>${o[1]}</b><small>${o[2]}</small></td><td class="c-cli">${o[3]}</td><td class="c-sit"><span class="sit ${o[5]}">${o[4]}</span></td><td class="c-mec">${o[6]}</td><td class="c-ent">${o[7]}</td><td class="c-prev${o[9] ? ' urg' : ''}">${o[8]}${o[9] ? '<small class="urg">Atrasada</small>' : ''}</td><td class="c-val dir">${real(o[10])}</td></tr>`
const cabOS = '<thead><tr><th>OS</th><th>Veículo</th><th>Cliente</th><th>Situação</th><th class="c-mec">Mecânico</th><th class="c-ent">Entrada</th><th>Previsão</th><th class="c-val dir">Valor</th></tr></thead>'
const cham = (c) => `<div class="cham"><button data-c="${c.id}" aria-pressed="${c.id === 'a'}"><span class="l">${c.n}<span class="${c.m ? '' : 'urg'}">${c.q}</span></span><small>${c.t}</small><small>${c.e}</small><span class="m">${c.m ? av(c.m[0]) + c.m[1] : '<span class="sit parado">Sem mecânico</span>'}</span></button>${c.m ? '' : `<div class="despacho"><p>Mecânicos livres, do mais perto ao mais longe</p><ul>${LIVRES.map(([s, n, d]) => `<li>${av(s)}<div>${n}<small>${d}</small></div><button class="bt p" data-r="No sistema, ${n} recebe o chamado no app.">Enviar</button></li>`).join('')}</ul></div>`}</div>`

const TELAS = {
  '/visao-geral': () => `
  <div class="cab"><h1>Visão geral</h1><p>Segunda-feira, 21 de dezembro</p><div class="acoes"><button class="bt pri" data-r="No sistema, abre a recepção do veículo.">Receber veículo</button></div></div>
  <dl class="painel numeros">
    <div><dt>Veículos no pátio</dt><dd>16</dd><small>20 vagas no total</small></div>
    <div><dt>Saídas hoje</dt><dd>5</dd><small class="urg">2 atrasadas</small></div>
    <div><dt>Em aprovação</dt><dd>3</dd><small>R$ 11.480</small></div>
    <div><dt>Esperando peça</dt><dd>3</dd><small>1 chega hoje</small></div>
    <div><dt>Faturado no mês</dt><dd>R$ 127.300</dd><small>Novembro: R$ 190.100</small></div>
  </dl>
  <div class="duas"><div class="pilha">
    <section class="painel"><header><h2>Veículos no pátio</h2><a class="elo" href="#/operacao/ordens-de-servico">Ver todos</a></header><table class="vira curta">${cabOS}<tbody>${OS.slice(0, 7).map(linhaOS).join('')}</tbody></table></section>
    <section class="painel"><header><h2>Faturamento por semana</h2><span class="apoio">Em mil reais</span></header><div class="grafico"><div class="y"><span>75</span><span>50</span><span>25</span><span>0</span></div><div class="barras">${SEMANAS.map(([d, v], i) => `<i style="height:${v / .75}%" class="${i > 10 ? 'hoje' : ''}" title="Semana de ${d}: R$ ${v} mil"></i>`).join('')}</div><div class="eixo">${SEMANAS.map(([d]) => `<span>${d}</span>`).join('')}</div></div></section>
  </div><div class="pilha">
    <section class="painel"><header><h2>Precisa de você</h2></header><ul class="lista">
      <li><div><b>Socorro sem mecânico</b><small class="urg">Osasco, esperando há 14 min</small></div><a class="elo" href="#/sos">Despachar</a></li>
      <li><div><b>OS 4821 passou do prazo</b><small>Falta o checklist de saída</small></div><a class="elo" href="#/operacao/ordens-de-servico">Abrir</a></li>
      <li><div><b>OS 4823 passou do prazo</b><small>A válvula relé chega às 15h</small></div><a class="elo" href="#/operacao/ordens-de-servico">Abrir</a></li>
      <li><div><b>4 conversas sem resposta</b><small>A mais antiga é das 11:40</small></div><a class="elo" href="#/atendimento">Responder</a></li></ul></section>
    <section class="painel"><header><h2>Agenda de hoje</h2></header><ul class="lista">
      <li><time>15:30</time><div><b>Retirada do RSV1J55</b><small>Cleide Ramos</small></div></li><li><time>16:00</time><div><b>Revisão de freios</b><small>Osvaldo Reis, Volvo VM 270</small></div></li><li><time>17:00</time><div><b>Retirada do FTU8A02</b><small>Frota Bandeirantes</small></div></li></ul></section>
    <section class="painel"><header><h2>Estoque abaixo do mínimo</h2></header><table><thead><tr><th>Peça</th><th class="dir">Tem</th><th class="dir">Mínimo</th></tr></thead><tbody><tr><td>Cuíca 30x30</td><td class="dir urg">1</td><td class="dir">6</td></tr><tr><td>Lona 4515 traseira</td><td class="dir urg">4</td><td class="dir">8</td></tr><tr><td>Válvula relé M22</td><td class="dir urg">0</td><td class="dir">2</td></tr></tbody></table></section>
  </div></div>`,

  '/operacao/ordens-de-servico': () => `
  <div class="cab"><h1>Ordens de serviço</h1><div class="acoes"><button class="bt" data-r="No sistema, baixa a planilha com o filtro atual.">Exportar</button><button class="bt pri" data-r="No sistema, abre a recepção do veículo.">Nova OS</button></div></div>
  <div class="com-detalhe"><section class="painel">
    <div class="abas" role="tablist">${[['Todas', ''], ['Diagnóstico', 'Diagnóstico'], ['Em aprovação', 'Em aprovação'], ['Em serviço', 'Em serviço'], ['Esperando peça', 'Esperando peça'], ['Prontas', 'Pronto']].map(([r, f], i) => `<button role="tab" data-f="${f}" aria-selected="${!i}">${r}<span class="cont">${f ? OS.filter((o) => o[4] === f).length : OS.length}</span></button>`).join('')}</div>
    <div class="filtros"><label class="busca">${ic('search')}<input id="fos" placeholder="OS, placa ou cliente" aria-label="Buscar na lista"></label><select id="fmec" aria-label="Mecânico"><option value="">Todos os mecânicos</option>${[...new Set(OS.map((o) => o[6]))].map((m) => `<option>${m}</option>`).join('')}</select></div>
    <table class="vira">${cabOS}<tbody id="linhas"></tbody></table><p class="total"></p>
  </section><aside class="painel detalhe" hidden></aside></div>`,

  '/sos': () => `
  <div class="cab"><h1>Central SOS</h1><div class="resumo"><span class="urg"><b class="urg">1</b> sem mecânico</span><span><b>2</b> a caminho</span><span><b>3</b> mecânicos livres</span></div><div class="acoes"><button class="bt pri" data-r="No sistema, abre o formulário do socorro.">Abrir socorro</button></div></div>
  <div class="sos"><div class="fila"><h2>Esperando mecânico</h2>${cham(CHAMADOS[0])}<h2>A caminho</h2>${CHAMADOS.slice(1).map(cham).join('')}</div>
  <div class="lugar"><div class="mapa"><div class="chapa"><img src="arquivos/mapa-claro.webp" alt="Mapa da Grande São Paulo">
    <svg class="r" viewBox="0 0 1800 1200">${Object.values(ROTAS).map((r) => `<path d="${r.d}" stroke="#fff" stroke-width="11"/><path d="${r.d}" stroke="#0079ad" stroke-width="6"/>`).join('')}</svg></div>
    <div class="zoom"><button class="icone" data-z="1.2" aria-label="Aproximar">${ic('plus')}</button><button class="icone" data-z=".83" aria-label="Afastar">${ic('minus')}</button><button class="icone" data-z="0" aria-label="Enquadrar tudo">${ic('scan')}</button></div>
  </div><div class="legenda"><span class="sit parado">Sem mecânico</span><span class="sit pronto">Com mecânico</span><span class="sit andando">Mecânico a caminho</span><span class="sit">Mecânico livre</span></div></div></div>`,

  '/tarefas': () => `
  <div class="cab"><h1>Tarefas da equipe</h1><div class="acoes"><select id="quem" aria-label="Pessoa"><option value="">Toda a equipe</option>${[...new Set(TAREFAS.map((t) => t[3]))].map((n) => `<option>${n}</option>`).join('')}</select><button class="bt pri" data-r="No sistema, abre o formulário da tarefa.">Nova tarefa</button></div></div><div class="quadro"></div>`,

  '/atendimento': () => `
  <div class="chat"><nav class="nums" aria-label="Números"><button data-n="" aria-pressed="true">${ic('message-circle')}Todas<span class="cont">4</span></button>${NUMS.map(([n, i, q]) => i ? `<button data-n="${n}" aria-pressed="false">${ic(i)}${n}<span class="cont">${q || ''}</span></button>` : `<h3>${n}</h3>`).join('')}<a href="#/atendimento/numeros">${ic('settings-2')}Números</a></nav>
  <div class="convs"><label class="busca">${ic('search')}<input placeholder="Buscar conversa" aria-label="Buscar conversa"></label><div id="convs"></div></div>
  <section class="fio"><header><button class="icone volta" aria-label="Voltar">${ic('arrow-left')}</button>${av('JF')}<div><b>Jonas Ferraz</b><small id="quem-atende">Recepção, IA atendendo</small></div><button class="bt p" id="assumir">Assumir</button></header>
    <div class="msgs"><span class="dia">Hoje</span>${MSGS.map((m) => `<div class="msg ${m[0] ? 'n' : ''}">${m[1]}<small>${m[2]}</small></div>`).join('')}</div>
    <div class="sugestao"><div><b>Resposta sugerida</b>${SUGESTAO}</div><button class="bt p" id="usar">Usar</button></div>
    <form class="escreve"><input aria-label="Mensagem" placeholder="Escreva uma mensagem"><button class="bt pri">Enviar</button></form></section>
  <aside class="ficha"><h3>Cliente</h3>${pares([['Telefone', '(11) 95555-0001'], ['Veículo', 'Scania R 450'], ['Placa', 'EXP7B20'], ['Última OS', '4827']])}<h3>Atendimento</h3>${pares([['Assunto', 'Vazamento de ar'], ['Prioridade', 'Normal'], ['Etapa', 'Qualificando'], ['Responsável', 'Ninguém']])}<div class="pe"><button class="bt" data-r="No sistema, passa a conversa para uma pessoa ou setor.">Transferir</button><button class="bt" data-r="No sistema, abre a recepção com os dados preenchidos.">Abrir OS</button></div></aside></div>`,

  '/atendimento/numeros': () => `
  <div class="cab"><h1>Números de WhatsApp</h1><div class="acoes"><a class="bt" href="#/atendimento">Voltar às conversas</a><button class="bt pri" data-r="No sistema, mostra o QR Code para ler no celular.">Conectar número</button></div></div>
  <section class="painel"><table class="vira"><thead><tr><th>Número</th><th>Tipo</th><th>Quem acessa</th><th>IA responde</th><th>Situação</th></tr></thead><tbody>${CANAIS.map((c) => `<tr><td class="c-veic"><b>${c[0]}</b><small>${c[1]}</small></td><td class="c-rot" data-t="Tipo">${c[2]}</td><td class="c-rot" data-t="Quem acessa">${c[3]}</td><td class="c-rot" data-t="IA responde">${c[4] === null ? 'Não se aplica' : `<button class="chave" role="switch" aria-checked="${!!c[4]}" aria-label="IA responde em ${c[0]}"></button>`}</td><td class="c-sit"><span class="sit ${c[6]}">${c[5]}</span></td></tr>`).join('')}</tbody></table></section>
  <p class="apoio">Cada número é separado dos outros. O número de setor só aparece para os setores escolhidos, e o particular só para o dono.</p>`,

  '/entrar': () => `<div class="casa"><img src="arquivos/tecnoar-negativo.svg" alt="Tecnoar Freios"><p>Sistema da oficina: recepção, ordens de serviço, socorro e atendimento.</p></div>
  <form><h1>Entrar</h1><label>E-mail<input type="email" autocomplete="off"></label><label>Senha<input type="password" autocomplete="off"></label><button class="bt pri">Entrar</button><button type="button" class="elo" style="justify-self:start" data-r="No sistema, envia o link para criar outra senha.">Esqueci a senha</button></form>`,
}

/* ---------- comportamento ---------- */
const LIGAR = {
  '/operacao/ordens-de-servico': () => {
    let f = ''
    const pinta = () => {
      const q = $('#fos').value.toLowerCase(), m = $('#fmec').value
      const l = OS.filter((o) => (!f || o[4] === f) && (!m || o[6] === m) && o.slice(0, 4).join(' ').toLowerCase().includes(q))
      $('#linhas').innerHTML = l.map(linhaOS).join('') || '<tr><td colspan="8">Nenhuma ordem de serviço com este filtro.</td></tr>'
      $('.total').textContent = `${l.length} ${l.length === 1 ? 'ordem' : 'ordens'} de serviço`
    }
    $$('.abas button').forEach((b) => b.onclick = () => { $$('.abas button').forEach((x) => x.setAttribute('aria-selected', x === b)); f = b.dataset.f; pinta() })
    $('#fos').oninput = $('#fmec').onchange = pinta
    pinta()
  },
  '/sos': () => {
    const ch = $('.chapa'), q = $('.mapa')
    const ponta = (k, fim) => { const n = ROTAS[k].d.match(/[\d.]+/g).map(Number); return fim ? n.slice(-2) : n.slice(0, 2) }
    const gota = ([x, y], c, i) => `<span class="pino ${c}" style="left:${x}px;top:${y}px"><svg viewBox="0 0 32 40"><path d="M16 38.5C14 34.6 2 26 2 15.5a14 14 0 0 1 28 0C30 26 18 34.6 16 38.5Z"/></svg>${ic(i)}</span>`
    const mec = ([x, y], s, c = '') => `<span class="mec ${c}" style="left:${x}px;top:${y}px">${s}</span>`
    ch.insertAdjacentHTML('beforeend', gota([352, 575], 'parado', 'truck') + mec([640, 600], 'RN', 'livre') + ['r1', 'r2'].map((r, i) => gota(ponta(r, 1), '', ['disc-3', 'circle-dot'][i]) + mec(ponta(r), ['ML', 'LL'][i]) + `<span class="tempo" style="left:${ROTAS[r].meio[0]}px;top:${ROTAS[r].meio[1]}px">${['15 min', '31 min'][i]} <span>${['6,9 km', '24 km'][i]}</span></span>`).join(''))
    // enquadra os pinos (x 330 a 1520, y 260 a 920) no espaço disponível
    let z = 1
    const por = () => {
      if (!ch.isConnected) return removeEventListener('resize', por)
      const w = q.clientWidth, h = q.clientHeight, e = Math.max(w / 1800, h / 1200, Math.min(w / 1330, h / 760)) * z
      ch.style.transform = `translate(-50%,-50%) translate(${-(925 - 900) * e}px,${-(590 - 600) * e}px) scale(${e})`
      $$('.pino,.mec,.tempo', ch).forEach((n) => { n.style.scale = 1 / e; n.style.transformOrigin = n.matches('.pino') ? '50% 100%' : n.matches('.tempo') ? '0 0' : '50% 50%' })
    }
    por(); addEventListener('resize', por)
    $$('[data-z]').forEach((b) => b.onclick = () => { z = +b.dataset.z ? Math.min(2.2, Math.max(1, z * b.dataset.z)) : 1; por() })
    $$('[data-c]').forEach((b) => b.onclick = () => { $$('[data-c]').forEach((x) => x.setAttribute('aria-pressed', x === b)); $('.despacho').hidden = b.dataset.c !== 'a' })
  },
  '/tarefas': () => {
    const q = $('.quadro'); let pega
    const pinta = () => {
      const p = $('#quem').value
      q.innerHTML = COLUNAS.map((c, i) => { const l = TAREFAS.filter((t) => t[0] === i && (!p || t[3] === p)); return `<section class="coluna" data-i="${i}"><h2>${c}<span class="cont">${l.length}</span></h2><div class="cartoes">${l.map((t) => `<article class="cartao" draggable="true" data-t="${TAREFAS.indexOf(t)}"><p>${t[1]}</p>${t[5] ? `<p class="nota">${t[5]}</p>` : ''}<div class="b">${av(t[2])}${t[3]}<time class="${t[6] && i < 3 ? 'urg' : ''}">${(i < 3 && t[6]) || t[4]}</time></div><select aria-label="Mover tarefa">${COLUNAS.map((n, j) => `<option value="${j}" ${j === i ? 'selected' : ''}>${n}</option>`).join('')}</select></article>`).join('') || '<p class="apoio">Nenhuma tarefa</p>'}</div></section>` }).join('')
      $$('.cartao').forEach((c) => { c.ondragstart = () => pega = TAREFAS[c.dataset.t]; $('select', c).onchange = (e) => { TAREFAS[c.dataset.t][0] = +e.target.value; const x = q.scrollLeft; pinta(); q.scrollLeft = x; recado(`Movida para ${COLUNAS[e.target.value]}`) } })
      $$('.coluna').forEach((c) => { c.ondragover = (e) => { e.preventDefault(); c.classList.add('sobre') }; c.ondragleave = (e) => c.contains(e.relatedTarget) || c.classList.remove('sobre'); c.ondrop = () => { pega[0] = +c.dataset.i; pinta() } })
    }
    $('#quem').onchange = pinta; pinta()
  },
  '/atendimento': () => {
    const pinta = (n) => $('#convs').innerHTML = CONVERSAS.filter((c) => !n || c[4] === n).map((c) => `<button class="conv ${c[5] ? 'nova' : ''}" aria-pressed="${c[0] === 'JF'}">${av(c[0])}<div><div class="l"><b>${c[1]}</b><time>${c[3]}</time></div><p>${c[2]}</p><small>${c[4]}</small></div></button>`).join('') || '<p class="apoio" style="padding:16px">Nenhuma conversa neste número.</p>'
    pinta('')
    $$('.nums button').forEach((b) => b.onclick = () => { $$('.nums button').forEach((x) => x.setAttribute('aria-pressed', x === b)); pinta(b.dataset.n) })
    $('#convs').onclick = (e) => { const c = e.target.closest('.conv'); if (!c) return; if (!c.textContent.includes('Jonas')) return recado('No protótipo, só a conversa do Jonas abre.'); $('.chat').classList.add('lendo') }
    $('.volta').onclick = () => $('.chat').classList.remove('lendo')
    $('#usar').onclick = () => { $('.escreve input').value = SUGESTAO; $('.escreve input').focus() }
    const assumir = () => { $('#assumir').hidden = $('.sugestao').hidden = true; $('#quem-atende').textContent = 'Recepção, você está atendendo' }
    $('#assumir').onclick = assumir
    $('.escreve').onsubmit = (e) => { e.preventDefault(); const i = $('.escreve input'); if (!i.value.trim()) return; const m = document.createElement('div'); m.className = 'msg n'; m.textContent = i.value; m.insertAdjacentHTML('beforeend', '<small>Você, agora</small>'); $('.msgs').append(m); m.scrollIntoView(); i.value = ''; assumir() }
  },
  '/atendimento/numeros': () => $$('.chave').forEach((c) => c.onclick = () => c.setAttribute('aria-checked', c.getAttribute('aria-checked') !== 'true')),
  '/entrar': () => $('.entrar form').onsubmit = (e) => { e.preventDefault(); location.hash = '#/visao-geral' },
}
function abrirOS(id) {
  const o = OS.find((x) => x[0] === id), d = $('.detalhe')
  if (!d) { location.hash = '#/operacao/ordens-de-servico'; return setTimeout(() => abrirOS(id), 60) }
  $$('[data-os]').forEach((l) => l.setAttribute('aria-selected', l.dataset.os === id))
  d.hidden = false; d.parentNode.classList.add('aberto')
  const itens = o[10] ? [['Mão de obra', .35], ['Peças', .65]] : []
  d.innerHTML = `<div class="t"><div><h2>OS ${o[0]}</h2><span class="sit ${o[5]}">${o[4]}</span></div><button class="icone" id="fecha" aria-label="Fechar">${ic('x')}</button></div>
  <ol class="etapas">${['Recepção', 'Entrada', 'Serviço', 'Saída', 'Entrega'].map((e, i) => `<li class="${i < o[11] - 1 ? 'f' : i === o[11] - 1 ? 'a' : ''}">${e}</li>`).join('')}</ol>
  ${pares([['Cliente', o[3]], ['Veículo', o[2]], ['Placa', o[1]], ['Mecânico', o[6]], ['Entrada', o[7]], ['Previsão', o[9] ? `<span class="urg">${o[8]}, atrasada</span>` : o[8]]])}
  <h3 class="subt">Orçamento</h3><ul class="itens">${itens.length ? itens.map(([n, p]) => `<li><span>${n}</span><span>${real(o[10] * p)}</span></li>`).join('') + `<li class="soma"><span>Total</span><span>${real(o[10])}</span></li>` : '<li>Ainda sem orçamento</li>'}</ul>
  <div class="pe"><button class="bt" data-r="No sistema, abre a impressão.">Imprimir</button><button class="bt pri" data-r="No sistema, abre a OS completa.">Abrir OS</button></div>`
  $('#fecha').onclick = () => { d.hidden = true; d.parentNode.classList.remove('aberto'); $$('[data-os]').forEach((l) => l.removeAttribute('aria-selected')) }
}

/* ---------- casca ---------- */
const menu = MENU.map(([g, i]) => [g, [...i]])
menu[0][1].splice(1, 0, ['Atendimento', '/atendimento', 'message-circle'])
const CONTA = { '/atendimento': ['4', ''], '/sos': ['1', 'urgente'] }
const abertos = new Set([menu[0][0], menu[1][0], 'Operação'])
function lado(rota) {
  menu.forEach(([g, i]) => i.some((x) => x[1] === rota) && abertos.add(g))
  const rol = $('#lado nav')?.scrollTop ?? 0
  $('#lado').innerHTML = `<a class="logo" href="#/visao-geral"><img src="arquivos/tecnoar-negativo.svg" alt="Tecnoar Freios"></a><nav>${menu.map(([g, itens]) => `<button class="grupo" data-g="${g}" aria-expanded="${abertos.has(g)}">${g}${ic('chevron-right')}</button><ul ${abertos.has(g) ? '' : 'hidden'}>${itens.map(([n, r, i, s]) => { const t = n.replace(/^\d\d /, ''); return `<li><a class="${s ? 'sub' : ''}" title="${t}" href="#${r}" ${r === rota ? 'aria-current="page"' : ''}>${s ? '' : ic(i)}${t}${CONTA[r] ? `<b class="${CONTA[r][1]}">${CONTA[r][0]}</b>` : ''}</a></li>` }).join('')}</ul>`).join('')}</nav><p class="rodape">Protótipo com dados de exemplo</p>`
  $('#lado nav').scrollTop = rol
  $$('.grupo').forEach((b) => b.onclick = () => { const a = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', a); b.nextElementSibling.hidden = !a; abertos[a ? 'add' : 'delete'](b.dataset.g) })
  $('#pe').innerHTML = [['Início', '/visao-geral', 'layout-dashboard'], ['OS', '/operacao/ordens-de-servico', 'file-text'], ['SOS', '/sos', 'siren', 1], ['Conversas', '/atendimento', 'message-circle', 1]].map(([n, r, i, p]) => `<a href="#${r}" ${rota === r ? 'aria-current="page"' : ''}>${ic(i)}${n}${p ? '<i></i>' : ''}</a>`).join('') + `<button data-menu>${ic('menu')}Menu</button>`
}
$('#topo').innerHTML = `<label class="busca">${ic('search')}<input placeholder="Cliente, placa, OS ou peça" aria-label="Buscar"></label><div class="fim"><button class="icone" id="tema" aria-label="Trocar tema">${ic('moon')}</button><button class="icone" aria-label="Avisos" data-r="No sistema, abre a central de avisos.">${ic('bell')}<i></i></button><a class="pessoa" href="#/entrar" title="Ver a tela de entrada">${av('GS')}<div>Gustavo<small>Gestão</small></div></a></div>`
$('#tema').onclick = () => { const h = document.documentElement; h.dataset.tema = h.dataset.tema === 'claro' ? 'escuro' : 'claro' }
const fecharMenu = () => { document.body.classList.remove('menu-aberto'); $('#veu').hidden = true }
$('#veu').onclick = fecharMenu
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-menu]')) { document.body.classList.add('menu-aberto'); $('#veu').hidden = false; return }
  const r = e.target.closest('[data-r]'); if (r) return recado(r.dataset.r)
  const l = e.target.closest('[data-os]'); if (l) abrirOS(l.dataset.os)
})
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset?.os) abrirOS(e.target.dataset.os); if (e.key === 'Escape') { fecharMenu(); $('#fecha')?.click() } })
const CHEIA = { '/sos': 'cheia', '/tarefas': 'cheia tar', '/atendimento': 'cheia at', '/entrar': 'entrar' }
function ir() {
  const rota = location.hash.slice(1) || '/visao-geral', p = $('#pag')
  const nome = menu.flatMap((g) => g[1]).find((x) => x[1] === rota)?.[0].replace(/^\d\d /, '')
  lado(rota); fecharMenu()
  document.body.classList.toggle('entrando', rota === '/entrar')
  p.className = CHEIA[rota] ?? ''
  p.innerHTML = (TELAS[rota] ?? (() => `<div class="cab"><h1>${nome ?? 'Tela'}</h1></div><p class="apoio">Esta tela não faz parte do protótipo. Ela segue o padrão das Ordens de serviço: lista, filtros e detalhe ao lado.</p>`))()
  LIGAR[rota]?.(); scrollTo(0, 0)
}
addEventListener('hashchange', ir); ir()
