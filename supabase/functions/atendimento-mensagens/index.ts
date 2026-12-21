import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { canalDaConversa, apagarParaTodos, editarMensagem, sendReaction } from '../_compartilhado/atendimento/canal.ts'
import { entregar, TIPOS_DE_ANEXO } from '../_compartilhado/atendimento/envio.ts'
import { atender, conferir, exigir, pode, Recusa, servico, type Pessoa } from '../_compartilhado/atendimento/http.ts'

/**
 * O que a equipe faz com mensagem: enviar, reenviar, reagir, apagar e editar.
 * O banco só registra a mudança depois que o WhatsApp confirma.
 */

const JANELA_EDICAO_MS = 15 * 60 * 1000

atender(async (corpo, req) => {
  const pessoa = await exigir(req, 'criar')
  switch (corpo.acao) {
    case 'enviar':
      return await enviar(pessoa, corpo)
    case 'reenviar':
      return await reenviar(pessoa, corpo)
    case 'reagir':
    case 'apagar':
    case 'editar':
      return await alterar(pessoa, corpo)
  }
  throw new Recusa('Ação desconhecida.')
})

/** Daqui em diante grava a chave de serviço, que ignora a RLS: o alcance se confere antes. */
async function exigirAlcance(pessoa: Pessoa, conversaId: string) {
  if (!conferir(await pessoa.banco.rpc('atendimento_pode_atender', { p_id: conversaId }))) throw new Recusa('Conversa não encontrada.', 404)
}

/** Quem escreve assume: a IA para e a conversa ganha dono. */
async function abrirParaResponder(pessoa: Pessoa, conversaId: unknown) {
  await exigirAlcance(pessoa, String(conversaId))
  const { data: c } = await servico().from('atendimento_conversas')
    .select('id, status, responsavel_id, contato:atendimento_contatos ( telefone )').eq('id', String(conversaId)).maybeSingle()
  if (!c) throw new Recusa('Conversa não encontrada.', 404)
  if (c.status === 'concluido') conferir(await pessoa.banco.rpc('atendimento_reabrir', { p_id: c.id }))
  else if (!c.responsavel_id) conferir(await pessoa.banco.rpc('atendimento_assumir', { p_id: c.id }))
  else if (c.responsavel_id !== pessoa.id && !(await pode(pessoa, 'aprovar')))
    throw new Recusa('Esta conversa está com outra pessoa.', 403)
  return { id: c.id as string, telefone: (c.contato as unknown as { telefone: string }).telefone }
}

async function nomeDe(usuarioId: string | null): Promise<string | null> {
  if (!usuarioId) return null
  const { data } = await servico().from('usuarios').select('nome_completo').eq('id', usuarioId).maybeSingle()
  return data?.nome_completo ?? null
}

async function enviar(pessoa: Pessoa, corpo: Record<string, unknown>) {
  const texto = String(corpo.texto ?? '').trim()
  const chaveEnvio = String(corpo.chaveEnvio ?? '')
  const anexo = corpo.anexo as { tipo: string; caminho: string; mime: string; nome: string } | null | undefined
  if (!chaveEnvio) throw new Recusa('Falta a chave de envio.')
  if (!texto && !anexo) throw new Recusa('Escreva a mensagem.')
  if (texto.length > 4096) throw new Recusa('O WhatsApp aceita até 4.096 caracteres por mensagem.')
  if (anexo && (!TIPOS_DE_ANEXO[anexo.tipo] || !anexo.caminho?.startsWith(`${corpo.conversaId}/`) || anexo.caminho.includes('..')))
    throw new Recusa('Arquivo inválido.')
  const c = await abrirParaResponder(pessoa, corpo.conversaId)
  return await entregar(servico(), {
    conversaId: c.id,
    telefone: c.telefone,
    texto,
    autor: 'equipe',
    usuarioId: pessoa.id,
    assinatura: await nomeDe(pessoa.id),
    chaveEnvio,
    respondeA: (corpo.respondeA as string) ?? null,
    anexo,
  })
}

/** A que falhou sai do histórico e entra de novo, com o mesmo conteúdo. */
async function reenviar(pessoa: Pessoa, corpo: Record<string, unknown>) {
  const admin = servico()
  const { data: m } = await admin.from('atendimento_mensagens').select('*').eq('id', String(corpo.mensagemId)).maybeSingle()
  if (!m || m.direcao !== 'saida') throw new Recusa('Mensagem não encontrada.', 404)
  await exigirAlcance(pessoa, m.conversa_id)
  if (m.status !== 'falhou') throw new Recusa('Só dá para reenviar mensagem que falhou.')
  const c = await abrirParaResponder(pessoa, m.conversa_id)
  // Apagar primeiro é o que impede dois cliques de mandarem duas vezes.
  const { data: apagada } = await admin.from('atendimento_mensagens').delete().eq('id', m.id).eq('status', 'falhou').select('id').maybeSingle()
  if (!apagada) throw new Recusa('Esta mensagem já foi reenviada.')
  return await entregar(admin, {
    conversaId: c.id,
    telefone: c.telefone,
    texto: m.texto ?? '',
    autor: 'equipe',
    usuarioId: pessoa.id,
    assinatura: await nomeDe(pessoa.id),
    chaveEnvio: crypto.randomUUID(),
    respondeA: m.responde_a,
    anexo: m.arquivo ? { tipo: m.tipo, caminho: m.arquivo, mime: m.arquivo_mime, nome: m.arquivo_nome } : null,
  })
}

async function alterar(pessoa: Pessoa, corpo: Record<string, unknown>) {
  const admin = servico()
  const { data: m } = await admin.from('atendimento_mensagens')
    .select('*, conversa:atendimento_conversas ( contato:atendimento_contatos ( telefone ) )').eq('id', String(corpo.mensagemId)).maybeSingle()
  if (!m) throw new Recusa('Mensagem não encontrada.', 404)
  await exigirAlcance(pessoa, m.conversa_id)
  if (!m.provedor_id) throw new Recusa('Esta mensagem ainda não chegou ao WhatsApp.')
  if (m.apagada_em) throw new Recusa('Esta mensagem já foi apagada.')
  const canal = await canalDaConversa(admin, m.conversa_id)
  if (!canal) throw new Recusa('Este número de WhatsApp foi desligado do sistema.')
  const chave = {
    chatId: m.provedor_chat, to: m.conversa.contato.telefone, providerMessageId: m.provedor_id, fromMe: m.direcao === 'saida',
  }
  const gravar = async (r: { ok: boolean; error?: string }, mudanca: Record<string, unknown>) => {
    if (!r.ok) throw new Recusa(r.error ?? 'O WhatsApp recusou.')
    conferir(await admin.from('atendimento_mensagens').update(mudanca).eq('id', m.id))
    return { ok: true }
  }

  if (corpo.acao === 'reagir') {
    const emoji = String(corpo.emoji ?? '').trim()
    if (emoji.length > 16) throw new Recusa('Reação inválida.')
    return await gravar(await sendReaction(canal, { ...chave, emoji }), { reacao_equipe: emoji || null })
  }

  if (m.direcao !== 'saida') throw new Recusa('Só dá para mudar mensagem enviada por nós.')
  if (m.usuario_id !== pessoa.id && !(await pode(pessoa, 'aprovar')))
    throw new Recusa('Só quem enviou ou a gestão muda esta mensagem.', 403)
  if (corpo.acao === 'apagar')
    return await gravar(await apagarParaTodos(canal, chave), { apagada_em: new Date().toISOString(), apagada_por: pessoa.id })

  const texto = String(corpo.texto ?? '').trim()
  if (!texto) throw new Recusa('Escreva o novo texto.')
  if (texto.length > 4096) throw new Recusa('O WhatsApp aceita até 4.096 caracteres por mensagem.')
  if (m.tipo !== 'texto') throw new Recusa('O WhatsApp só edita mensagem de texto.')
  if (Date.now() - Date.parse(m.created_at) > JANELA_EDICAO_MS) throw new Recusa('O WhatsApp só edita nos primeiros 15 minutos.')
  // Foi com assinatura; volta com a mesma, senão o nome some na tela do cliente.
  const assinatura = m.autor === 'equipe' ? await nomeDe(m.usuario_id) : null
  return await gravar(await editarMensagem(canal, { ...chave, text: assinatura ? `*${assinatura}*\n${texto}` : texto }), {
    texto, editada_em: new Date().toISOString(), texto_original: m.texto_original ?? m.texto,
  })
}
