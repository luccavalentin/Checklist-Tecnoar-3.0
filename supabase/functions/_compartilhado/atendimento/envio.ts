import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import { canalDaConversa, sendViaChannel, type MediaKind } from './canal.ts'
import { avisar, enderecoPublico } from './http.ts'

export const TIPOS_DE_ANEXO: Record<string, MediaKind> = { imagem: 'image', video: 'video', audio: 'audio', documento: 'document' }

export interface Envio {
  conversaId: string
  telefone: string
  texto: string
  autor: 'equipe' | 'ia'
  usuarioId?: string | null
  /** Vai na frente da mensagem no WhatsApp: o cliente precisa saber com quem fala. */
  assinatura?: string | null
  chaveEnvio: string
  respondeA?: string | null
  anexo?: { tipo: string; caminho: string; mime: string; nome: string } | null
}

const SEM_CANAL = 'Este número de WhatsApp foi desligado do sistema.'

/** Grava e entrega. Só vira "enviada" quando o provedor confirma. */
export async function entregar(admin: SupabaseClient, e: Envio): Promise<{ id: string; erro: string | null }> {
  const canal = await canalDaConversa(admin, e.conversaId)

  const { data: nova, error } = await admin.from('atendimento_mensagens').insert({
    conversa_id: e.conversaId,
    direcao: 'saida',
    autor: e.autor,
    usuario_id: e.usuarioId ?? null,
    tipo: e.anexo?.tipo ?? 'texto',
    texto: e.texto || null,
    arquivo: e.anexo?.caminho ?? null,
    arquivo_mime: e.anexo?.mime ?? null,
    arquivo_nome: e.anexo?.nome ?? null,
    responde_a: e.respondeA ?? null,
    provedor: canal?.provedor ?? null,
    chave_envio: e.chaveEnvio,
  }).select('id').single()
  if (error?.code === '23505') {
    // Clique duplo ou rede repetindo: a primeira já cuidou do envio.
    const { data: igual } = await admin.from('atendimento_mensagens').select('id, erro').eq('chave_envio', e.chaveEnvio).single()
    return { id: igual!.id, erro: igual!.erro }
  }
  if (error) throw new Error(error.message)

  const falhou = async (motivo: string) => {
    await admin.from('atendimento_mensagens').update({ status: 'falhou', erro: motivo }).eq('id', nova.id)
    if (canal) await admin.from('atendimento_canais').update({ ultimo_erro: motivo }).eq('id', canal.id)
    await avisar(admin, null, `O WhatsApp ${canal ? `“${canal.nome}” ` : ''}não está enviando`, motivo, 'configurar', canal?.dono_id)
    return { id: nova.id as string, erro: motivo }
  }
  if (!canal) return await falhou(SEM_CANAL)

  let citada
  if (e.respondeA) {
    const { data: m } = await admin.from('atendimento_mensagens').select('provedor_id, provedor_chat, direcao, texto').eq('id', e.respondeA).maybeSingle()
    if (m?.provedor_id) citada = { providerMessageId: m.provedor_id, chatId: m.provedor_chat, fromMe: m.direcao === 'saida', text: m.texto }
  }

  let media
  if (e.anexo) {
    // Bucket privado: o provedor busca o arquivo por um endereço que vence.
    const { data: url } = await admin.storage.from('atendimento').createSignedUrl(e.anexo.caminho, 3600)
    if (!url?.signedUrl) return await falhou('Não foi possível liberar o arquivo para envio.')
    media = { url: url.signedUrl.replace(Deno.env.get('SUPABASE_URL')!, enderecoPublico()), mime: e.anexo.mime, name: e.anexo.nome, kind: TIPOS_DE_ANEXO[e.anexo.tipo] }
  }

  const texto = e.assinatura ? `*${e.assinatura}*\n${e.texto}`.trim() : e.texto
  const r = await sendViaChannel(canal, { to: e.telefone, type: media?.kind ?? 'text', text: texto, media, quoted: citada })
    .catch((erro) => ({ ok: false, error: `O WhatsApp não respondeu: ${erro.message}`, providerMessageId: undefined }))
  if (!r.ok) return await falhou(r.error ?? 'O WhatsApp recusou a mensagem.')

  await Promise.all([
    admin.from('atendimento_mensagens').update({ status: 'enviada', provedor_id: r.providerMessageId ?? null, erro: null }).eq('id', nova.id),
    admin.from('atendimento_canais').update({ ultima_saida: new Date().toISOString(), ultimo_erro: null }).eq('id', canal.id),
  ])
  return { id: nova.id, erro: null }
}
