import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { buscarCanal, credenciaisEvolution } from '../_compartilhado/atendimento/canal.ts'
import { atender, avisar, conferir, enderecoPublico, exigir, pode, Recusa, servico } from '../_compartilhado/atendimento/http.ts'

/**
 * Conexão de um número (`canalId`).
 *
 *   status        como está agora
 *   conectar      QR Code real ou, com `numero`, o código para digitar no celular
 *   desconectar   sai do aparelho; as conversas ficam
 *   remover       tira o número do sistema
 *
 * Número da oficina: quem configura. Particular: só o dono; a gestão pode
 * desligar o de quem saiu, e mais nada.
 *
 * Cada número tem instância própria, criada aqui. As de outros sistemas no
 * mesmo servidor Evolution não são tocadas.
 */

// Só mensagem. Conexão e QR são emitidos dezenas de vezes por segundo enquanto
// a instância tenta conectar; esses a tela pergunta.
const EVENTOS = ['MESSAGES_UPSERT', 'MESSAGES_UPDATE']

// deno-lint-ignore no-explicit-any
type Corpo = Record<string, any> | null

atender(async (corpo, req) => {
  const pessoa = await exigir(req, 'criar')
  const admin = servico()
  const canal = await buscarCanal(admin, 'id', String(corpo.canalId ?? ''))
  const desligando = corpo.acao === 'desconectar' || corpo.acao === 'remover'
  const liberado = canal && !canal.arquivado_em &&
    (canal.dono_id ? canal.dono_id === pessoa.id || (desligando && (await pode(pessoa, 'configurar'))) : await pode(pessoa, 'configurar'))
  if (!canal || !liberado) throw new Recusa('Número não encontrado.', 404)
  const gravar = (mudanca: Record<string, unknown>) =>
    admin.from('atendimento_canais').update({ conferido_em: new Date().toISOString(), ultimo_erro: null, ...mudanca }).eq('id', canal.id)
  const recusar = async (erro: string | null): Promise<never> => {
    const motivo = erro ?? 'O WhatsApp não respondeu.'
    await gravar({ status: 'erro', ultimo_erro: motivo })
    await avisar(admin, null, `WhatsApp “${canal.nome}” com problema`, motivo, 'configurar', canal.dono_id)
    throw new Recusa(motivo)
  }

  const entrou = async (telefone: string, nome: string | null) =>
    conferir(await admin.rpc('atendimento_canal_conectou', { p_id: canal.id, p_telefone: telefone, p_nome: nome })) as boolean
  const remover = async () => {
    // Particular vai embora com tudo; o arquivo não some sozinho com a linha.
    if (canal.dono_id) {
      const { data: arquivos } = await admin.from('atendimento_mensagens').select('arquivo').eq('canal_id', canal.id).not('arquivo', 'is', null)
      const caminhos = (arquivos ?? []).map((a) => a.arquivo as string)
      for (let i = 0; i < caminhos.length; i += 100) await admin.storage.from('atendimento').remove(caminhos.slice(i, i + 100))
    }
    return { resultado: conferir(await pessoa.banco.rpc('atendimento_remover_canal', { p_id: canal.id })) }
  }

  if (canal.provedor === 'meta') {
    if (corpo.acao === 'remover') return await remover()
    if (corpo.acao !== 'status') throw new Recusa('Na API oficial da Meta, conexão e webhook são configurados no painel da Meta.')
    const { versao, numero_id } = canal.ajustes
    const r = await fetch(`https://graph.facebook.com/${versao || 'v21.0'}/${numero_id}?fields=display_phone_number,verified_name`, {
      headers: { Authorization: `Bearer ${canal.segredos.access_token}` },
    }).catch(() => null)
    const b = (await r?.json().catch(() => null)) as Corpo
    if (!r?.ok) return await recusar(b?.error?.message ?? 'A Meta não respondeu.')
    if (!(await entrou(String(b?.display_phone_number ?? '').replace(/\D/g, ''), b?.verified_name ?? null)))
      throw new Recusa('Este WhatsApp já está ligado em outro número do sistema.')
    return { status: 'conectado' }
  }

  const evo = credenciaisEvolution(canal)
  if ('error' in evo) throw new Recusa('Falta o endereço ou a chave do servidor do WhatsApp. A gestão cadastra em Atendimento, Números.')
  const instancia = encodeURIComponent(evo.instance)

  const chamar = async (caminho: string, method = 'GET', envio?: unknown) => {
    try {
      const r = await fetch(`${evo.baseUrl}${caminho}`, {
        method,
        headers: { apikey: evo.apiKey, 'Content-Type': 'application/json' },
        body: envio ? JSON.stringify(envio) : undefined,
        signal: AbortSignal.timeout(20_000),
      })
      // Atrás de proxy, o erro pode vir como página HTML.
      const b = (await r.json().catch(() => null)) as Corpo
      return { ok: r.ok, status: r.status, b, erro: r.ok ? null : (mensagem(b) ?? `A Evolution respondeu HTTP ${r.status}.`) }
    } catch (e) {
      return { ok: false, status: 0, b: null, erro: `A Evolution não respondeu: ${(e as Error).message}` }
    }
  }
  // As versões 1 e 2 da Evolution leem o ajuste em lugares diferentes.
  const apontarWebhook = () => {
    const ajuste = {
      enabled: true, url: `${enderecoPublico()}/functions/v1/atendimento-webhook/evolution/${canal.webhook_token}`,
      events: EVENTOS, byEvents: false, webhookByEvents: false, base64: false, webhookBase64: false,
      headers: { apikey: canal.segredos.webhook_segredo },
    }
    return chamar(`/webhook/set/${instancia}`, 'POST', { webhook: ajuste, ...ajuste })
  }
  const conectado = async () => {
    const r = await chamar(`/instance/fetchInstances?instanceName=${instancia}`)
    const p = (Array.isArray(r.b) ? r.b[0] : r.b) as Corpo
    const i = p?.instance ?? p
    const telefone = String(i?.owner ?? i?.ownerJid ?? '').split('@')[0].replace(/\D/g, '')
    if (!(await entrou(telefone, i?.profileName ?? null))) {
      // Duas instâncias do mesmo aparelho dobrariam cada mensagem: sai já.
      await chamar(`/instance/logout/${instancia}`, 'DELETE')
      throw new Recusa('Este WhatsApp já está ligado em outro número do sistema.')
    }
    return { status: 'conectado' }
  }

  switch (corpo.acao) {
    case 'status': {
      const r = await chamar(`/instance/connectionState/${instancia}`)
      // Instância que ainda não existe não é defeito: falta conectar.
      if (!r.ok && r.status !== 404) return await recusar(r.erro)
      const estado = String(r.b?.instance?.state ?? r.b?.state ?? '').toLowerCase()
      if (r.ok && estado === 'open') return await conectado()
      const status = estado === 'connecting' ? 'conectando' : 'desconectado'
      await gravar({ status })
      return { status }
    }
    case 'conectar': {
      // Com o número informado, a Evolution devolve um código para digitar no
      // celular, para quem está com o sistema aberto no próprio aparelho.
      const numero = String(corpo.numero ?? '').replace(/\D/g, '')
      if (numero && numero.length < 10) throw new Recusa('Informe o número com DDD.')
      const pedido = numero ? `?number=${numero.length <= 11 ? `55${numero}` : numero}` : ''
      let r = await chamar(`/instance/connect/${instancia}${pedido}`)
      if (r.status === 404) {
        r = await chamar('/instance/create', 'POST', { instanceName: evo.instance, qrcode: true, integration: 'WHATSAPP-BAILEYS' })
        // Dois cliques juntos: o outro pedido criou primeiro. É só usar a mesma.
        if (pedido ? r.ok : r.status === 403 || r.status === 409) r = await chamar(`/instance/connect/${instancia}${pedido}`)
      }
      if (!r.ok) return await recusar(r.erro)
      // Antes de ler o QR: a primeira mensagem já tem que ter para onde ir.
      const w = await apontarWebhook()
      if (!w.ok) return await recusar(w.erro)
      const qr = r.b?.base64 ?? r.b?.qrcode?.base64 ?? null
      const codigo = r.b?.pairingCode ?? r.b?.qrcode?.pairingCode ?? null
      if (!qr && !codigo) return await conectado()
      await gravar({ status: 'conectando' })
      return { status: 'conectando', qr, codigo: pedido ? codigo : null }
    }
    case 'desconectar': {
      const r = await chamar(`/instance/logout/${instancia}`, 'DELETE')
      if (!r.ok && r.status !== 404) return await recusar(r.erro)
      await gravar({ status: 'desconectado', telefone: null, nome_perfil: null })
      return { status: 'desconectado' }
    }
    case 'remover': {
      await chamar(`/instance/logout/${instancia}`, 'DELETE')
      const r = await chamar(`/instance/delete/${instancia}`, 'DELETE')
      // Se a instância continuasse viva, o aparelho seguiria ligado sem ninguém ver.
      if (!r.ok && r.status !== 404) return await recusar(r.erro)
      return await remover()
    }
  }
  throw new Recusa('Ação desconhecida.')
})

function mensagem(b: Corpo): string | null {
  const v = b?.response?.message ?? b?.message ?? b?.error
  return v ? (typeof v === 'string' ? v : JSON.stringify(v)).slice(0, 300) : null
}
