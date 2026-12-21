// Enche o ambiente local de teste com três números e algumas conversas.
//
//   node scripts/banco-local/preparar-atendimento.mjs [porta do sistema] [--so-chave]
//
// Só fala com o servidor local: WhatsApp e IA são os de mentira (falsos.mjs).
import { SENHA } from './sementes.mjs'

const API = `http://127.0.0.1:${Number(process.argv[2] ?? 5180) + 49_210}`
const pedir = async (caminho, corpo, chave = 'local', metodo = 'POST') => {
  const r = await fetch(`${API}${caminho}`, {
    method: metodo,
    headers: { 'content-type': 'application/json', apikey: 'local', authorization: `Bearer ${chave}`, prefer: 'return=representation' },
    body: JSON.stringify(corpo),
  })
  const t = await r.text()
  if (!r.ok) throw new Error(`${caminho}: ${r.status} ${t}`)
  try { return JSON.parse(t) } catch { return t }
}
const entrar = async (c) => (await pedir('/auth/v1/token?grant_type=password', { email: `${c}@local.test`, password: SENHA })).access_token
const [gestao, recepcao] = [await entrar('admin'), await entrar('recepcao')]
const rpc = (f, corpo = {}, quem = gestao) => pedir(`/rest/v1/rpc/atendimento_${f}`, corpo, quem)
const canal = (corpo, quem = gestao) => pedir('/functions/v1/atendimento-canal', corpo, quem)
const falso = (corpo) => pedir('/_falso/teste', corpo)

await pedir('/rest/v1/integracoes?provedor=eq.anthropic', { ambiente: 'claude-sonnet-5-5', app_key: 'chave-ia-local' }, 'servico-local', 'PATCH')
// O perfil do pátio nasce sem o módulo; aqui ele entra, para o isolamento ter o que provar.
const [oficina] = await pedir('/rest/v1/perfis_acesso?select=id&nome=eq.Opera%C3%A7%C3%A3o%20Mec%C3%A2nica', undefined, 'servico-local', 'GET')
await pedir('/rest/v1/perfil_permissoes', ['visualizar', 'criar'].map((acao) => ({ perfil_id: oficina.id, recurso: 'atendimento', acao })), 'servico-local')
if (process.argv[3] === '--so-chave') process.exit(0)
await rpc('salvar_servidor', { p_url: `${API}/_falso/evolution`, p_chave: 'chave-local' })
await pedir('/rest/v1/atendimento_config?id=eq.1', { ia_ativa: true, responde_sozinha: true, provedor: 'anthropic', modelo: 'claude-sonnet-5-5' }, gestao, 'PATCH')

const setores = await rpc('setores')
const novo = async (nome, tipo, telefone, extra = {}) => {
  const antes = new Set((await falso({ acao: 'instancias' })).map((i) => i.nome ?? i))
  const id = await rpc('salvar_canal', { p_id: null, p_nome: nome, p_tipo: tipo, p_acessos: [], p_cor: null, p_ia: false, p_orientacao: null, p_provedor: 'evolution', p_ajustes: {}, p_segredos: {}, ...extra })
  await canal({ acao: 'conectar', canalId: id })
  const instancia = (await falso({ acao: 'instancias' })).map((i) => i.nome ?? i).find((n) => !antes.has(n))
  if (telefone) {
    await falso({ acao: 'parear', instancia, telefone, nome: 'Tecnoar Freios' })
    await canal({ acao: 'status', canalId: id })
  }
  return instancia
}
const setor = (nome) => [{ setor: setores.find((s) => s.nome === nome).id, nivel: 'atender' }]
const geral = await novo('Oficina', 'equipe', '5511933334444')
const atendimento = await novo('Atendimento', 'setor', '5511933335555', { p_acessos: setor('Atendimento'), p_ia: true })
const plantao = await novo('Plantão', 'setor', '5511933336666', { p_acessos: setor('Oficina') })
await novo('Financeiro', 'setor', null, { p_acessos: setor('Atendimento') })

const chegar = (instancia, de, nome, texto) => falso({ acao: 'mensagem', instancia, de, nome, texto })
await chegar(geral, '5511987650001', 'Contato de teste 1', 'Bom dia, o freio da carreta está chiando')
await chegar(geral, '5511987650001', 'Contato de teste 1', 'Consigo levar hoje à tarde?')
await chegar(geral, '5511987650002', 'Contato de teste 2', 'Qual o valor da revisão do sistema de ar?')
await chegar(plantao, '5511987650003', 'Contato de teste 3', 'Estou parado na rodovia sem freio')
await chegar(atendimento, '5511987650004', 'Contato de teste 4', 'Vocês trabalham com ABS?')

const [c1] = await pedir('/rest/v1/atendimento_conversas?select=id,contato:atendimento_contatos!inner(telefone)&contato.telefone=eq.5511987650001', undefined, recepcao, 'GET')
await rpc('assumir', { p_id: c1.id }, recepcao)
await pedir('/functions/v1/atendimento-mensagens', { acao: 'enviar', conversaId: c1.id, texto: 'Bom dia! Pode trazer até as 16h, já deixo a vala reservada.', chaveEnvio: crypto.randomUUID() }, recepcao)
await rpc('classificar', { p_id: c1.id, p_prioridade: 'alta', p_etapa: 'agendamento_pendente' }, recepcao)
console.log('Atendimento de teste pronto.')
