import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import type { AiProviderName, AiProviderRow, AiSettings, CompanyKnowledge, FaqEntry } from './motor.ts'

export interface Configuracao {
  settings: AiSettings
  knowledge: CompanyKnowledge | null
  primario: AiProviderRow | null
  reserva: AiProviderRow | null
}

/**
 * Configuração e provedores. As chaves são as de Integrações, as mesmas da
 * Tecnoar IA: trocar lá vale aqui. Lido a cada resposta, para uma correção na
 * tela valer já na próxima mensagem.
 */
export async function carregarConfiguracao(admin: SupabaseClient): Promise<Configuracao> {
  const [{ data: config }, { data: integracoes }] = await Promise.all([
    admin.from('atendimento_config').select('*').eq('id', 1).single(),
    admin.from('integracoes').select('provedor, ambiente, app_key').in('provedor', ['anthropic', 'openai', 'gemini']),
  ])
  const comChave = (integracoes ?? []).filter((i) => i.app_key)
  const montar = (nome: string | null, modelo: string | null): AiProviderRow | null => {
    const linha = comChave.find((i) => i.provedor === nome)
    const model = modelo || linha?.ambiente
    return linha && model ? { provider: linha.provedor as AiProviderName, model, api_key: linha.app_key } : null
  }
  // Sem escolha na tela, vale o primeiro provedor que tiver chave e modelo.
  const primario = config!.provedor
    ? montar(config!.provedor, config!.modelo)
    : (comChave.map((i) => montar(i.provedor, null)).find(Boolean) ?? null)
  const reserva = montar(config!.provedor_reserva, config!.modelo_reserva)
  return {
    settings: config as unknown as AiSettings,
    knowledge: (config!.base ?? null) as CompanyKnowledge | null,
    primario,
    reserva: reserva?.provider === primario?.provider && reserva?.model === primario?.model ? null : reserva,
  }
}

export async function carregarRespostas(admin: SupabaseClient) {
  const [{ data: respostas }, { data: etiquetas }] = await Promise.all([
    admin.from('atendimento_respostas').select('pergunta, resposta').eq('ativa', true).order('created_at').limit(200),
    admin.from('atendimento_etiquetas').select('id, nome, descricao').eq('ia_usa', true).order('nome'),
  ])
  return {
    faq: (respostas ?? []).map((r) => ({ question: r.pergunta, answer: r.resposta })) as FaqEntry[],
    etiquetas: (etiquetas ?? []) as Array<{ id: string; nome: string; descricao: string | null }>,
  }
}

/**
 * Freio de gasto. Dois tetos com propósitos diferentes: respostas por hora na
 * conversa corta laço e enxurrada de uma pessoa só; tokens por dia corta a
 * conta do mês. Estourar não é o fim do atendimento, é o fim do automático:
 * a conversa vai para uma pessoa. Devolve o motivo, ou nulo quando pode seguir.
 */
export async function limiteEstourado(admin: SupabaseClient, conversaId: string, settings: AiSettings): Promise<string | null> {
  const maxHora = Number(settings.max_respostas_hora)
  const tetoDia = Number(settings.max_tokens_dia)
  const [respostas, tokens] = await Promise.all([
    maxHora > 0
      ? admin.from('atendimento_execucoes').select('id', { count: 'exact', head: true })
          .eq('conversa_id', conversaId).eq('ok', true).gte('created_at', new Date(Date.now() - 3_600_000).toISOString())
      : { count: 0 },
    tetoDia > 0 ? admin.rpc('atendimento_tokens_hoje') : { data: 0 },
  ])
  if (maxHora > 0 && Number(respostas.count ?? 0) >= maxHora)
    return `A IA já respondeu ${respostas.count} vezes nesta conversa na última hora. O limite é ${maxHora}.`
  if (tetoDia > 0 && Number(tokens.data ?? 0) >= tetoDia)
    return `O consumo de IA de hoje chegou ao teto de ${tetoDia.toLocaleString('pt-BR')} tokens.`
  return null
}

/* ------------------------------------------------------ Escolha das respostas */

/**
 * Palavras que aparecem em qualquer frase e não dizem nada sobre o assunto.
 * Sem esta lista, "de" e "que" fariam toda pergunta parecer relevante.
 */
const VAZIAS = new Set([
  'para', 'pelo', 'pela', 'como', 'onde', 'quando', 'qual', 'quais', 'quanto',
  'quanta', 'esse', 'essa', 'isso', 'este', 'esta', 'aquele', 'aquela', 'com',
  'sem', 'por', 'dos', 'das', 'nos', 'nas', 'uma', 'uns', 'umas', 'meu', 'minha',
  'seu', 'sua', 'voces', 'voce', 'tem', 'tem', 'ter', 'fazer', 'faz', 'ser',
  'estar', 'esta', 'mais', 'menos', 'muito', 'pouco', 'aqui', 'ali', 'sobre',
  'entao', 'porque', 'pois', 'mas', 'ainda', 'ja', 'nao', 'sim', 'obrigado',
  'bom', 'boa', 'dia', 'tarde', 'noite', 'preciso', 'queria', 'gostaria',
])

function palavras(texto: string): string[] {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((p) => p.length >= 4 && !VAZIAS.has(p))
}

/**
 * Escolhe as respostas aprovadas que têm a ver com o que o cliente acabou de
 * perguntar.
 *
 * Antes as 40 iam inteiras para o prompt, toda vez. Conforme a base cresce
 * isso incha a instrução, encarece cada mensagem e — o pior — dilui o que
 * importa no meio do que não tem nada a ver com a conversa. Aqui entram as
 * mais próximas do assunto; o resto continua na base, só não ocupa espaço
 * agora.
 *
 * A pontuação é por palavra em comum, com a pergunta valendo o dobro da
 * resposta: quem casa com a pergunta cadastrada é quase sempre a entrada certa.
 * Sem nenhuma palavra em comum, completa com as primeiras cadastradas — que
 * costumam ser as básicas (endereço, horário, o que a empresa faz).
 */
export function selecionarFaq(faq: FaqEntry[], assunto: string, limite = 8): FaqEntry[] {
  if (faq.length <= limite) return faq

  const alvo = new Set(palavras(assunto))
  if (alvo.size === 0) return faq.slice(0, limite)

  const pontuadas = faq.map((item, ordem) => {
    const naPergunta = palavras(item.question).filter((p) => alvo.has(p)).length
    const naResposta = palavras(item.answer).filter((p) => alvo.has(p)).length
    return { item, ordem, pontos: naPergunta * 2 + naResposta }
  })

  const relevantes = pontuadas
    .filter((p) => p.pontos > 0)
    .sort((a, b) => b.pontos - a.pontos || a.ordem - b.ordem)
    .slice(0, limite)

  if (relevantes.length === limite) return relevantes.map((p) => p.item)

  // Completa com as cadastradas primeiro, sem repetir o que já entrou.
  const escolhidas = new Set(relevantes.map((p) => p.ordem))
  for (const p of pontuadas) {
    if (escolhidas.size >= limite) break
    escolhidas.add(p.ordem)
  }

  return [...escolhidas].sort((a, b) => a - b).map((ordem) => faq[ordem])
}
