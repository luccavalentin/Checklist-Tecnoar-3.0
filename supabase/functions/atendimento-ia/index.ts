import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import {
  carregarConfiguracao, carregarRespostas, limiteEstourado, selecionarFaq, type Configuracao,
} from '../_compartilhado/atendimento/base.ts'
import { canalDaConversa, sinalizarDigitando } from '../_compartilhado/atendimento/canal.ts'
import { entregar } from '../_compartilhado/atendimento/envio.ts'
import {
  atender, avisar, chamarIa, conferir, ehInterna, emSegundoPlano, exigir, Recusa, servico,
} from '../_compartilhado/atendimento/http.ts'
import { lerMidiasPendentes, precisaDeLeitura, type MediaMessage } from '../_compartilhado/atendimento/midia.ts'
import {
  buildSystemPrompt, buildUserPrompt, callAi, cortarNoLimite, runAi, type AiOutcome, type AiProviderName, type Cadastro, type ConversationTurn,
} from '../_compartilhado/atendimento/motor.ts'
import { acionarPlantao, carregarPlantao } from '../_compartilhado/atendimento/plantao.ts'

/**
 * Atendimento com IA.
 *
 *   responder  responde a conversa (chamado pelo webhook ou por quem atende)
 *   simular    mesma IA, mesma base, sem gravar conversa nem mandar WhatsApp
 *   testar     confere chave e modelo de um provedor
 *
 * Nunca responde com a IA desligada na conversa ou na oficina.
 */

/**
 * Ninguém escreve no WhatsApp em turnos: manda "oi", depois "travou o freio na
 * Dutra", depois a localização. Esperar alguns segundos junta a rajada.
 */
const JANELA_RAJADA_MS = 6_000
const MAX_EXTENSOES = 2
const MAX_PASSOS = 3
/**
 * A trava da conversa vence em 2 minutos (atendimento_travar_ia). Pior caso:
 * 18 s de rajada + 30 s até a última volta + 40 s de chamada + 7 s de pausas.
 * Subir qualquer um destes números exige subir a trava junto.
 */
const PRAZO_TOTAL_MS = 30_000
const TETO_DIGITACAO_MS = 7_000

const espera = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

atender(async (corpo, req) => {
  if (corpo.acao === 'testar') return await testar(req, corpo)
  if (corpo.acao === 'simular') return await simular(req, corpo)
  if (corpo.acao === 'responder') {
    if (!ehInterna(req)) await exigir(req, 'criar')
    if (typeof corpo.conversaId !== 'string') throw new Recusa('Informe a conversa.')
    return await responder(servico(), corpo.conversaId)
  }
  throw new Recusa('Ação desconhecida.')
})

/* ------------------------------------------------------------- responder */

async function iaPodeFalar(admin: SupabaseClient, id: string): Promise<boolean> {
  const { data } = await admin.from('atendimento_conversas').select('ia_ligada, status').eq('id', id).maybeSingle()
  return Boolean(data?.ia_ligada && data.status !== 'concluido')
}

async function ultimaDoCliente(admin: SupabaseClient, id: string): Promise<number> {
  const { data } = await admin.from('atendimento_mensagens').select('sequencia').eq('conversa_id', id).eq('direcao', 'entrada')
    .order('sequencia', { ascending: false }).limit(1).maybeSingle()
  return Number(data?.sequencia ?? 0)
}

async function encaminhar(admin: SupabaseClient, id: string, motivo: string) {
  conferir(await admin.rpc('atendimento_encaminhar', { p_id: id, p_motivo: motivo }))
}

async function responder(admin: SupabaseClient, id: string): Promise<unknown> {
  if (!(await iaPodeFalar(admin, id))) return { pulou: 'ia_desligada_na_conversa' }
  const config = await carregarConfiguracao(admin)
  if (!config.settings.ia_ativa) return { pulou: 'ia_desligada' }
  const canal = await canalDaConversa(admin, id)
  if (!canal?.ia_ativa || canal.tipo === 'particular') return { pulou: 'numero_sem_ia' }
  // Cada número tem o seu assunto: o do Financeiro não atende como o da Recepção.
  if (canal.orientacao)
    config.settings.contexto = [config.settings.contexto, `SOBRE ESTE NÚMERO (${canal.nome}): ${canal.orientacao}`].filter(Boolean).join('\n\n')
  if (!config.primario && !config.reserva) {
    await encaminhar(admin, id, 'A IA está ligada, mas nenhum provedor tem chave em Integrações.')
    return { pulou: 'sem_provedor' }
  }
  if (!conferir(await admin.rpc('atendimento_travar_ia', { p_id: id }))) return { pulou: 'em_andamento' }

  const comecou = Date.now()
  let vista = 0
  let resposta: unknown = null
  try {
    // Cada mensagem nova estica a janela, até o teto.
    let antes = await ultimaDoCliente(admin, id)
    for (let i = 0; i <= MAX_EXTENSOES; i++) {
      await espera(JANELA_RAJADA_MS)
      const agora = await ultimaDoCliente(admin, id)
      if (agora === antes) break
      antes = agora
    }
    // Mensagem que chega enquanto a IA responde precisa de resposta também: é
    // ali que aparece "estou sem freio".
    for (let passo = 1; passo <= MAX_PASSOS; passo++) {
      const r = await executar(admin, id, config)
      vista = r.vista
      resposta = r.resposta
      if (Date.now() - comecou > PRAZO_TOTAL_MS) break
      if ((await ultimaDoCliente(admin, id)) <= vista || !(await iaPodeFalar(admin, id))) break
    }
  } finally {
    await admin.from('atendimento_conversas').update({ ia_trava_em: null }).eq('id', id)
  }
  // Quem chegou com a trava ainda fechada desistiu contando com esta execução.
  if ((await ultimaDoCliente(admin, id)) > vista && (await iaPodeFalar(admin, id))) await emSegundoPlano(chamarIa(id))
  return resposta
}

const MARCADOR: Record<string, string> = {
  audio: '[o cliente enviou um áudio que não foi possível transcrever]',
  imagem: '[o cliente enviou uma foto que não foi possível analisar]',
  video: '[o cliente enviou um vídeo]',
  documento: '[o cliente enviou um documento]',
  figurinha: '[o cliente enviou uma figurinha]',
  localizacao: '[o cliente enviou a localização dele]',
  contato: '[o cliente enviou um contato]',
}

async function executar(
  admin: SupabaseClient, id: string, { settings, knowledge, primario, reserva }: Configuracao,
): Promise<{ vista: number; resposta: unknown }> {
  const { data: conversa } = await admin.from('atendimento_conversas').select('id, contato_id, resumo').eq('id', id).single()
  const contatoId = conversa!.contato_id as string
  const [{ data: contato }, { data: dados }, { data: mensagens }, { data: cadastro }, plantao, { faq, etiquetas }] = await Promise.all([
    admin.from('atendimento_contatos').select('nome, telefone').eq('id', contatoId).single(),
    admin.from('atendimento_contato_dados').select('chave, rotulo, valor, origem').eq('contato_id', contatoId),
    admin.from('atendimento_mensagens')
      .select('id, sequencia, direcao, autor, tipo, texto, transcricao, arquivo, arquivo_mime, status, apagada_em')
      .eq('conversa_id', id).order('sequencia', { ascending: false }).limit(20),
    admin.rpc('atendimento_cadastro', { p_contato: contatoId }),
    carregarPlantao(admin),
    carregarRespostas(admin),
  ])
  const emOrdem = (mensagens ?? []).slice().reverse()
  const vista = Math.max(0, ...emOrdem.filter((m) => m.direcao === 'entrada').map((m) => Number(m.sequencia)))

  // Áudio e foto viram texto antes de montar o histórico. A IA sabe que foi
  // ouvido, não escrito: transcrição erra nome e placa.
  const lidas = await lerMidiasPendentes(admin, [primario, reserva], emOrdem as unknown as MediaMessage[])
  const turnos: ConversationTurn[] = []
  let ilegivel = false
  for (const m of emOrdem) {
    // O que o cliente não recebeu não faz parte da conversa.
    if (m.apagada_em || m.status === 'falhou') continue
    const lido = lidas.get(m.id) ?? m.transcricao
    const texto = m.texto?.trim() ||
      (lido ? `${m.tipo === 'audio' ? '(áudio transcrito)' : '(foto enviada pelo cliente)'} ${lido}` : null) ||
      (m.direcao === 'entrada' ? MARCADOR[m.tipo] : null)
    if (!texto) continue
    if (m.direcao === 'entrada') ilegivel = precisaDeLeitura(m as unknown as MediaMessage) && !lidas.has(m.id)
    turnos.push({ role: m.direcao === 'entrada' ? 'cliente' : m.autor === 'ia' ? 'ia' : 'atendente', text: texto })
  }
  const ultima = turnos.at(-1)
  if (ultima?.role !== 'cliente') return { vista, resposta: { pulou: 'nada_a_responder' } }

  // A palavra do cliente vale por si só, mesmo com a IA errando ou fora do ar.
  const pediuSocorro = /emerg[eê]nc|socorro|acidente/i.test(ultima.text)
  const chamarPlantao = (resumo: string) =>
    acionarPlantao(admin, { conversaId: id, cliente: contato!.nome, telefone: contato!.telefone, resumo, plantao })
  const socorroSemIa = () => (pediuSocorro ? chamarPlantao(`O cliente escreveu: "${ultima.text.slice(0, 300)}"`) : null)

  const estouro = await limiteEstourado(admin, id, settings)
  if (estouro) {
    await socorroSemIa()
    await encaminhar(admin, id, estouro)
    return { vista, resposta: { pulou: 'limite', motivo: estouro } }
  }

  const r = await runAi(
    primario,
    reserva,
    buildSystemPrompt({
      settings,
      customer: { name: contato!.nome, phone: contato!.telefone },
      cadastro: cadastro as Cadastro | null,
      knownFields: (dados ?? []).map((d) => ({ label: d.rotulo, value: d.valor })),
      previousSummary: conversa!.resumo,
      turns: turnos,
      emergencyContact: plantao[0] ?? null,
      knowledge,
      faq: selecionarFaq(faq, ultima.text),
      tags: etiquetas.map((e) => ({ name: e.nome, description: e.descricao })),
    }),
    buildUserPrompt(turnos),
    settings.max_caracteres,
  )
  const execucao = {
    conversa_id: id,
    provedor: r.provider ?? null,
    modelo: r.model ?? null,
    usou_reserva: r.usedFallback,
    duracao_ms: r.latencyMs,
    tokens_entrada: r.inputTokens ?? null,
    tokens_saida: r.outputTokens ?? null,
  }

  if (!r.ok || !r.outcome) {
    const erro = r.error ?? 'Falha na IA.'
    await admin.from('atendimento_execucoes').insert({ ...execucao, ok: false, erro })
    await socorroSemIa()
    await avisar(admin, null, 'A IA do atendimento não está respondendo', erro, 'configurar')
    await encaminhar(admin, id, 'A IA não conseguiu responder.')
    return { vista, resposta: { ok: false, erro } }
  }

  const o = r.outcome
  if (pediuSocorro || o.risco_seguranca) {
    o.priority = 'emergencia'
    o.escalate = true
  }

  // Alguém pode ter assumido enquanto a IA pensava: aí a palavra é da pessoa.
  if (!(await iaPodeFalar(admin, id))) {
    await admin.from('atendimento_execucoes').insert({ ...execucao, ok: true, motivo: 'Alguém assumiu antes do envio.' })
    return { vista, resposta: { pulou: 'assumida_durante' } }
  }

  // O cliente vem primeiro; a papelada fica para depois.
  const erroEnvio = settings.responde_sozinha && o.reply ? await falar(admin, id, contato!.telefone, o, settings.max_caracteres) : null

  if (o.priority === 'emergencia') {
    const n = await chamarPlantao(o.summary)
    if (n) await admin.from('atendimento_eventos').insert({ conversa_id: id, tipo: 'plantao', texto: `Plantão avisado no WhatsApp (${n})` })
  }

  const motivo = erroEnvio
    ? `A resposta da IA não saiu: ${erroEnvio}`
    : ilegivel
      ? 'O cliente enviou um arquivo que a IA não conseguiu ler.'
      : o.priority === 'emergencia'
        ? `Emergência: ${o.summary}`
        : o.escalate
          ? o.escalation_reason || 'A IA pediu uma pessoa.'
          : o.confidence < settings.confianca_minima
            ? 'A IA não teve segurança na resposta.'
            : !settings.responde_sozinha
              ? 'A IA deixou uma sugestão de resposta para conferir.'
              : null

  conferir(await admin.from('atendimento_conversas').update({
    resumo: o.summary || conversa!.resumo,
    intencao: o.intent,
    confianca: o.confidence,
    prioridade: o.priority,
    ...(o.funnel_stage ? { etapa: o.funnel_stage } : {}),
    temperatura: o.lead_temperature,
    sistema: o.sistema,
    componentes: o.componentes,
    sintoma: o.sintoma,
    veiculo_parado: o.veiculo_parado,
    risco_seguranca: o.risco_seguranca,
    updated_at: new Date().toISOString(),
  }).eq('id', id))
  if (motivo) await encaminhar(admin, id, motivo)
  // Quem está na fila de gente só sai dela por gente.
  else await admin.from('atendimento_conversas').update({ status: 'ia' }).eq('id', id).eq('status', 'novo')

  await registrar(admin, id, contatoId, contato!.nome, o, dados ?? [], etiquetas)
  await admin.from('atendimento_execucoes').insert({
    ...execucao,
    ok: true,
    intencao: o.intent,
    sistema: o.sistema,
    prioridade: o.priority,
    confianca: o.confidence,
    resposta: o.reply,
    encaminhou: Boolean(motivo),
    motivo,
  })
  return { vista, resposta: { ok: true, encaminhou: Boolean(motivo), motivo, erroEnvio } }
}

/** Manda a resposta em partes, com pausa de quem digita. Devolve o erro da primeira. */
async function falar(admin: SupabaseClient, id: string, telefone: string, o: AiOutcome, limite: number): Promise<string | null> {
  const partes = o.reply_partes.length ? o.reply_partes : [o.reply]
  const canal = await canalDaConversa(admin, id)
  let gasto = 0
  for (const [i, parte] of partes.entries()) {
    if (i > 0) {
      const pausa = Math.min(700 + parte.length * 45, 3_200, Math.max(0, TETO_DIGITACAO_MS - gasto))
      gasto += pausa
      if (canal) await sinalizarDigitando(canal, telefone, null, true)
      await espera(pausa)
      if (!(await iaPodeFalar(admin, id))) break
    }
    const r = await entregar(admin, {
      conversaId: id, telefone, texto: cortarNoLimite(parte, limite), autor: 'ia', chaveEnvio: crypto.randomUUID(),
    })
    if (r.erro) return i === 0 ? r.erro : null
  }
  if (canal) await sinalizarDigitando(canal, telefone, null, false)
  return null
}

/** O que a IA apurou: etiquetas, dúvida para a gestão e dados do contato. */
async function registrar(
  admin: SupabaseClient, conversaId: string, contatoId: string, nome: string | null, o: AiOutcome,
  dados: Array<{ chave: string; origem: string }>, etiquetas: Array<{ id: string; nome: string }>,
) {
  const escolhidas = etiquetas.filter((e) => o.tags.some((t) => t.toLowerCase() === e.nome.toLowerCase()))
  if (escolhidas.length)
    await admin.from('atendimento_conversa_etiquetas').upsert(
      escolhidas.map((e) => ({ conversa_id: conversaId, etiqueta_id: e.id, por_ia: true })),
      { onConflict: 'conversa_id,etiqueta_id', ignoreDuplicates: true },
    )

  if (o.unanswered_question) {
    // A mesma dúvida esperando revisão não vira outra linha na fila.
    const { data: pendentes } = await admin.from('atendimento_duvidas').select('pergunta').eq('status', 'pendente').limit(200)
    const nova = o.unanswered_question.toLowerCase()
    if (!pendentes?.some((p) => p.pergunta.trim().toLowerCase() === nova))
      await admin.from('atendimento_duvidas').insert({ conversa_id: conversaId, pergunta: o.unanswered_question, contexto: o.summary || null })
  }

  const daEquipe = new Set(dados.filter((d) => d.origem === 'equipe').map((d) => d.chave))
  const novos = new Map(o.customer_fields.filter((f) => f.key && !daEquipe.has(f.key)).map((f) => [f.key, f]))
  if (novos.size)
    await admin.from('atendimento_contato_dados').upsert(
      [...novos.values()].map((f) => ({
        contato_id: contatoId, chave: f.key, rotulo: f.label, valor: f.value, origem: 'ia',
        confianca: f.confidence ?? o.confidence, updated_at: new Date().toISOString(),
      })),
      { onConflict: 'contato_id,chave' },
    )

  const nomeDito = novos.get('nome')?.value
  if (nomeDito && !nome) await admin.from('atendimento_contatos').update({ nome: nomeDito }).eq('id', contatoId).is('nome', null)
}

/* ------------------------------------------------------ simular e testar */

async function simular(req: Request, corpo: Record<string, unknown>) {
  await exigir(req, 'configurar')
  const turnos = ((Array.isArray(corpo.turnos) ? corpo.turnos : []) as Array<{ autor: string; texto: string }>)
    .filter((t) => typeof t?.texto === 'string' && t.texto.trim())
    .slice(-20)
    .map((t): ConversationTurn => ({ role: t.autor === 'ia' ? 'ia' : 'cliente', text: t.texto.trim() }))
  const ultima = turnos.at(-1)
  if (ultima?.role !== 'cliente') throw new Recusa('Escreva a mensagem do cliente.')

  const admin = servico()
  const [{ settings, knowledge, primario, reserva }, { faq, etiquetas }, plantao] = await Promise.all([
    carregarConfiguracao(admin), carregarRespostas(admin), carregarPlantao(admin),
  ])
  if (!primario && !reserva) throw new Recusa('Nenhum provedor de IA tem chave e modelo. Cadastre em Integrações.')
  const r = await runAi(
    primario,
    reserva,
    buildSystemPrompt({
      settings,
      customer: { name: null, phone: '(simulação)' },
      cadastro: null,
      knownFields: [],
      previousSummary: null,
      turns: turnos,
      emergencyContact: plantao[0] ?? null,
      knowledge,
      faq: selecionarFaq(faq, ultima.text),
      tags: etiquetas.map((e) => ({ name: e.nome, description: e.descricao })),
    }),
    buildUserPrompt(turnos),
    settings.max_caracteres,
  )
  const o = r.outcome
  const encaminharia = Boolean(
    o && (o.escalate || o.risco_seguranca || o.priority === 'emergencia' || o.confidence < settings.confianca_minima),
  )
  // Simulação também gasta token: conta no teto do dia.
  await admin.from('atendimento_execucoes').insert({
    tipo: 'simulacao', provedor: r.provider ?? null, modelo: r.model ?? null, usou_reserva: r.usedFallback,
    ok: r.ok, erro: r.ok ? null : r.error, intencao: o?.intent ?? null, sistema: o?.sistema ?? null,
    prioridade: o?.priority ?? null, confianca: o?.confidence ?? null, resposta: o?.reply ?? null, encaminhou: encaminharia,
    duracao_ms: r.latencyMs, tokens_entrada: r.inputTokens ?? null, tokens_saida: r.outputTokens ?? null,
  })
  if (!o) throw new Recusa(r.error ?? 'A IA não respondeu.')
  return {
    partes: o.reply_partes.length ? o.reply_partes : [o.reply],
    intencao: o.intent,
    prioridade: o.priority,
    confianca: o.confidence,
    resumo: o.summary,
    sistema: o.sistema,
    etapa: o.funnel_stage,
    duvida: o.unanswered_question,
    encaminharia,
    motivo: o.escalation_reason,
    dados: o.customer_fields.map((f) => ({ rotulo: f.label, valor: f.value })),
    provedor: r.provider,
    modelo: r.model,
    duracaoMs: r.latencyMs,
  }
}

async function testar(req: Request, corpo: Record<string, unknown>) {
  await exigir(req, 'configurar')
  const provedor = String(corpo.provedor ?? '')
  if (!['anthropic', 'openai', 'gemini'].includes(provedor)) throw new Recusa('Escolha o provedor.')
  const { data } = await servico().from('integracoes').select('ambiente, app_key').eq('provedor', provedor).maybeSingle()
  if (!data?.app_key) throw new Recusa('Este provedor não tem chave em Integrações.')
  const modelo = String(corpo.modelo ?? '').trim() || data.ambiente
  if (!modelo) throw new Recusa('Escolha o modelo.')
  const r = await callAi(
    { provider: provedor as AiProviderName, model: modelo, api_key: data.app_key },
    'Você confere uma integração. Preencha todos os campos com valores neutros, reply "ok" e confidence 1. Responda só com JSON.',
    'Teste de conexão.',
  )
  return { ok: r.ok, erro: r.ok ? null : r.error, duracaoMs: r.latencyMs, modelo }
}
