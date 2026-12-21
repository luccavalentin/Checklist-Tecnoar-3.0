import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import { canalDaConversa, sendViaChannel } from './canal.ts'
import { avisar } from './http.ts'

export interface Plantonista {
  name: string
  phone: string
  role: string | null
}

export async function carregarPlantao(admin: SupabaseClient): Promise<Plantonista[]> {
  const { data } = await admin.from('atendimento_plantao').select('nome, telefone, funcao').eq('ativo', true).order('ordem')
  return (data ?? []).map((p) => {
    const fone = String(p.telefone).replace(/\D/g, '')
    return { name: p.nome, phone: fone.length <= 11 ? `55${fone}` : fone, role: p.funcao }
  })
}

/**
 * Avisa o plantão pelo WhatsApp da oficina. Um aviso por pessoa por conversa,
 * gravado com o erro real quando não sai. Devolve quantos receberam.
 */
export async function acionarPlantao(
  admin: SupabaseClient,
  e: { conversaId: string; cliente: string | null; telefone: string; resumo: string; plantao: Plantonista[] },
): Promise<number> {
  if (!e.plantao.length) return 0
  const [canal, { data: jaAvisados }, { data: ultimoLocal }] = await Promise.all([
    canalDaConversa(admin, e.conversaId),
    admin.from('atendimento_acionamentos').select('telefone').eq('conversa_id', e.conversaId).eq('ok', true),
    admin.from('atendimento_mensagens').select('local').eq('conversa_id', e.conversaId).not('local', 'is', null)
      .order('sequencia', { ascending: false }).limit(1).maybeSingle(),
  ])
  const local = ultimoLocal?.local as { lat: number; lng: number; nome?: string; endereco?: string } | null | undefined
  const onde = local
    ? `${local.endereco || local.nome || `${local.lat}, ${local.lng}`}\nMapa: https://www.google.com/maps/search/?api=1&query=${local.lat}%2C${local.lng}`
    : 'não informado'

  let enviados = 0
  for (const p of e.plantao) {
    if (jaAvisados?.some((j) => j.telefone === p.phone)) continue
    const texto =
      `*${p.name}, temos uma emergência.*\n\nCliente: ${e.cliente?.trim() || 'sem nome'}\nTelefone: ${e.telefone}\n` +
      `Local: ${onde}\n\nSituação: ${e.resumo || 'O cliente relatou uma emergência.'}`
    const r = canal
      ? await sendViaChannel(canal, { to: p.phone, type: 'text', text: texto }).catch((erro) => ({ ok: false, error: erro.message }))
      : { ok: false, error: 'Nenhum WhatsApp conectado.' }
    if (r.ok) enviados++
    await admin.from('atendimento_acionamentos').insert({ conversa_id: e.conversaId, nome: p.name, telefone: p.phone, ok: r.ok, erro: r.ok ? null : r.error })
    if (!r.ok) await avisar(admin, e.conversaId, `O aviso de emergência para ${p.name} não saiu`, `Ligue para o cliente: ${e.telefone}. ${r.error}`)
  }
  return enviados
}
