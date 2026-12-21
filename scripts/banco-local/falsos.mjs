// O mundo lá fora, de mentira: servidor de WhatsApp (Evolution) e provedor de
// IA. Guardam tudo na memória para o teste conferir o que "saiu" para o cliente.
//
// Controles de teste, em POST /_falso/teste:
//   { acao: 'parear', instancia, telefone, nome }      alguém leu o QR Code
//   { acao: 'mensagem', instancia, de, nome, texto|conteudo, minha, id, chave }
//   { acao: 'enviadas', instancia }                     o que o cliente recebeu
//   { acao: 'falhar', whatsapp: true|false, ia: true|false }

const SVG = (t) => `data:image/svg+xml;base64,${Buffer.from(t).toString('base64')}`

/** Desenho com cara de QR. Não abre nada: é só para a tela ter o que mostrar. */
function qrDeMentira(semente) {
  let s = [...semente].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)
  const sorteio = () => ((s = (s * 1103515245 + 12345) >>> 0) >>> 16) & 1
  const olho = (x, y) => `<path d="M${x} ${y}h7v7h-7zM${x + 1} ${y + 1}v5h5v-5zM${x + 2} ${y + 2}h3v3h-3z" fill-rule="evenodd"/>`
  let p = ''
  for (let y = 0; y < 25; y++) for (let x = 0; x < 25; x++) if (!((x < 8 || x > 16) && y < 8) && !(x < 8 && y > 16) && sorteio()) p += `M${x} ${y}h1v1h-1z`
  return SVG(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 29 29"><path fill="#fff" d="M-2-2h29v29h-29z"/><path d="${p}"/>${olho(0, 0)}${olho(18, 0)}${olho(0, 18)}</svg>`)
}

export function criarFalsos() {
  const instancias = new Map()
  const enviadas = []
  const pedidosIa = []
  const falhar = { whatsapp: false, ia: false }
  let contador = 0

  /* ── WhatsApp ── */
  async function entregarAoWebhook(i, evento, data, segredo) {
    const r = await fetch(i.webhook.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...i.webhook.headers, ...(segredo ? { apikey: segredo } : {}) },
      body: JSON.stringify({ event: evento, instance: i.nome, data }),
    })
    return { status: r.status, corpo: await r.text() }
  }

  function evolution(metodo, caminho, busca, corpo, cab) {
    if (cab.apikey !== 'chave-local') return { status: 401, json: { message: 'Unauthorized' } }
    const [area, acao, nome] = caminho.split('/').filter(Boolean).map(decodeURIComponent)
    if (area === 'instance' && acao === 'create') {
      if (instancias.has(corpo.instanceName)) return { status: 403, json: { response: { message: 'Já existe' } } }
      instancias.set(corpo.instanceName, { nome: corpo.instanceName, estado: 'connecting', telefone: null, perfil: null, webhook: null })
      return { status: 201, json: { instance: { instanceName: corpo.instanceName }, qrcode: { base64: qrDeMentira(corpo.instanceName) } } }
    }
    const i = instancias.get(nome ?? busca.get('instanceName'))
    if (!i) return { status: 404, json: { response: { message: 'The instance does not exist' } } }
    if (area === 'instance') {
      if (acao === 'connectionState') return { status: 200, json: { instance: { state: i.estado } } }
      if (acao === 'fetchInstances') return { status: 200, json: [{ ownerJid: i.telefone && `${i.telefone}@s.whatsapp.net`, profileName: i.perfil }] }
      if (acao === 'connect') {
        if (i.estado === 'open') return { status: 200, json: { instance: { state: 'open' } } }
        i.estado = 'connecting'
        const numero = busca.get('number')
        return { status: 200, json: { base64: qrDeMentira(nome + contador++), pairingCode: numero ? 'TCNR4821' : null } }
      }
      if (acao === 'logout') {
        Object.assign(i, { estado: 'close', telefone: null, perfil: null })
        return { status: 200, json: {} }
      }
      if (acao === 'delete') return { status: instancias.delete(nome) ? 200 : 404, json: {} }
    }
    if (area === 'webhook') {
      i.webhook = corpo.webhook
      return { status: 200, json: {} }
    }
    if (acao === 'fetchProfilePictureUrl') return { status: 404, json: {} }
    if (acao === 'sendPresence') return { status: 200, json: {} }
    if (falhar.whatsapp || i.estado !== 'open') return { status: 400, json: { message: 'Connection Closed' } }
    const id = `SAIDA${++contador}`
    enviadas.push({ id, instancia: nome, acao, para: corpo.number, texto: corpo.text ?? corpo.caption ?? null, corpo })
    if (area === 'message' && acao.startsWith('send') && acao !== 'sendReaction' && i.webhook) {
      // O aparelho devolve o eco do que saiu e, depois, a confirmação de entrega.
      const chave = { id, fromMe: true, remoteJid: `${corpo.number}@s.whatsapp.net` }
      setTimeout(() => {
        entregarAoWebhook(i, 'messages.upsert', { key: chave, message: { conversation: corpo.text ?? '' } })
          .then(() => entregarAoWebhook(i, 'messages.update', [{ key: chave, status: 'DELIVERY_ACK' }]))
          .catch(() => {})
      }, 150)
    }
    return { status: 201, json: { key: { id } } }
  }

  /* ── IA ── */
  // Regras simples no lugar do modelo: o teste confere o que o sistema FAZ com
  // a resposta, não a inteligência dela.
  function decidir(texto) {
    const base = {
      reply: '', reply_partes: [], intent: 'duvida', category: 'geral', priority: 'normal', confidence: 0.9, summary: '', escalate: false,
      escalation_reason: null, funnel_stage: 'qualificando', lead_temperature: 'morno', unanswered_question: null, tags: [], customer_fields: [],
      sistema: 'freios', componentes: [], sintoma: null, veiculo_parado: null, risco_seguranca: false,
    }
    const t = texto.toLowerCase()
    if (/sem freio|dutra|acidente/.test(t))
      return { ...base, reply_partes: ['Entendi, isso é urgente.', 'Encoste em local seguro e ligue o pisca-alerta. Já estou chamando a equipe.'], priority: 'emergencia', risco_seguranca: true, summary: 'Caminhão sem freio na estrada.', funnel_stage: 'precisa_socorro', componentes: ['cuica'], sintoma: 'sem freio', veiculo_parado: true }
    if (/garantia/.test(t))
      return { ...base, reply_partes: ['Vou confirmar isso com a equipe e já te respondo.'], confidence: 0.4, unanswered_question: 'Qual a garantia do recondicionamento de cuíca?', summary: 'Perguntou da garantia.' }
    if (/atendente|pessoa/.test(t))
      return { ...base, reply_partes: ['Claro, já te passo para a equipe.'], escalate: true, escalation_reason: 'O cliente pediu uma pessoa.', summary: 'Pediu para falar com uma pessoa.' }
    return {
      ...base, reply_partes: ['Olá! Aqui é o atendimento da Tecnoar.', 'Me conta: qual o veículo e o que está acontecendo com o freio?'],
      summary: 'Primeiro contato sobre freios.', customer_fields: /placa (\w{7})/.test(t) ? [{ key: 'placa', label: 'Placa', value: t.match(/placa (\w{7})/)[1].toUpperCase(), confidence: 0.95 }] : [],
    }
  }
  function ia(servico, corpo) {
    pedidosIa.push({ servico, corpo })
    if (falhar.ia) return { status: 503, json: { error: { message: 'Sobrecarregado' } } }
    const mensagens = corpo.messages ?? corpo.contents ?? []
    const pergunta = JSON.stringify(mensagens.at(-1) ?? '')
    const ultima = pergunta.split(/cliente:/i).at(-1)
    const o = decidir(ultima)
    o.reply = o.reply_partes.join(' ')
    const texto = JSON.stringify(o)
    if (servico === 'api.anthropic.com')
      return { status: 200, json: { content: corpo.tools ? [{ type: 'tool_use', input: o }] : [{ type: 'text', text: texto }], stop_reason: 'end_turn', usage: { input_tokens: 1200, output_tokens: 180 } } }
    if (servico === 'api.openai.com')
      return { status: 200, json: { choices: [{ message: { content: texto }, finish_reason: 'stop' }], usage: { prompt_tokens: 1200, completion_tokens: 180 } } }
    return { status: 200, json: { candidates: [{ content: { parts: [{ text: texto }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 1200, candidatesTokenCount: 180 } } }
  }

  /* ── controles ── */
  async function teste(c) {
    const i = instancias.get(c.instancia)
    if (c.acao === 'falhar') return Object.assign(falhar, { whatsapp: !!c.whatsapp, ia: !!c.ia })
    if (c.acao === 'enviadas') return enviadas.filter((e) => !c.instancia || e.instancia === c.instancia)
    if (c.acao === 'pedidos_ia') return pedidosIa
    if (c.acao === 'instancias') return [...instancias.values()]
    if (!i) throw Object.assign(new Error('instância não existe'), { status: 404 })
    if (c.acao === 'parear') return Object.assign(i, { estado: 'open', telefone: c.telefone, perfil: c.nome ?? null })
    if (c.acao === 'status') return entregarAoWebhook(i, 'messages.update', [{ key: { id: c.id }, status: c.status }])
    if (c.acao === 'mensagem')
      return entregarAoWebhook(i, 'messages.upsert', {
        key: { id: c.id ?? `ENTRADA${++contador}`, fromMe: !!c.minha, remoteJid: c.chat ?? `${c.de}@s.whatsapp.net` },
        pushName: c.nome, message: c.conteudo ?? { conversation: c.texto },
      }, c.chave)
    throw Object.assign(new Error('controle desconhecido'), { status: 400 })
  }

  return async (metodo, url, corpo, cab) => {
    const [, , parte, resto] = url.pathname.match(/^\/(_falso)\/(\w+)(\/.*)?$/) ?? []
    if (parte === 'teste') return { status: 200, json: await teste(corpo) }
    if (parte === 'ia') return ia(resto.split('/')[1], corpo ?? {})
    if (parte === 'evolution') return evolution(metodo, resto, url.searchParams, corpo ?? {}, cab)
    return { status: 404, json: {} }
  }
}
