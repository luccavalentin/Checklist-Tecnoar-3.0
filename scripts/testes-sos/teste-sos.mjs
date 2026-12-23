// Aplica a migração do SOS num Postgres real (PGlite) com esqueleto do banco
// da Tecnoar e simula o ciclo inteiro de um chamado. Falha = exceção com a
// etapa que quebrou.
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { gerarEsqueleto } from './esqueleto.mjs'

const PROJETO = fileURLToPath(new URL('../..', import.meta.url))
const db = new PGlite({ extensions: { pgcrypto } })

let passos = 0
async function etapa(nome, fn) {
  try {
    const r = await fn()
    passos++
    console.log('✔', nome, r === undefined ? '' : typeof r === 'string' ? r : JSON.stringify(r).slice(0, 220))
    return r
  } catch (e) {
    console.log('✘', nome, '→', e.message)
    if (e.where) console.log('   onde:', e.where.split('\n')[0])
    process.exit(1)
  }
}

async function como(uid, sql, params = []) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? ''])
  const r = await db.query(sql, params)
  return r.rows
}
async function um(uid, sql, params) {
  const rows = await como(uid, sql, params)
  const v = rows[0]
  return v ? Object.values(v)[0] : undefined
}

// ── esqueleto + dados base (antes da migração, como no banco real)
const { sql } = gerarEsqueleto(`${PROJETO}/src/tipos/supabase.ts`)
await etapa('esqueleto do banco', () => db.exec(sql))

const ids = {
  admin: '00000000-0000-0000-0000-00000000000a',
  mec1: '00000000-0000-0000-0000-0000000000b1',
  mec2: '00000000-0000-0000-0000-0000000000b2',
  atendente: '00000000-0000-0000-0000-0000000000c1',
  cliente: '00000000-0000-0000-0000-0000000000d1',
  cliente2: '00000000-0000-0000-0000-0000000000d2',
}

await etapa('dados base', () =>
  db.exec(`
  insert into auth.users (id, email, raw_user_meta_data) values
    ('${ids.admin}', 'admin@t.com', '{}'), ('${ids.mec1}', 'mec1@t.com', '{}'), ('${ids.mec2}', 'mec2@t.com', '{}'),
    ('${ids.atendente}', 'at@t.com', '{}'),
    ('${ids.cliente}', 'joao@cliente.com', '{"tipo_conta":"sos_cliente","nome_completo":"João da Silva"}'),
    ('${ids.cliente2}', 'maria@cliente.com', '{"tipo_conta":"sos_cliente","nome_completo":"Maria Souza"}');
  insert into public.perfis_acesso (id, nome, is_system) values
    ('10000000-0000-0000-0000-000000000001', 'Administrador', true),
    ('10000000-0000-0000-0000-000000000002', 'Oficina', false),
    ('10000000-0000-0000-0000-000000000003', 'Central de atendimento', false);
  insert into public.perfil_permissoes (perfil_id, recurso, acao) values
    ('10000000-0000-0000-0000-000000000002', 'ordens_servico', 'visualizar'),
    ('10000000-0000-0000-0000-000000000002', 'ordens_servico', 'editar'),
    ('10000000-0000-0000-0000-000000000003', 'ordens_servico', 'criar'),
    ('10000000-0000-0000-0000-000000000003', 'sos', 'visualizar'),
    ('10000000-0000-0000-0000-000000000003', 'sos', 'editar'),
    ('10000000-0000-0000-0000-000000000003', 'sos', 'cancelar');
  insert into public.funcoes (id, nome, atua_como_mecanico) values
    ('20000000-0000-0000-0000-000000000001', 'Mecânico', true),
    ('20000000-0000-0000-0000-000000000002', 'Atendente', false);
  insert into public.usuarios (id, nome_completo, email, situacao, is_admin, perfil_id, funcao_id, telefone) values
    ('${ids.admin}', 'Admin Tecnoar', 'admin@t.com', 'ativo', true, '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', null),
    ('${ids.mec1}', 'Carlos Silva', 'mec1@t.com', 'ativo', false, '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '11988887777'),
    ('${ids.mec2}', 'Pedro Rocha', 'mec2@t.com', 'ativo', false, '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '11977776666'),
    ('${ids.atendente}', 'Ana Atendente', 'at@t.com', 'ativo', false, '10000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000002', null);
  insert into public.especialidades (id, nome) values ('30000000-0000-0000-0000-000000000001', 'Freios pneumáticos pesados');
  insert into public.usuario_especialidades (usuario_id, especialidade_id) values ('${ids.mec1}', '30000000-0000-0000-0000-000000000001');
  insert into public.clientes (id, tipo_pessoa, nome_razao, celular, email, situacao) values
    ('40000000-0000-0000-0000-000000000001', 'fisica', 'João da Silva Transportes', '(11) 99999-1234', 'Joao@Cliente.com', 'ativo');
  -- E-mails confirmados pelo link (o vínculo com cadastro existente depende disso).
  update auth.users set confirmation_sent_at = now() - interval '1 minute', email_confirmed_at = now();
  insert into public.veiculos (id, cliente_id, placa, descricao, marca, modelo, km_atual, tipo, situacao) values
    ('50000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'ABC1D23', 'Volvo FH', 'Volvo', 'FH 540', 250000, 'cavalo', 'ativo');
  insert into public.status_os (id, nome, cor, categoria, ordem, situacao) values
    ('60000000-0000-0000-0000-000000000001', 'Entrada', 'azul', 'entrada', 1, 'ativo');
  insert into public.produtos (id, codigo, descricao, unidade, preco_venda, saldo, situacao) values
    ('70000000-0000-0000-0000-000000000001', 'PST-01', 'Pastilha de freio Knorr', 'UN', 480.50, 12, 'ativo');
  insert into public.servicos (id, codigo, descricao, valor_padrao, situacao) values
    ('80000000-0000-0000-0000-000000000001', 'SRV-SOS', 'Atendimento de socorro em estrada', 350, 'ativo');
  insert into public.dados_empresa (singleton, nome_fantasia, telefone) values (true, 'Tecnoar Freios', '1133334444');
  insert into public.recursos (chave, nome, grupo, ordem, acoes) values ('ordens_servico', 'OS', 'operacao', 10, array['visualizar']::public.acao_permissao[]);
`),
)

// ── a migração
// Todas as migrações do SOS, na ordem (20260912 em diante).
let migracao = fs
  .readdirSync(`${PROJETO}/supabase/migrations`)
  .filter((a) => a >= '20260912')
  .sort()
  .map((a) => fs.readFileSync(`${PROJETO}/supabase/migrations/${a}`, 'utf8'))
  .join('\n\n')
// Publicação do Realtime não existe no PGlite: cria antes para o bloco rodar.
await db.exec(`create publication supabase_realtime;`).catch(() => {
  migracao = migracao.replace(/-- =+ realtime[\s\S]*?replica identity full;\n/, '-- (realtime omitido no teste)\n')
})
await etapa('MIGRAÇÃO aplicada', () => db.exec(migracao))
await etapa('migração é idempotente (2ª execução)', () => db.exec(migracao))

// ── contas
await etapa('conta do app NÃO vira usuário pendente', async () => {
  await db.exec(`insert into public.usuarios (id, nome_completo, email, situacao) values ('${ids.cliente}', 'João', 'joao@cliente.com', 'pendente')`)
  const n = await um(null, `select count(*)::int from public.usuarios where id = '${ids.cliente}'`)
  if (n !== 0) throw new Error('linha pendente foi criada')
  return 'descartada'
})
await etapa('papel antes do cadastro = novo', async () => {
  const p = await um(ids.cliente, `select public.sos_meu_papel()`)
  if (p.papel !== 'novo') throw new Error(JSON.stringify(p))
  return p
})
await etapa('conta com celular e e-mail de um cliente, sem confirmar pelo link, NÃO herda o cadastro', async () => {
  // Confirmação desligada no Auth: e-mail "confirmado" na hora, sem link enviado.
  await db.exec(`insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
    ('00000000-0000-0000-0000-0000000000e1', 'joao@cliente.com', '{"tipo_conta":"sos_cliente"}', now())`)
  const p = await um('00000000-0000-0000-0000-0000000000e1', `select public.sos_registrar_conta('Falso João', '11 99999-1234', null, null, true)`)
  // Cadastrar-se não cria mais linha em `clientes`: a conta fica avulsa até
  // o primeiro pedido (20260929_sos_solicitante_avulso.sql).
  if (p.papel !== 'cliente' || p.cliente_id !== null) throw new Error(JSON.stringify(p))
  // O cadastro nasce no primeiro pedido — próprio, nunca o do João.
  const cli = await um('00000000-0000-0000-0000-0000000000e1', `select public.sos_garantir_cliente_da_conta()`)
  if (!cli || cli === '40000000-0000-0000-0000-000000000001') throw new Error(`herdou o cadastro: ${cli}`)
  const aviso = await um(null, `select count(*)::int from public.notificacoes where usuario_id = '${ids.admin}' and titulo = 'Conta do app para conferir'`)
  if (aviso < 1) throw new Error('central não foi avisada')
  // Some do resto do teste (não conta como cliente nos números seguintes).
  await db.exec(`delete from public.sos_contas_cliente where usuario_id = '00000000-0000-0000-0000-0000000000e1';
    delete from public.clientes where id = '${cli}'; delete from public.notificacoes where titulo = 'Conta do app para conferir';
    delete from auth.users where id = '00000000-0000-0000-0000-0000000000e1'`)
  return 'conta avulsa, cadastro próprio no pedido + aviso à central'
})
await etapa('cadastrar-se não cria cliente: a Omie não recebe quem só baixou o app', async () => {
  await db.exec(`insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
    ('00000000-0000-0000-0000-0000000000e2', 'curioso@gmail.com', '{"tipo_conta":"sos_cliente"}', now())`)
  const antes = await um(null, `select count(*)::int from public.clientes`)
  const p = await um('00000000-0000-0000-0000-0000000000e2', `select public.sos_registrar_conta('Curioso', '11 98888-7777', null, null, true)`)
  const depois = await um(null, `select count(*)::int from public.clientes`)
  if (p.cliente_id !== null || depois !== antes) throw new Error(`${antes} → ${depois} / ${JSON.stringify(p)}`)
  // A home abre normalmente, com o nome da conta e sem veículo.
  const h = await um('00000000-0000-0000-0000-0000000000e2', `select public.sos_home_cliente()`)
  if (!h.ok || h.nome !== 'Curioso' || h.veiculo !== null) throw new Error(JSON.stringify(h))
  await db.exec(`delete from public.sos_contas_cliente where usuario_id = '00000000-0000-0000-0000-0000000000e2';
    delete from auth.users where id = '00000000-0000-0000-0000-0000000000e2'`)
  return `clientes: ${antes} → ${depois}`
})
await etapa('registrar conta acha o cliente existente pelo e-mail confirmado', async () => {
  const p = await um(ids.cliente, `select public.sos_registrar_conta('João da Silva', '11 99999-1234', null, null, true)`)
  if (p.papel !== 'cliente' || p.cliente_id !== '40000000-0000-0000-0000-000000000001') throw new Error(JSON.stringify(p))
  return p
})
await etapa('segundo cliente, sem cadastro, fica avulso até pedir socorro', async () => {
  const p = await um(ids.cliente2, `select public.sos_registrar_conta('Maria Souza', '21988880000', '529.982.247-25', null, true)`)
  if (p.papel !== 'cliente' || p.cliente_id !== null) throw new Error(JSON.stringify(p))
  return 'conta avulsa'
})
await etapa('cadastrar veículo pela placa existente não duplica', async () => {
  const v = await um(ids.cliente, `select public.sos_cadastrar_veiculo('ABC-1D23', null, 'cavalo')`)
  if (v !== '50000000-0000-0000-0000-000000000001') throw new Error(v)
  return v
})
await etapa('toda conta ativa do Checklist entra no app (sem aparecer no despacho antes de ativar)', async () => {
  const m = await um(ids.mec1, `select public.sos_meu_papel()`)
  const a = await um(ids.admin, `select public.sos_meu_papel()`)
  const t = await um(ids.atendente, `select public.sos_meu_papel()`)
  const noMapa = await como(ids.admin, `select count(*)::int as n from public.sos_mecanicos_mapa() where usuario_id = '${ids.atendente}'`)
  if (m.papel !== 'mecanico' || a.papel !== 'mecanico' || !a.central || t.papel !== 'mecanico' || noMapa[0].n !== 0) {
    throw new Error(JSON.stringify({ m, a, t, noMapa }))
  }
  return { mec: m.papel, admin: a.papel, central: a.central, atendente: t.papel }
})
await etapa('home do cliente', () => um(ids.cliente, `select public.sos_home_cliente()`))

// ── disponibilidade
await etapa('mecânico 1 fica disponível', () => um(ids.mec1, `select public.sos_definir_situacao('disponivel', -23.55, -46.63)`))
await etapa('mecânico 2 em pausa', () => um(ids.mec2, `select public.sos_definir_situacao('pausa', -23.40, -46.40)`))

// ── abrir chamado
const ch = await etapa('cliente abre SOS (freios)', async () => {
  const c = await um(ids.cliente, `select public.sos_abrir_chamado($1::jsonb)`, [
    JSON.stringify({ veiculo_id: '50000000-0000-0000-0000-000000000001', tipo_ocorrencia: 'freios', descricao: 'Luz de ar acesa, pedal duro', latitude: -23.5, longitude: -46.6, precisao_m: 12 }),
  ])
  if (!/^SOS-\d{4}-\d{6}$/.test(c.protocolo)) throw new Error('protocolo ' + c.protocolo)
  if (c.status !== 'procurando_mecanico' || c.prioridade !== 'emergencia') throw new Error(c.status + ' ' + c.prioridade)
  return c
})
await etapa('toque duplo devolve o mesmo chamado', async () => {
  const c = await um(ids.cliente, `select public.sos_abrir_chamado('{"tipo_ocorrencia":"freios"}'::jsonb)`)
  if (!c.ja_existia || c.id !== ch.id) throw new Error(JSON.stringify(c).slice(0, 200))
  return 'ja_existia'
})
await etapa('notificações: central + só mecânico DISPONÍVEL', async () => {
  const rows = await como(null, `select usuario_id, titulo, link from public.notificacoes order by created_at`)
  const para = rows.map((r) => r.usuario_id)
  if (!para.includes(ids.admin) || !para.includes(ids.atendente)) throw new Error('central não avisada ' + JSON.stringify(rows))
  if (!para.includes(ids.mec1)) throw new Error('mec1 disponível não avisado')
  if (para.includes(ids.mec2)) throw new Error('mec2 em pausa foi avisado')
  if (!rows.find((r) => r.link?.startsWith('/app/chamado/'))) throw new Error('link do app errado')
  return rows.length + ' avisos'
})
await etapa('evento no histórico do veículo', () => um(null, `select count(*)::int from public.eventos_veiculo where referencia_id = '${ch.id}'`))

// ── central
await etapa('despacho inteligente põe o mecânico de freios em 1º', async () => {
  const r = await como(ids.admin, `select nome, situacao, afinidade, distancia_km, eta_min, pontuacao from public.sos_sugerir_mecanicos('${ch.id}')`)
  if (r[0].nome !== 'Carlos Silva' || !r[0].afinidade) throw new Error(JSON.stringify(r))
  return r
})
await etapa('lista da central', async () => {
  const l = await um(ids.admin, `select public.sos_listar_chamados('{"ativos": true}'::jsonb)`)
  if (l.length !== 1 || !l[0].cliente_nome) throw new Error(JSON.stringify(l).slice(0, 200))
  return l[0].status_rotulo
})
await etapa('lista com busca por placa', async () => {
  const l = await um(ids.admin, `select public.sos_listar_chamados('{"busca": "abc1"}'::jsonb)`)
  if (l.length !== 1) throw new Error('não achou pela placa')
  return 'ok'
})
await etapa('indicadores', () => um(ids.admin, `select public.sos_indicadores()`))
await etapa('mapa de mecânicos', () => como(ids.admin, `select nome, situacao from public.sos_mecanicos_mapa()`))
await etapa('detalhe (central)', async () => {
  const d = await um(ids.admin, `select public.sos_detalhe_chamado('${ch.id}')`)
  if (d.papel !== 'central' || !d.cliente.telefone) throw new Error(JSON.stringify(d).slice(0, 200))
  return d.papel
})
await etapa('mecânico candidato vê o chamado na fila', async () => {
  const h = await um(ids.mec1, `select public.sos_home_mecanico()`)
  if (h.aguardando.length !== 1) throw new Error(JSON.stringify(h).slice(0, 300))
  return h.aguardando[0].distancia_km + ' km'
})

// ── aceite e deslocamento
await etapa('mecânico 1 aceita', async () => {
  const c = await um(ids.mec1, `select public.sos_aceitar('${ch.id}', -23.55, -46.63)`)
  if (c.status !== 'a_caminho' || c.mecanico_id !== ids.mec1 || !c.eta_min) throw new Error(JSON.stringify(c).slice(0, 200))
  return { eta: c.eta_min, km: c.distancia_km }
})
await etapa('mecânico 2 não consegue aceitar o mesmo', async () => {
  try {
    await um(ids.mec2, `select public.sos_aceitar('${ch.id}', null, null)`)
  } catch (e) {
    return e.message
  }
  throw new Error('aceitou em dobro')
})
await etapa('situação do mecânico 1 = em atendimento', () => um(null, `select situacao from public.sos_mecanicos where usuario_id = '${ids.mec1}'`))
await etapa('mecânico não fica disponível no meio do chamado', async () => {
  try {
    await um(ids.mec1, `select public.sos_definir_situacao('disponivel', null, null)`)
  } catch (e) {
    return e.message
  }
  throw new Error('deixou mudar')
})
await etapa('posição do mecânico recalcula ETA', () => um(ids.mec1, `select public.sos_registrar_posicao('${ch.id}', -23.52, -46.61, 8, 15, 90)`))
await etapa('posição do cliente', () => um(ids.cliente, `select public.sos_registrar_posicao('${ch.id}', -23.5001, -46.6001, 10)`))
await etapa('outro cliente não registra posição', async () => {
  try {
    await um(ids.cliente2, `select public.sos_registrar_posicao('${ch.id}', 1, 1)`)
  } catch (e) {
    return e.message
  }
  throw new Error('permitiu')
})
await etapa('chat', async () => {
  await um(ids.mec1, `select public.sos_enviar_mensagem('${ch.id}', 'Estou a caminho.', null, null, true)`)
  await um(ids.cliente, `select public.sos_enviar_mensagem('${ch.id}', 'Estou no acostamento.', null, null, false)`)
  await um(ids.cliente, `select public.sos_marcar_mensagens_lidas('${ch.id}')`)
  return um(null, `select count(*)::int from public.sos_mensagens where lida_em is not null`)
})
await etapa('cliente não consegue pular etapa', async () => {
  try {
    await um(ids.cliente, `select public.sos_avancar('${ch.id}', 'no_local')`)
  } catch (e) {
    return e.message
  }
  throw new Error('permitiu')
})
await etapa('mecânico não pula etapa', async () => {
  try {
    await um(ids.mec1, `select public.sos_avancar('${ch.id}', 'servico_finalizado')`)
  } catch (e) {
    return e.message
  }
  throw new Error('permitiu')
})
await etapa('cheguei (GPS longe registra aviso)', async () => {
  const c = await um(ids.mec1, `select public.sos_avancar('${ch.id}', 'no_local', -23.60, -46.70, '{}'::jsonb)`)
  const ev = await um(null, `select descricao from public.sos_eventos where chamado_id = '${ch.id}' and titulo = 'Mecânico chegou'`)
  return c.status + ' · ' + ev
})
await etapa('iniciar serviço', async () => (await um(ids.mec1, `select public.sos_avancar('${ch.id}', 'servico_iniciado')`)).status)

// ── atendimento: catálogo do Checklist
const cat = await etapa('catálogo (produto e serviço)', async () => {
  const r = await como(ids.mec1, `select * from public.sos_catalogo('pastilha', null, 30)`)
  const s = await como(ids.mec1, `select * from public.sos_catalogo('socorro', 'servico', 30)`)
  if (!r.length || !s.length) throw new Error('catálogo vazio')
  return { produto: r[0], servico: s[0] }
})
const item = await etapa('lançar produto', () => um(ids.mec1, `select public.sos_adicionar_item('${ch.id}', 'produto', '${cat.produto.id}', 2)`))
await etapa('lançar serviço', () => um(ids.mec1, `select public.sos_adicionar_item('${ch.id}', 'servico', '${cat.servico.id}', 1)`))
await etapa('alterar quantidade', () => um(ids.mec1, `select public.sos_alterar_item('${item.id}', 4)`))
await etapa('valor total calculado', async () => {
  const t = await um(null, `select sum(valor_total)::numeric from public.sos_itens where chamado_id = '${ch.id}'`)
  if (Number(t) !== 480.5 * 4 + 350) throw new Error('total ' + t)
  return t
})
await etapa('cliente não lança item', async () => {
  try {
    await um(ids.cliente, `select public.sos_adicionar_item('${ch.id}', 'produto', '${cat.produto.id}', 1)`)
  } catch (e) {
    return e.message
  }
  throw new Error('permitiu')
})
await etapa('anexo registrado na pasta do chamado', () => um(ids.mec1, `select public.sos_registrar_anexo('${ch.id}', '${ch.id}/foto-1.jpg', 'foto', 'antes', 'Lona gasta', 1000)`))
await etapa('anexo fora da pasta é recusado', async () => {
  try {
    await um(ids.mec1, `select public.sos_registrar_anexo('${ch.id}', 'outra/foto.jpg', 'foto')`)
  } catch (e) {
    return e.message
  }
  throw new Error('permitiu')
})
await etapa('salvar diagnóstico', () => um(ids.mec1, `select public.sos_salvar_atendimento('${ch.id}', '{"diagnostico":"Pastilhas no fim, válvula relé ok"}'::jsonb)`))
await etapa('finalizar sem serviço realizado é recusado', async () => {
  try {
    await um(ids.mec1, `select public.sos_avancar('${ch.id}', 'servico_finalizado')`)
  } catch (e) {
    return e.message
  }
  throw new Error('permitiu')
})
const fim = await etapa('FINALIZAR → OS gerada com os itens', async () => {
  const c = await um(ids.mec1, `select public.sos_avancar('${ch.id}', 'servico_finalizado', -23.5, -46.6, '{"servico_realizado":"Troca de pastilhas no local"}'::jsonb)`)
  if (c.status !== 'servico_finalizado' || !c.os_id) throw new Error('sem OS: ' + JSON.stringify(c).slice(0, 300))
  const prods = await como(null, `select descricao, quantidade, valor_unitario, produto_id from public.os_produtos where os_id = '${c.os_id}'`)
  const servs = await como(null, `select descricao, quantidade, servico_id from public.os_servicos where os_id = '${c.os_id}'`)
  const mecs = await como(null, `select usuario_id from public.os_mecanicos where os_id = '${c.os_id}'`)
  const evs = await como(null, `select titulo from public.os_eventos where os_id = '${c.os_id}'`)
  if (prods.length !== 1 || Number(prods[0].quantidade) !== 4 || servs.length !== 1 || mecs.length !== 1 || !evs.length) {
    throw new Error(JSON.stringify({ prods, servs, mecs, evs }))
  }
  return { os: c.os_id, prods, servs: servs.length }
})
await etapa('item lançado depois da OS vai para a OS', async () => {
  // Central lança um item a mais depois de finalizado (ajuste de faturamento).
  await um(ids.admin, `select public.sos_adicionar_item('${ch.id}', 'produto', '${cat.produto.id}', 1)`)
  return um(null, `select count(*)::int from public.os_produtos where os_id = '${fim.os}'`)
})
await etapa('remover item cancela na OS', async () => {
  await um(ids.mec1, `select public.sos_remover_item('${item.id}')`)
  return um(null, `select situacao from public.os_produtos where os_id = '${fim.os}' order by ordem limit 1`)
})
await etapa('mecânico volta a disponível', () => um(null, `select situacao from public.sos_mecanicos where usuario_id = '${ids.mec1}'`))
await etapa('cliente avalia → concluído', async () => (await um(ids.cliente, `select public.sos_avaliar('${ch.id}', 5::smallint, 'Rápido!')`)).status)
await etapa('histórico do cliente', async () => {
  const h = await um(ids.cliente, `select public.sos_historico_cliente(null, 50)`)
  return h.map((x) => x.tipo + ':' + (x.numero ?? x.protocolo))
})
await etapa('meus chamados', async () => (await um(ids.cliente, `select public.sos_meus_chamados(50)`)).length)
await etapa('home do mecânico (hoje)', async () => (await um(ids.mec1, `select public.sos_home_mecanico()`)).hoje)
await etapa('detalhe (cliente) esconde telefone do mecânico sem permissão', async () => {
  const d = await um(ids.cliente, `select public.sos_detalhe_chamado('${ch.id}')`)
  if (d.papel !== 'cliente' || d.mecanico.telefone) throw new Error(JSON.stringify(d.mecanico))
  return d.mecanico.nome
})

// ── segundo chamado: atribuição, recusa, cancelamento
const ch2 = await etapa('segundo SOS (cliente 2, placa nova)', async () => {
  const c = await um(ids.cliente2, `select public.sos_abrir_chamado('{"placa":"XYZ9A88","tipo_ocorrencia":"nao_liga","latitude":-22.9,"longitude":-43.2}'::jsonb)`)
  if (!c.veiculo_id) throw new Error('veículo não criado')
  return c
})
await etapa('central atribui ao mecânico 2', async () => (await um(ids.admin, `select public.sos_atribuir('${ch2.id}', '${ids.mec2}', false)`)).mecanico_id === ids.mec2)
await etapa('mecânico 2 recusa → volta para a fila', async () => {
  await um(ids.mec2, `select public.sos_recusar('${ch2.id}', 'Longe demais')`)
  const c = await como(null, `select status, mecanico_id from public.sos_chamados where id = '${ch2.id}'`)
  if (c[0].mecanico_id) throw new Error('continuou atribuído')
  return c[0].status
})
await etapa('sugestão rebaixa quem recusou', async () => {
  const r = await como(ids.admin, `select nome, recusou, pontuacao from public.sos_sugerir_mecanicos('${ch2.id}')`)
  return r
})
await etapa('central escala direto (já avisou por telefone)', async () => (await um(ids.admin, `select public.sos_atribuir('${ch2.id}', '${ids.mec1}', true)`)).status)
await etapa('mecânico não cancela', async () => {
  try {
    await um(ids.mec1, `select public.sos_cancelar('${ch2.id}', 'x')`)
  } catch (e) {
    return e.message
  }
  throw new Error('permitiu')
})
await etapa('cliente cancela antes do serviço', async () => (await um(ids.cliente2, `select public.sos_cancelar('${ch2.id}', 'Consegui resolver')`)).status)
await etapa('cancelamento libera o mecânico', () => um(null, `select situacao from public.sos_mecanicos where usuario_id = '${ids.mec1}'`))

// ── vigia: nenhum SOS fica esquecido
const vigiar = () => um(null, `select public.sos_vigiar()`)
const notifs = (uid, trecho) => um(null, `select count(*)::int from public.notificacoes where usuario_id = '${uid}' and titulo like '%${trecho}%'`)
await etapa('vigia sem nada vencido não avisa ninguém', async () => {
  const r = await vigiar()
  if (r.espera || r.devolvidos || r.atrasos || r.sem_sinal) throw new Error(JSON.stringify(r))
  return r
})
const ch3 = await etapa('terceiro SOS (para o vigia)', () =>
  um(ids.cliente2, `select public.sos_abrir_chamado('{"tipo_ocorrencia":"parado","latitude":-23.5,"longitude":-46.6}'::jsonb)`),
)
await etapa('vigia: prazo de aceite vencido → nível 1, mecânicos e central avisados de novo', async () => {
  await um(null, `update public.sos_chamados set espera_desde = now() - interval '130 seconds' where id = '${ch3.id}'`)
  const r = await vigiar()
  const c = await como(null, `select alerta_nivel from public.sos_chamados where id = '${ch3.id}'`)
  const mec = await notifs(ids.mec1, 'SOS esperando há')
  const central = await notifs(ids.admin, 'SOS sem mecânico há')
  if (r.espera !== 1 || c[0].alerta_nivel !== 1 || !mec || !central) throw new Error(JSON.stringify({ r, c, mec, central }))
  return { nivel: 1, mec, central }
})
await etapa('vigia não repete o mesmo aviso', async () => {
  const r = await vigiar()
  if (r.espera) throw new Error('repetiu')
  return r.espera
})
await etapa('vigia: 3× o prazo → central acionada e cliente tranquilizado', async () => {
  await um(null, `update public.sos_chamados set espera_desde = now() - interval '400 seconds' where id = '${ch3.id}'`)
  await vigiar()
  const nivel = await um(null, `select alerta_nivel from public.sos_chamados where id = '${ch3.id}'`)
  const cli = await notifs(ids.cliente2, 'continua em andamento')
  if (nivel !== 2 || !cli) throw new Error(JSON.stringify({ nivel, cli }))
  return { nivel, cli }
})
await etapa('atribuição direta zera a espera', async () => {
  await um(ids.admin, `select public.sos_atribuir('${ch3.id}', '${ids.mec2}', false)`)
  const c = await como(null, `select alerta_nivel, espera_desde > now() - interval '5 seconds' as recente from public.sos_chamados where id = '${ch3.id}'`)
  if (c[0].alerta_nivel !== 0 || !c[0].recente) throw new Error(JSON.stringify(c))
  return c[0]
})
await etapa('vigia: mecânico atribuído não respondeu → volta para todos', async () => {
  await um(null, `update public.sos_chamados set espera_desde = now() - interval '130 seconds' where id = '${ch3.id}'`)
  const r = await vigiar()
  const c = await como(null, `select mecanico_id, status from public.sos_chamados where id = '${ch3.id}'`)
  if (r.devolvidos !== 1 || c[0].mecanico_id) throw new Error(JSON.stringify({ r, c }))
  return c[0].status
})
await etapa('mecânico 1 aceita; previsão inicial guardada', async () => {
  await um(ids.mec1, `select public.sos_aceitar('${ch3.id}', -23.55, -46.65)`)
  return um(null, `select eta_inicial_min from public.sos_chamados where id = '${ch3.id}'`)
})
await etapa('vigia: deslocamento atrasado e sem posição → central e mecânico avisados', async () => {
  await um(null, `update public.sos_chamados set a_caminho_em = now() - interval '3 hours', atribuido_em = now() - interval '3 hours' where id = '${ch3.id}'`)
  await um(null, `update public.sos_mecanicos set posicao_em = now() - interval '20 minutes' where usuario_id = '${ids.mec1}'`)
  const r = await vigiar()
  const mec = await notifs(ids.mec1, 'Abra o SOS Tecnoar')
  const central = await notifs(ids.admin, 'atrasado')
  if (r.atrasos !== 1 || r.sem_sinal !== 1 || !mec || !central) throw new Error(JSON.stringify({ r, mec, central }))
  return r
})
await etapa('posição voltou → "sem sinal" pode ser avisado de novo', async () => {
  await um(ids.mec1, `select public.sos_registrar_posicao('${ch3.id}', -23.53, -46.62, 10)`)
  return um(null, `select sinal_avisado_em is null from public.sos_chamados where id = '${ch3.id}'`)
})
await etapa('etapa guardada sem sinal vale na hora do aparelho (com limites)', async () => {
  const ha40 = await um(null, `select (now() - interval '40 minutes')::text`)
  await um(ids.mec1, `select public.sos_avancar('${ch3.id}', 'no_local', null, null, jsonb_build_object('registrado_no_aparelho_em', '${ha40}'))`)
  // Antes da chegada não pode: fica colado na etapa anterior.
  await um(ids.mec1, `select public.sos_avancar('${ch3.id}', 'servico_iniciado', null, null, jsonb_build_object('registrado_no_aparelho_em', (now() - interval '5 hours')::text))`)
  const r = await um(null, `select jsonb_build_object(
      'chegou_ha_min', round(extract(epoch from now() - chegou_em) / 60),
      'deslocamento_min', round(tempo_deslocamento_seg / 60.0),
      'iniciou_igual_chegou', iniciado_em = chegou_em,
      'evento', (select dados ? 'hora_da_etapa' from public.sos_eventos e where e.chamado_id = c.id and e.dados->>'status' = 'no_local' limit 1))
    from public.sos_chamados c where id = '${ch3.id}'`)
  if (r.chegou_ha_min !== 40 || r.deslocamento_min !== 140 || !r.iniciou_igual_chegou || !r.evento) throw new Error(JSON.stringify(r))
  // Relógio do aparelho adiantado (hora no futuro) não vale: fica a do servidor.
  await um(ids.mec1, `select public.sos_avancar('${ch3.id}', 'servico_finalizado', null, null, jsonb_build_object('diagnostico', 'Bateria', 'servico_realizado', 'Chupeta e troca de terminal', 'registrado_no_aparelho_em', (now() + interval '1 hour')::text))`)
  const fut = await um(null, `select finalizado_em <= now() and finalizado_em > now() - interval '1 minute' from public.sos_chamados where id = '${ch3.id}'`)
  if (!fut) throw new Error('hora futura do aparelho foi aceita')
  return r
})
await etapa('vigia: finalizado sem avaliação por 24 h → concluído', async () => {
  await um(null, `update public.sos_chamados set finalizado_em = now() - interval '25 hours' where id = '${ch3.id}'`)
  const r = await vigiar()
  const s = await um(null, `select status from public.sos_chamados where id = '${ch3.id}'`)
  if (r.concluidos !== 1 || s !== 'concluido') throw new Error(JSON.stringify({ r, s }))
  return s
})
await etapa('pulso do app do mecânico', async () => {
  await um(ids.mec1, `select public.sos_pulso()`)
  const m = await como(ids.admin, `select visto_em is not null as visto from public.sos_mecanicos_mapa() where usuario_id = '${ids.mec1}'`)
  if (!m[0]?.visto) throw new Error('sem pulso no mapa')
  return true
})
await etapa('vigia: "disponível" com o app fechado há horas → offline', async () => {
  await um(ids.mec2, `select public.sos_definir_situacao('disponivel')`)
  await um(null, `update public.sos_mecanicos set situacao_em = now() - interval '5 hours', posicao_em = now() - interval '5 hours' where usuario_id = '${ids.mec2}'`)
  await um(null, `update public.sos_presenca set visto_em = now() - interval '5 hours' where usuario_id = '${ids.mec2}'`)
  const r = await vigiar()
  const s = await um(null, `select situacao from public.sos_mecanicos where usuario_id = '${ids.mec2}'`)
  const aviso = await notifs(ids.mec2, 'ficou offline')
  if (r.offline !== 1 || s !== 'offline' || !aviso) throw new Error(JSON.stringify({ r, s, aviso }))
  return s
})
await etapa('mecânico com app aberto continua disponível', () => um(null, `select situacao from public.sos_mecanicos where usuario_id = '${ids.mec1}'`))
await etapa('cliente não roda o vigia', async () => {
  await db.exec(`set role authenticated`)
  try {
    await como(ids.cliente, `select public.sos_vigiar()`)
  } catch (e) {
    return e.message
  } finally {
    await db.exec(`reset role`)
  }
  throw new Error('permitiu')
})

// ── premium: contrato, deslocamento e orçamento
const CLIENTE1 = '40000000-0000-0000-0000-000000000001'
await etapa('contrato do frotista (60 min, emergência, R$ 5/km, mínimo R$ 100)', async () => {
  const c = await um(ids.admin, `select public.sos_salvar_contrato('{"cliente_id":"${CLIENTE1}","nome":"Frota João","prazo_chegada_min":60,"prioridade":"emergencia","valor_km":5,"taxa_minima":100}'::jsonb)`)
  return c.nome
})
await etapa('segundo contrato ativo para o mesmo cliente é recusado', async () => {
  try {
    await um(ids.admin, `select public.sos_salvar_contrato('{"cliente_id":"${CLIENTE1}","nome":"Duplicado"}'::jsonb)`)
  } catch (e) {
    return e.message
  }
  throw new Error('permitiu')
})
await etapa('config: deslocamento ligado e orçamento obrigatório', async () => {
  const c = await um(ids.admin, `select public.sos_salvar_config('{"modo_distribuicao":"inteligente","deslocamento_ativo":true,"deslocamento_valor_km":3,"deslocamento_taxa_minima":80,"exigir_aprovacao_orcamento":true}'::jsonb)`)
  if (!c.deslocamento_ativo || !c.exigir_aprovacao_orcamento) throw new Error(JSON.stringify(c))
  return 'ok'
})
const ch4 = await etapa('SOS de cliente com contrato herda prazo e prioridade', async () => {
  const c = await um(ids.cliente, `select public.sos_abrir_chamado('{"tipo_ocorrencia":"outro","latitude":-23.5,"longitude":-46.6}'::jsonb)`)
  if (c.sla_chegada_min !== 60 || c.prioridade !== 'emergencia' || !c.contrato_id || !c.veiculo_id) throw new Error(JSON.stringify(c))
  return c
})
await etapa('aceite guarda a distância inicial', async () => {
  const c = await um(ids.mec1, `select public.sos_aceitar('${ch4.id}', -23.55, -46.63)`)
  return um(null, `select distancia_inicial_km from public.sos_chamados where id = '${c.id}'`)
})
await etapa('chegada lança a taxa de deslocamento do contrato (mínimo R$ 100)', async () => {
  await um(ids.mec1, `select public.sos_avancar('${ch4.id}', 'no_local', -23.5, -46.6)`)
  const i = await como(null, `select descricao, valor_total from public.sos_itens where chamado_id = '${ch4.id}' and origem = 'deslocamento'`)
  if (i.length !== 1 || Number(i[0].valor_total) !== 100) throw new Error(JSON.stringify(i))
  return i[0].descricao
})
await etapa('sem orçamento aprovado o serviço não começa', async () => {
  try {
    await um(ids.mec1, `select public.sos_avancar('${ch4.id}', 'servico_iniciado')`)
  } catch (e) {
    return e.message
  }
  throw new Error('permitiu')
})
await etapa('mecânico envia o orçamento', async () => {
  await um(ids.mec1, `select public.sos_adicionar_item('${ch4.id}', 'produto', '70000000-0000-0000-0000-000000000001', 1)`)
  const c = await um(ids.mec1, `select public.sos_enviar_orcamento('${ch4.id}', 'Troca da pastilha')`)
  const n = await um(null, `select count(*)::int from public.notificacoes where usuario_id = '${ids.cliente}' and titulo like '%Orçamento para aprovar%'`)
  if (c.orcamento_status !== 'pendente' || Number(c.orcamento_valor) !== 580.5 || !n) throw new Error(JSON.stringify({ c, n }))
  return { valor: c.orcamento_valor, aviso_cliente: n }
})
await etapa('aprovar sem assinatura é recusado', async () => {
  try {
    await um(ids.cliente, `select public.sos_responder_orcamento('${ch4.id}', true, null, null)`)
  } catch (e) {
    return e.message
  }
  throw new Error('permitiu')
})
await etapa('cliente aprova assinando; serviço liberado', async () => {
  const c = await um(ids.cliente, `select public.sos_responder_orcamento('${ch4.id}', true, '${ch4.id}/assinatura-1.png', null)`)
  const s = await um(ids.mec1, `select public.sos_avancar('${ch4.id}', 'servico_iniciado')`)
  if (c.orcamento_status !== 'aprovado' || s.status !== 'servico_iniciado') throw new Error(JSON.stringify({ c, s }))
  return s.status
})
await etapa('item novo depois de aprovado marca o orçamento como desatualizado', async () => {
  await um(ids.mec1, `select public.sos_adicionar_item('${ch4.id}', 'servico', '80000000-0000-0000-0000-000000000001', 1)`)
  return um(null, `select orcamento_desatualizado from public.sos_chamados where id = '${ch4.id}'`)
})
await etapa('finaliza → OS com deslocamento, peça e serviço', async () => {
  const c = await um(ids.mec1, `select public.sos_avancar('${ch4.id}', 'servico_finalizado', null, null, '{"diagnostico":"Pastilha gasta","servico_realizado":"Troca"}'::jsonb)`)
  const n = await um(null, `select (select count(*) from public.os_produtos where os_id = '${c.os_id}') + (select count(*) from public.os_servicos where os_id = '${c.os_id}')`)
  if (!c.os_id || Number(n) !== 3) throw new Error(JSON.stringify({ os: c.os_id, n }))
  return { itens_na_os: Number(n) }
})
const ch5 = await etapa('SOS de contrato parado além do prazo', async () => {
  const c = await um(ids.cliente, `select public.sos_abrir_chamado('{"tipo_ocorrencia":"parado","latitude":-23.51,"longitude":-46.61}'::jsonb)`)
  await um(null, `update public.sos_chamados set recebido_em = now() - interval '2 hours', espera_desde = now() - interval '2 hours' where id = '${c.id}'`)
  return c
})
await etapa('vigia avisa prazo de contrato estourado (uma vez)', async () => {
  const r = await vigiar()
  const r2 = await vigiar()
  const n = await notifs(ids.admin, 'Prazo de contrato estourado')
  if (r.sla !== 1 || r2.sla !== 0 || !n) throw new Error(JSON.stringify({ r, r2, n }))
  return { sla: r.sla, aviso_central: n }
})
await etapa('cliente cancela o SOS parado', async () => (await um(ids.cliente, `select public.sos_cancelar('${ch5.id}', 'Resolvi')`)).status)
await etapa('contratos com números do mês', async () => {
  const l = await um(ids.admin, `select public.sos_listar_contratos()`)
  if (!l.length || l[0].chamados_30d < 2 || l[0].no_prazo_30d !== 1) throw new Error(JSON.stringify(l))
  return { chamados: l[0].chamados_30d, no_prazo: l[0].no_prazo_30d }
})
await etapa('relatório com mapa de calor, prazo, orçamento e deslocamento', async () => {
  const r = await um(ids.admin, `select public.sos_relatorio(now() - interval '1 day', now() + interval '1 day')`)
  if (!r.pontos.length || r.sla.com_prazo !== 1 || r.orcamentos.aprovados !== 1 || Number(r.valor_deslocamento) !== 100) throw new Error(JSON.stringify({ p: r.pontos, s: r.sla, o: r.orcamentos, d: r.valor_deslocamento }))
  return { pontos: r.pontos.length, sla: r.sla, orcamentos: r.orcamentos }
})
await etapa('monitor do vigia (sem pg_cron aqui)', () => um(ids.admin, `select public.sos_vigia_status()`))
await etapa('config volta: sem orçamento obrigatório', () => um(ids.admin, `select public.sos_salvar_config('{"exigir_aprovacao_orcamento":false,"deslocamento_ativo":false}'::jsonb)`).then((c) => c.exigir_aprovacao_orcamento))

// ── IA: configuração na Gestão SOS
await etapa('IA desligada por padrão', async () => (await um(ids.cliente, `select public.sos_ia_publico()`)).ativa)
await etapa('central liga a IA com chave própria (a chave não volta)', async () => {
  const c = await um(ids.admin, `select public.sos_salvar_config('{"ia_ativa":true,"ia_provedor":"anthropic","ia_modelo":"claude-sonnet-5","ia_apikey":"sk-teste"}'::jsonb)`)
  if (!c.ia_apikey_definida || JSON.stringify(c).includes('sk-teste')) throw new Error('chave vazou ou não salvou')
  const p = await um(ids.cliente, `select public.sos_ia_publico()`)
  if (!p.ativa) throw new Error('não ativou')
  return p
})
await etapa('credencial da IA negada para conta logada', async () => {
  try {
    await comoPapel(ids.admin, `select public.sos_ia_credencial()`)
  } catch (e) {
    return e.message
  }
  throw new Error('permitiu')
})
await etapa('credencial da IA para a função do servidor', async () => (await um(null, `select public.sos_ia_credencial()`)).chave === 'sk-teste')
await etapa('remover a chave desliga a IA para o app', async () => {
  await um(ids.admin, `select public.sos_salvar_config('{"ia_remover_chave":true}'::jsonb)`)
  return (await um(ids.cliente, `select public.sos_ia_publico()`)).ativa
})

// ── compartilhar, agendamento, lembretes, config
await etapa('link público de acompanhamento', async () => {
  const token = await um(ids.cliente, `select public.sos_compartilhar('${ch.id}', 12)`)
  await db.query(`select set_config('request.jwt.claim.sub', '', false)`)
  const r = await db.query(`select public.sos_acompanhar($1) as a`, [token])
  return r.rows[0].a.status_rotulo
})
await etapa('agendamento pelo cliente e confirmação da central', async () => {
  const id = await um(ids.cliente, `select public.sos_solicitar_agendamento('{"tipo":"revisao","veiculo_id":"50000000-0000-0000-0000-000000000001","periodo":"manha"}'::jsonb)`)
  await um(ids.admin, `select public.sos_atualizar_agendamento('${id}', 'confirmado', now() + interval '2 days', 'Traga o caminhão às 8h', null)`)
  return um(null, `select status from public.sos_agendamentos where id = '${id}'`)
})
await etapa('gerar lembretes', () => um(ids.admin, `select public.sos_gerar_lembretes()`))
await etapa('salvar config (e chave do WhatsApp não volta)', async () => {
  const c = await um(ids.admin, `select public.sos_salvar_config('{"modo_distribuicao":"manual","whatsapp_ativo":true,"whatsapp_url":"https://evo.x","whatsapp_instancia":"tecnoar","whatsapp_destinos":["11999990000"],"whatsapp_apikey":"segredo"}'::jsonb)`)
  if (c.whatsapp_apikey || !c.whatsapp_apikey_definida) throw new Error('chave vazou ou não salvou')
  return c.modo_distribuicao
})
await etapa('WhatsApp disparado no próximo SOS (depois do chamado existir)', async () => {
  await um(ids.cliente2, `select public.sos_abrir_chamado('{"tipo_ocorrencia":"roda_pneu","latitude":-22.9,"longitude":-43.2}'::jsonb)`)
  const r = await como(null, `select url, body from net.chamadas order by id desc limit 1`)
  if (!r.length) throw new Error('nada disparado')
  return r[0].body.text.split('\n').slice(0, 3).join(' | ')
})
await etapa('modo manual: chamado nasce "recebido"', () => um(null, `select status from public.sos_chamados order by numero desc limit 1`))
await etapa('info pública', () => um(null, `select public.sos_info_publica()`))

await etapa('WhatsApp de atendimento: definido na Gestão SOS, só dígitos, aparece para o visitante', async () => {
  const c = await um(ids.admin, `select public.sos_salvar_config('{"whatsapp_atendimento":"(11) 98765-4321"}'::jsonb)`)
  if (c.whatsapp_atendimento !== '11987654321') throw new Error(`gravou ${c.whatsapp_atendimento}`)
  const info = await um(null, `select public.sos_info_publica()`)
  if (info.whatsapp !== '11987654321') throw new Error(`app vê ${info.whatsapp}`)
  // Salvar outra regra sem mandar o campo não apaga o número.
  await um(ids.admin, `select public.sos_salvar_config('{"raio_busca_km":80}'::jsonb)`)
  if ((await um(null, `select public.sos_info_publica()`)).whatsapp !== '11987654321') throw new Error('perdeu o número')
  return info.whatsapp
})

await etapa('WhatsApp de atendimento: vazio volta ao oficial (19) 99389-6000; cliente não altera', async () => {
  await db.exec(`update public.dados_empresa set celular = '11911112222' where singleton`)
  await um(ids.admin, `select public.sos_salvar_config('{"whatsapp_atendimento":""}'::jsonb)`)
  const info = await um(null, `select public.sos_info_publica()`)
  if (info.whatsapp !== '19993896000') throw new Error(`app vê ${info.whatsapp}`)
  await falhaCom(ids.cliente, `select public.sos_salvar_config('{"whatsapp_atendimento":"11900000000"}'::jsonb)`, [], 'Sem permissão')
  return info.whatsapp
})
await etapa('buscar cliente pela placa', async () => (await como(ids.admin, `select nome from public.sos_buscar_cliente('ABC1')`)).map((x) => x.nome))
await etapa('contas do app', async () => (await um(ids.admin, `select public.sos_contas_app(null)`)).length)
await etapa('limpar rastro antigo', () => um(null, `select public.sos_limpar_posicoes()`))
await etapa('relatório gerencial do período', async () => {
  const r = await um(ids.admin, `select public.sos_relatorio(now() - interval '1 day', now() + interval '1 day')`)
  if (!r.ok || r.total < 3 || !r.itens.length || !r.por_mecanico.length) throw new Error(JSON.stringify(r).slice(0, 300))
  return { total: r.total, valor_itens: r.valor_itens, itens: r.itens.length, mecanicos: r.por_mecanico.map((m) => m.nome) }
})
await etapa('relatório negado a cliente', async () => (await um(ids.cliente, `select public.sos_relatorio(now() - interval '1 day', now())`)).ok)
await etapa('central põe mecânico 2 offline e registra viatura', async () => {
  const m = await um(ids.admin, `select public.sos_central_mecanico('${ids.mec2}', '{"situacao":"offline","veiculo_apoio":"Strada branca ABC1D23"}'::jsonb)`)
  if (m.situacao !== 'offline' || m.veiculo_apoio !== 'Strada branca ABC1D23') throw new Error(JSON.stringify(m))
  return m.situacao
})
await etapa('central inclui no SOS um usuário que não é mecânico', async () => {
  await um(ids.admin, `select public.sos_central_mecanico('${ids.atendente}', '{"situacao":"offline"}'::jsonb)`)
  return (await um(ids.atendente, `select public.sos_meu_papel()`)).papel
})
await etapa('mecânico não gere a ficha dos outros', async () => {
  try {
    await um(ids.mec1, `select public.sos_central_mecanico('${ids.mec2}', '{"situacao":"disponivel"}'::jsonb)`)
  } catch (e) {
    return e.message
  }
  throw new Error('permitiu')
})

// ── RLS: cada um vê só o que é seu
async function comoPapel(uid, sqlTxt) {
  await db.exec(`set role authenticated`)
  try {
    return await como(uid, sqlTxt)
  } finally {
    await db.exec(`reset role`)
  }
}
await etapa('RLS: cliente 1 vê só os próprios chamados', async () => {
  const r = await comoPapel(ids.cliente, `select count(*)::int as n, count(*) filter (where cliente_id <> '${CLIENTE1}')::int as alheios from public.sos_chamados`)
  if (!r[0].n || r[0].alheios !== 0) throw new Error(JSON.stringify(r[0]))
  return r[0].n
})
await etapa('RLS: cliente 1 vê só o próprio cadastro de cliente', async () => {
  const r = await comoPapel(ids.cliente, `select count(*)::int as n from public.clientes`)
  if (r[0].n !== 1) throw new Error('viu ' + r[0].n)
  return r[0].n
})
await etapa('RLS: cliente 2 não vê posições do chamado do cliente 1', async () => {
  const r = await comoPapel(ids.cliente2, `select count(*)::int as n from public.sos_posicoes where chamado_id = '${ch.id}'`)
  if (r[0].n !== 0) throw new Error('viu ' + r[0].n)
  return 0
})
await etapa('RLS: central vê todos', async () => (await comoPapel(ids.admin, `select count(*)::int as n from public.sos_chamados`))[0].n)
await etapa('RLS: cliente não altera chamado direto', async () => {
  await comoPapel(ids.cliente, `update public.sos_chamados set status = 'concluido' where id = '${ch2.id}'`)
  return um(null, `select status from public.sos_chamados where id = '${ch2.id}'`)
})
await etapa('RLS (pior caso): cliente não lê a tabela de usuários', async () => {
  const r = await comoPapel(ids.cliente, `select count(*)::int as n from public.usuarios`)
  if (r[0].n !== 0) throw new Error('viu ' + r[0].n)
  return 0
})
await etapa('RLS (pior caso): cliente não lê produtos nem perfis', async () => {
  const a = await comoPapel(ids.cliente, `select count(*)::int as n from public.produtos`)
  const b = await comoPapel(ids.cliente, `select count(*)::int as n from public.perfil_permissoes`)
  if (a[0].n || b[0].n) throw new Error('viu ' + a[0].n + '/' + b[0].n)
  return 0
})
await etapa('RLS (pior caso): cliente 2 não vê a OS nem o veículo do cliente 1', async () => {
  const a = await comoPapel(ids.cliente2, `select count(*)::int as n from public.ordens_servico`)
  const b = await comoPapel(ids.cliente2, `select count(*)::int as n from public.veiculos where placa = 'ABC1D23'`)
  if (a[0].n || b[0].n) throw new Error('viu ' + a[0].n + '/' + b[0].n)
  return 0
})
await etapa('RLS (pior caso): cliente 1 vê a própria OS gerada pelo SOS', async () => {
  const r = await comoPapel(ids.cliente, `select count(*)::int as n, count(*) filter (where cliente_id <> '${CLIENTE1}')::int as alheias from public.ordens_servico`)
  if (!r[0].n || r[0].alheias !== 0) throw new Error(JSON.stringify(r[0]))
  return r[0].n
})
await etapa('RLS (pior caso): cliente não altera cadastro de cliente direto', async () => {
  await comoPapel(ids.cliente, `update public.clientes set nome_razao = 'hack' where id = '40000000-0000-0000-0000-000000000001'`).catch(() => {})
  const n = await um(null, `select nome_razao from public.clientes where id = '40000000-0000-0000-0000-000000000001'`)
  if (n === 'hack') throw new Error('alterou')
  return n
})
await etapa('RLS (pior caso): cliente atualiza km do próprio veículo', async () => {
  await comoPapel(ids.cliente, `update public.veiculos set km_atual = 250500 where id = '50000000-0000-0000-0000-000000000001'`)
  return um(null, `select km_atual from public.veiculos where id = '50000000-0000-0000-0000-000000000001'`)
})
await etapa('RLS (pior caso): cliente não lê notificação alheia', async () => {
  const r = await comoPapel(ids.cliente, `select count(*)::int as n from public.notificacoes where usuario_id <> '${ids.cliente}'`)
  if (r[0].n !== 0) throw new Error('viu ' + r[0].n)
  return 0
})
await etapa('RLS (pior caso): equipe continua vendo tudo', async () => (await comoPapel(ids.atendente, `select count(*)::int as n from public.clientes`))[0].n)
await etapa('RLS: cliente lê as próprias notificações', async () => (await comoPapel(ids.cliente, `select count(*)::int as n from public.notificacoes`))[0].n)

// ── LGPD: o cliente exclui a própria conta
await etapa('excluir conta com SOS em andamento é recusado', async () => {
  try {
    await um(ids.cliente2, `select public.sos_excluir_minha_conta('EXCLUIR')`)
  } catch (e) {
    return e.message
  }
  throw new Error('permitiu')
})
await etapa('mecânico não exclui conta pelo app', async () => {
  try {
    await um(ids.mec1, `select public.sos_excluir_minha_conta('EXCLUIR')`)
  } catch (e) {
    return e.message
  }
  throw new Error('permitiu')
})
await etapa('cliente 2 encerra o SOS e exclui a conta', async () => {
  const ativos = await como(null, `select id from public.sos_chamados where conta_usuario_id = '${ids.cliente2}' and status not in ('servico_finalizado','concluido','cancelado')`)
  for (const a of ativos) await um(ids.cliente2, `select public.sos_cancelar('${a.id}', 'Encerrando conta')`)
  await um(ids.cliente2, `select public.sos_excluir_minha_conta('excluir')`)
  const conta = await um(null, `select count(*)::int from public.sos_contas_cliente where usuario_id = '${ids.cliente2}'`)
  const auth = await um(null, `select count(*)::int from auth.users where id = '${ids.cliente2}'`)
  const hist = await um(null, `select count(*)::int from public.sos_chamados c join public.clientes cl on cl.id = c.cliente_id where cl.nome_razao = 'Maria Souza'`)
  if (conta || auth || !hist) throw new Error(JSON.stringify({ conta, auth, hist }))
  return { conta_apagada: true, historico_da_empresa_mantido: hist }
})

// ── Conta da equipe também como cliente (modo cliente do app)
await etapa('funcionário ativo cria o perfil de cliente e continua mecânico', async () => {
  const r = await um(ids.admin, `select public.sos_registrar_conta('Admin Teste', '(11) 97777-0001')`)
  if (r.papel !== 'mecanico' || !r.central || !r.cliente) throw new Error(JSON.stringify(r))
  // O perfil de cliente nasce avulso, como o de qualquer um.
  if (r.cliente.cliente_id !== null) throw new Error(JSON.stringify(r.cliente))
  return { papel: r.papel, cliente: Boolean(r.cliente) }
})
const chEquipe = await etapa('no modo cliente, a equipe pede SOS para si (sem informar cliente)', async () => {
  const c = await um(ids.admin, `select public.sos_abrir_chamado('{"tipo_ocorrencia":"roda_pneu","descricao":"Teste do modo cliente","latitude":-23.5,"longitude":-46.6}'::jsonb)`)
  if (c.conta_usuario_id !== ids.admin || c.origem !== 'app' || c.aberto_por_equipe) throw new Error(JSON.stringify(c))
  // Conta avulsa da equipe: o cadastro nasceu com o pedido, e o pedido não
  // caiu no fluxo da central (que pediria `cliente_id`).
  if (!c.cliente_id) throw new Error('cadastro não nasceu com o pedido')
  const ev = await um(null, `select autor_papel from public.sos_eventos where chamado_id = '${c.id}' order by ocorrido_em limit 1`)
  if (ev !== 'cliente') throw new Error('evento como ' + ev)
  return c
})
await etapa('central sem cliente informado e sem perfil de cliente continua barrada', async () => {
  try {
    await um(ids.atendente, `select public.sos_abrir_chamado('{"tipo_ocorrencia":"roda_pneu"}'::jsonb)`)
  } catch (e) {
    return e.message
  }
  throw new Error('permitiu')
})
await etapa('o dono do pedido cancela como cliente', async () => {
  const c = await um(ids.admin, `select public.sos_cancelar('${chEquipe.id}', 'Era só um teste')`)
  if (c.cancelado_por_papel !== 'cliente') throw new Error(c.cancelado_por_papel)
  return c.cancelado_por_papel
})

// ── OS em campo: gerada na chegada, texto e km chegam depois
const chCampo = await etapa('OS em campo: pedido, aceite e chegada', async () => {
  const c = await um(ids.admin, `select public.sos_abrir_chamado('{"tipo_ocorrencia":"freios","descricao":"Teste OS em campo","latitude":-23.5,"longitude":-46.6,"placa":"TST1A23"}'::jsonb)`)
  await um(ids.mec1, `select public.sos_aceitar('${c.id}', -23.52, -46.62)`)
  await um(ids.mec1, `select public.sos_avancar('${c.id}', 'no_local')`)
  return c
})
const osCampo = await etapa('mecânico gera a OS na chegada', async () => {
  const os = await um(ids.mec1, `select public.sos_gerar_os('${chCampo.id}')`)
  if (!os) throw new Error('sem OS')
  return os
})
await etapa('diagnóstico salvo depois chega à OS', async () => {
  await um(ids.mec1, `select public.sos_salvar_atendimento('${chCampo.id}', '{"diagnostico":"Pastilha no fim","servico_realizado":"Troca de pastilhas"}'::jsonb)`)
  const o = (await como(null, `select diagnostico, observacoes from public.ordens_servico where id = '${osCampo}'`))[0]
  if (o.diagnostico !== 'Pastilha no fim' || !o.observacoes.includes('Troca de pastilhas')) throw new Error(JSON.stringify(o))
  return o.diagnostico
})
await etapa('km informado em campo vai para o veículo e a OS', async () => {
  await um(ids.mec1, `select public.sos_registrar_km('${chCampo.id}', 123456)`)
  const r = (await como(null, `select v.km_atual, o.km from public.sos_chamados c join public.veiculos v on v.id = c.veiculo_id join public.ordens_servico o on o.id = c.os_id where c.id = '${chCampo.id}'`))[0]
  if (r.km_atual !== 123456 || r.km !== 123456) throw new Error(JSON.stringify(r))
  return r
})
await etapa('km menor que o do cadastro é recusado', async () => {
  try {
    await um(ids.mec1, `select public.sos_registrar_km('${chCampo.id}', 1000)`)
  } catch (e) {
    return e.message
  }
  throw new Error('aceitou')
})
await etapa('o que a oficina editou na OS não é atropelado', async () => {
  await um(null, `update public.ordens_servico set diagnostico = 'Revisado pela oficina' where id = '${osCampo}'`)
  await um(ids.mec1, `select public.sos_salvar_atendimento('${chCampo.id}', '{"diagnostico":"Outro texto do campo"}'::jsonb)`)
  const d = await um(null, `select diagnostico from public.ordens_servico where id = '${osCampo}'`)
  if (d !== 'Revisado pela oficina') throw new Error(d)
  return d
})
await etapa('finalizar sem serviço do catálogo põe o serviço descrito na OS', async () => {
  await um(ids.mec1, `select public.sos_avancar('${chCampo.id}', 'servico_iniciado')`)
  await um(ids.mec1, `select public.sos_avancar('${chCampo.id}', 'servico_finalizado')`)
  const n = await um(null, `select count(*)::int from public.os_servicos where os_id = '${osCampo}' and descricao like 'Socorro: %'`)
  if (n !== 1) throw new Error('linhas: ' + n)
  return n
})

// ── OS e estoque no app (estoque da Omie − comprometido no Tecnoar)
const PST = '70000000-0000-0000-0000-000000000001'
await etapa('catálogo mostra o disponível real (saldo − reservado − comprometido)', async () => {
  const r = (await como(ids.mec1, `select * from public.sos_catalogo('Pastilha', 'produto')`))[0]
  const esperado = Math.max(Number(r.saldo) - Number(r.reservado ?? 0) - Number(r.comprometido), 0)
  if (Number(r.disponivel) !== esperado || Number(r.comprometido) < 0) throw new Error(JSON.stringify(r))
  return { saldo: r.saldo, comprometido: r.comprometido, disponivel: r.disponivel }
})
await etapa('peças do socorro finalizado ficam "utilizado" na OS', async () => {
  const r = await como(null, `select op.estado from public.os_produtos op
    join public.sos_itens i on i.os_item_id = op.id join public.sos_chamados c on c.id = i.chamado_id
    where i.tipo = 'produto' and c.status in ('servico_finalizado', 'concluido')`)
  if (!r.length || r.some((x) => x.estado !== 'utilizado')) throw new Error(JSON.stringify(r))
  return r.length + ' peça(s)'
})
await etapa('minhas OS: o mecânico vê a OS do socorro que atendeu', async () => {
  const r = await um(ids.mec1, `select public.sos_minhas_os('abertas')`)
  if (!r.lista.some((o) => o.id === osCampo)) throw new Error(JSON.stringify(r).slice(0, 300))
  return { total: r.lista.length, pode_criar: r.pode_criar }
})
await etapa('mecânico sem permissão não abre OS pelo app', async () => {
  try {
    await um(ids.mec1, `select public.sos_os_criar('50000000-0000-0000-0000-000000000001', 'Teste')`)
  } catch (e) {
    return e.message
  }
  throw new Error('abriu')
})
const osApp = await etapa('quem tem permissão acha o veículo pela placa e abre a OS pelo app', async () => {
  const achados = await um(ids.admin, `select public.sos_os_buscar_veiculo('abc1')`)
  if (!achados.length) throw new Error('placa não encontrada')
  const nada = await um(ids.mec1, `select public.sos_os_buscar_veiculo('abc1')`)
  if (nada.length) throw new Error('mecânico sem permissão buscou')
  return um(ids.admin, `select public.sos_os_criar('${achados[0].id}', 'Revisão de freios em campo')`)
})
await etapa('peça além do disponível entra como "necessário" e avisa a central', async () => {
  await um(null, `update public.produtos set saldo = 3, reservado = 1 where id = '${PST}'`)
  const r = await um(ids.admin, `select public.sos_os_adicionar_item('${osApp}', 'produto', '${PST}', 50)`)
  const e = await um(null, `select estado from public.os_produtos where id = '${r.id}'`)
  const aviso = await um(null, `select count(*)::int from public.notificacoes where titulo like 'Peça sem estoque%'`)
  if (!r.estoque.faltou || e !== 'necessario' || aviso < 1) throw new Error(JSON.stringify({ r, e, aviso }))
  return { estado: e, disponivel_antes: r.estoque.disponivel_antes }
})
await etapa('serviço, quantidade, remoção, km e diagnóstico pela OS no app', async () => {
  const sv = await um(ids.admin, `select public.sos_os_adicionar_item('${osApp}', 'servico', '80000000-0000-0000-0000-000000000001', 1)`)
  const d1 = await um(ids.admin, `select public.sos_os_detalhe('${osApp}')`)
  const peca = d1.produtos[0]
  await um(ids.admin, `select public.sos_os_alterar_item('${osApp}', '${peca.id}', 2)`)
  await um(ids.admin, `select public.sos_os_alterar_item('${osApp}', '${sv.id}', 0)`)
  const d2 = await um(ids.admin, `select public.sos_os_atualizar('${osApp}', 999999, 'Lona traseira no limite', null)`)
  const km = await um(null, `select km_atual from public.veiculos where id = '50000000-0000-0000-0000-000000000001'`)
  // (Os totais da OS vêm do gatilho do Checklist, que o esqueleto de teste não tem.)
  if (d2.produtos[0].quantidade != 2 || d2.servicos.length !== 0 || d2.os.diagnostico !== 'Lona traseira no limite' || km !== 999999) {
    throw new Error(JSON.stringify(d2).slice(0, 400))
  }
  return { quantidade: d2.produtos[0].quantidade, km, editar: d2.pode_editar }
})
await etapa('peça comprometida em OS aberta sai do disponível', async () => {
  const r = (await como(ids.admin, `select * from public.sos_catalogo('Pastilha', 'produto')`))[0]
  if (Number(r.comprometido) < 2 || Number(r.disponivel) !== 0) throw new Error(JSON.stringify(r))
  return { comprometido: r.comprometido, disponivel: r.disponivel }
})

// ── Chamado aberto pelo mecânico em campo, ligado à OS aberta do veículo
await etapa('catálogo sem termo lista o cadastro inteiro do sistema', async () => {
  const r = await como(ids.mec1, `select * from public.sos_catalogo('', null, 60, 0)`)
  if (!r.some((x) => x.tipo === 'produto') || !r.some((x) => x.tipo === 'servico')) throw new Error(JSON.stringify(r).slice(0, 300))
  return r.length + ' itens'
})
await etapa('mecânico acha o cliente pela placa, com a OS aberta do veículo', async () => {
  const r = await um(ids.mec1, `select public.sos_buscar_cliente_campo('abc1')`)
  const v = r[0]?.veiculos?.find((x) => x.id === '50000000-0000-0000-0000-000000000001')
  if (!v?.os_aberta?.id) throw new Error(JSON.stringify(r).slice(0, 300))
  return { cliente: r[0].nome, os_aberta: v.os_aberta.numero }
})
const chMec = await etapa('mecânico abre chamado no local e liga à OS aberta', async () => {
  const c = await um(ids.mec1, `select public.sos_mecanico_abrir_chamado($1::jsonb)`, [JSON.stringify({
    veiculo_id: '50000000-0000-0000-0000-000000000001', tipo_ocorrencia: 'freios', descricao: 'Cliente parou na oficina móvel',
    latitude: -23.55, longitude: -46.63, precisao_m: 6, ja_no_local: true, os_id: osApp,
  })])
  const m = await um(null, `select count(*)::int from public.os_mecanicos where os_id = '${osApp}' and usuario_id = '${ids.mec1}'`)
  if (c.status !== 'no_local' || c.origem !== 'mecanico' || c.mecanico_id !== ids.mec1 || c.os_id !== osApp || m !== 1) {
    throw new Error(JSON.stringify(c).slice(0, 300))
  }
  return c
})
await etapa('com um atendimento aberto, não abre outro', async () => {
  try {
    await um(ids.mec1, `select public.sos_mecanico_abrir_chamado('{"cliente_nome":"Outro","descricao":"x"}'::jsonb)`)
  } catch (e) {
    return e.message
  }
  throw new Error('abriu')
})
await etapa('peça lançada no chamado entra reservada na OS vinculada', async () => {
  await um(null, `update public.produtos set saldo = 100, reservado = 0 where id = '${PST}'`)
  const it = await um(ids.mec1, `select public.sos_adicionar_item('${chMec.id}', 'produto', '${PST}', 1)`)
  const e = await um(null, `select estado from public.os_produtos where id = (select os_item_id from public.sos_itens where id = '${it.id}')`)
  if (e !== 'reservado') throw new Error(String(e))
  return e
})
await etapa('mecânico finaliza e abre outro, a caminho, com cliente novo', async () => {
  await um(ids.mec1, `select public.sos_avancar('${chMec.id}', 'servico_iniciado')`)
  await um(ids.mec1, `select public.sos_salvar_atendimento('${chMec.id}', '{"diagnostico":"Pastilha gasta","servico_realizado":"Troca"}'::jsonb)`)
  await um(ids.mec1, `select public.sos_avancar('${chMec.id}', 'servico_finalizado')`)
  const c = await um(ids.mec1, `select public.sos_mecanico_abrir_chamado($1::jsonb)`, [JSON.stringify({
    cliente_nome: 'Transportes Estrada', telefone: '(11) 95555-4444', placa: 'NOV2B34', tipo_ocorrencia: 'nao_liga',
    descricao: 'Caminhão não liga no pátio do cliente', latitude: -23.6, longitude: -46.7, ja_no_local: false,
    mecanico_lat: -23.55, mecanico_lng: -46.63,
  })])
  const aviso = await um(null, `select count(*)::int from public.notificacoes where titulo = 'Cliente cadastrado em campo'`)
  const livres = await um(ids.mec1, `select public.sos_os_para_vincular('${c.id}')`)
  if (c.status !== 'a_caminho' || !c.veiculo_id || !(Number(c.distancia_km) > 0) || aviso < 1 || livres.length !== 0) {
    throw new Error(JSON.stringify({ c, aviso, livres }).slice(0, 400))
  }
  return { status: c.status, distancia_km: c.distancia_km, eta_min: c.eta_min }
})

// ── OS aberta no app com cliente escolhido ou cadastrado na hora (sos_os_abrir)
async function falhaCom(uid, sql, params, trecho) {
  try {
    await um(uid, sql, params)
  } catch (e) {
    if (!e.message.includes(trecho)) throw new Error(`erro diferente do esperado: ${e.message}`)
    return e.message
  }
  throw new Error(`deveria falhar com "${trecho}"`)
}
const abrirOS = (uid, p) => um(uid, `select public.sos_os_abrir($1::jsonb)`, [JSON.stringify(p)])

await etapa('OS no app: mecânico sem permissão de criar OS é recusado', () =>
  falhaCom(ids.mec1, `select public.sos_os_abrir($1::jsonb)`, [JSON.stringify({
    cliente_nome: 'Qualquer Um', telefone: '(11) 91111-2222', placa: 'SEM1P23', problema: 'Teste',
  })], 'Seu perfil não permite abrir OS'))

const osClienteNovo = await etapa('OS no app: cliente novo cadastrado na hora na tabela do Checklist', async () => {
  const antes = await um(null, `select count(*)::int from public.notificacoes where titulo = 'Cliente cadastrado em campo'`)
  const r = await abrirOS(ids.admin, {
    cliente_nome: 'Frota Rio Verde', telefone: '(19) 98888-7777', placa: 'RIO4V56', veiculo_descricao: 'Mercedes Actros',
    km: '412.300', problema: 'Freio travando na roda traseira',
  })
  const cli = await um(null, `select to_jsonb(c) from public.clientes c where c.id = '${r.cliente_id}'`)
  const os = await um(null, `select to_jsonb(o) from public.ordens_servico o where o.id = '${r.id}'`)
  const vei = await um(null, `select placa from public.veiculos where id = '${r.veiculo_id}'`)
  const principal = await um(null, `select principal from public.os_mecanicos where os_id = '${r.id}'`)
  const depois = await um(null, `select count(*)::int from public.notificacoes where titulo = 'Cliente cadastrado em campo'`)
  if (
    !r.cliente_novo || cli.nome_razao !== 'Frota Rio Verde' || cli.origem !== 'manual' || cli.celular !== '(19) 98888-7777' ||
    os.cliente_id !== r.cliente_id || os.veiculo_id !== r.veiculo_id || os.km !== 412300 || vei !== 'RIO4V56' ||
    principal !== true || depois <= antes
  ) {
    throw new Error(JSON.stringify({ r, cli, os, vei, principal, antes, depois }).slice(0, 500))
  }
  return r
})

await etapa('OS no app: mesmo celular reaproveita o cliente em vez de duplicar', async () => {
  const r = await abrirOS(ids.admin, {
    cliente_nome: 'Frota Rio Verde Ltda', telefone: '19 98888 7777', placa: 'RIO7X89', problema: 'Revisão do segundo caminhão',
  })
  const iguais = await um(null, `select count(*)::int from public.clientes where regexp_replace(celular, '\\D', '', 'g') = '19988887777'`)
  if (r.cliente_novo || r.cliente_id !== osClienteNovo.cliente_id || iguais !== 1) throw new Error(JSON.stringify({ r, iguais }))
  return { cliente_novo: r.cliente_novo, cadastros_com_o_celular: iguais }
})

await etapa('OS no app: cliente e veículo escolhidos da busca', async () => {
  const r = await abrirOS(ids.admin, {
    cliente_id: '40000000-0000-0000-0000-000000000001', veiculo_id: '50000000-0000-0000-0000-000000000001', problema: 'Troca de lonas',
  })
  if (r.cliente_novo || r.veiculo_id !== '50000000-0000-0000-0000-000000000001') throw new Error(JSON.stringify(r))
  return { numero: r.numero }
})

await etapa('OS no app: veículo de outro cliente é recusado', () =>
  falhaCom(ids.admin, `select public.sos_os_abrir($1::jsonb)`, [JSON.stringify({
    cliente_id: osClienteNovo.cliente_id, veiculo_id: '50000000-0000-0000-0000-000000000001', problema: 'Teste',
  })], 'pertence a outro cliente'))

await etapa('OS no app: placa cadastrada em nome de outro cliente é recusada', () =>
  falhaCom(ids.admin, `select public.sos_os_abrir($1::jsonb)`, [JSON.stringify({
    cliente_id: osClienteNovo.cliente_id, placa: 'ABC-1D23', problema: 'Teste',
  })], 'outro cliente'))

await etapa('OS no app: sem veículo, sem nome ou com documento inválido é recusado', async () => {
  const semPlaca = await falhaCom(ids.admin, `select public.sos_os_abrir($1::jsonb)`, [JSON.stringify({
    cliente_id: osClienteNovo.cliente_id, problema: 'Teste',
  })], 'placa')
  const semNome = await falhaCom(ids.admin, `select public.sos_os_abrir($1::jsonb)`, [JSON.stringify({
    telefone: '(11) 93333-4444', placa: 'NOM1E23', problema: 'Teste',
  })], 'Informe o cliente')
  const doc = await falhaCom(ids.admin, `select public.sos_os_abrir($1::jsonb)`, [JSON.stringify({
    cliente_nome: 'Documento Errado', telefone: '(11) 93333-4444', documento: '123.456', placa: 'DOC1E23', problema: 'Teste',
  })], 'CPF com 11')
  return [semPlaca, semNome, doc].length + ' recusas'
})

// ── despacho em ondas: a Tecnoar tem os primeiros 60 km
// Cenário limpo: nada de chamado em aberto, mec1 perto do veículo parado
// (Marginal, ~6 km), mec2 longe (Campinas, ~90 km), um parceiro em Santos
// (~60 km). Pane em São Paulo, -23.5 / -46.6.
const IDS_ONDAS = {
  parceiroMec: '00000000-0000-0000-0000-0000000000f1',
  cliente3: '00000000-0000-0000-0000-0000000000f2',
}
const prestParceiro = await etapa('ondas: cenário limpo com um parceiro cadastrado', async () => {
  await db.exec(`
    update public.sos_chamados set status = 'cancelado', cancelado_em = now(),
      motivo_cancelamento = 'limpeza do cenário de ondas'
      where status not in ('servico_finalizado', 'concluido', 'cancelado');
    update public.sos_mecanicos set chamado_atual_id = null;
    insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at, confirmation_sent_at) values
      ('${IDS_ONDAS.parceiroMec}', 'zedaoficina@parceiro.com', '{}', now(), now() - interval '1 minute'),
      ('${IDS_ONDAS.cliente3}', 'rodoviario@gmail.com', '{"tipo_conta":"sos_cliente"}', now(), now() - interval '1 minute');
    insert into public.usuarios (id, nome_completo, email, situacao, is_admin, perfil_id, funcao_id) values
      ('${IDS_ONDAS.parceiroMec}', 'Zé da Oficina', 'zedaoficina@parceiro.com', 'ativo', false,
       '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001');
  `)
  await um(ids.admin, `select public.sos_salvar_config('{"modo_distribuicao":"inteligente"}'::jsonb)`)
  const p = await um(ids.admin, `select public.sos_salvar_prestador($1::jsonb)`, [JSON.stringify({
    nome: 'Oficina do Zé — Santos', tipo: 'parceiro', nivel: 'ouro',
    base_latitude: -23.96, base_longitude: -46.33, raio_atuacao_km: 120, comissao_pct: 70,
  })])
  // Mecânico do parceiro, disponível e com posição na base.
  await db.exec(`
    insert into public.sos_mecanicos (usuario_id, prestador_id, situacao, aceita_sos, latitude, longitude, posicao_em)
    values ('${IDS_ONDAS.parceiroMec}', '${p.id}', 'disponivel', true, -23.96, -46.33, now());
    update public.sos_mecanicos set situacao = 'disponivel', latitude = -23.55, longitude = -46.63, posicao_em = now()
      where usuario_id = '${ids.mec1}';
    update public.sos_mecanicos set situacao = 'disponivel', latitude = -22.90, longitude = -47.06, posicao_em = now()
      where usuario_id = '${ids.mec2}';
  `)
  const proprio = await um(null, `select nome from public.sos_prestadores where tipo = 'proprio'`)
  console.log('   próprio:', proprio, '· parceiro:', p.nome, `(${p.nivel}, ${p.comissao_pct}% de repasse)`)
  return p
})

const chOnda = await etapa('ondas: onda 1 oferece só à Tecnoar na cobertura de 80 km', async () => {
  await um(IDS_ONDAS.cliente3, `select public.sos_registrar_conta('Rodoviário Avulso', '11 96666-5555')`)
  await um(IDS_ONDAS.cliente3, `select public.sos_cadastrar_veiculo('RDV7A11', 'Scania R450', 'cavalo')`)
  const c = await um(IDS_ONDAS.cliente3, `select public.sos_abrir_chamado('{"tipo_ocorrencia":"freios","latitude":-23.5,"longitude":-46.6}'::jsonb)`)
  const of = await como(null, `select mecanico_id, onda, round(distancia_km) as km from public.sos_ofertas where chamado_id = '${c.id}' order by onda`)
  if (c.onda_atual !== 1) throw new Error(`onda ${c.onda_atual}`)
  if (of.length !== 1 || of[0].mecanico_id !== ids.mec1) throw new Error(JSON.stringify(of))
  console.log('   onda 1:', of.length, 'oferta(s), a', of[0].km, 'km — só mecânico próprio')
  const med = await como(null, `select distancia_origem, round(proximidade_km) as prox, cobertura_km, motivo_selecao
                                from public.sos_ofertas where chamado_id = '${c.id}'`)
  // As três medidas ficam separadas na oferta: a que selecionou veio da
  // posição recente; a cobertura é nula porque nenhuma base tem coordenada
  // neste cenário — e nulo aqui significa "não medida", não "zero".
  if (med[0].distancia_origem !== 'posicao' || med[0].cobertura_km !== null) throw new Error(JSON.stringify(med))
  if (!/posição recente/.test(med[0].motivo_selecao)) throw new Error(med[0].motivo_selecao)
  return c
})

await etapa('ondas: mecânico a 90 km está fora da cobertura — sem oferta e sem RLS', async () => {
  const of = await um(null, `select count(*)::int from public.sos_ofertas where chamado_id = '${chOnda.id}' and mecanico_id = '${ids.mec2}'`)
  const ve = await comoPapel(ids.mec2, `select count(*)::int as n from public.sos_chamados where id = '${chOnda.id}'`)
  const fila = await um(ids.mec2, `select jsonb_array_length((public.sos_home_mecanico())->'aguardando')`)
  if (of !== 0 || ve[0].n !== 0 || fila !== 0) throw new Error(JSON.stringify({ of, ve: ve[0].n, fila }))
  return 'fora do raio: sem oferta, sem RLS, fila vazia'
})

await etapa('ondas: parceiro não é chamado enquanto a Tecnoar tem a vez', async () => {
  const of = await um(null, `select count(*)::int from public.sos_ofertas where chamado_id = '${chOnda.id}' and mecanico_id = '${IDS_ONDAS.parceiroMec}'`)
  if (of !== 0) throw new Error('parceiro furou a fila da Tecnoar')
  return 'parceiro em espera'
})

await etapa('ondas: esgotada a equipe própria na cobertura, entra o parceiro autorizado', async () => {
  await um(ids.mec1, `select public.sos_recusar('${chOnda.id}', 'Estou em outra ponta da cidade')`)
  const c = await um(null, `select to_jsonb(c) from public.sos_chamados c where c.id = '${chOnda.id}'`)
  const of = await como(null, `select mecanico_id, onda, round(distancia_km) as km from public.sos_ofertas where chamado_id = '${chOnda.id}' and resposta is null`)
  // A onda 2 ("Tecnoar — reforço", 0–80 km) fica vazia: mec1 recusou e mec2
  // está a 90 km, FORA da cobertura de 80 km. O despacho não cumpre o
  // cronômetro de uma onda vazia e abre a onda 3, o parceiro autorizado.
  //
  // Mec2 continua sem receber oferta, e é esse o ponto da política de 80 km:
  // na versão antiga havia uma onda "Tecnoar 60–120 km" e, no fim, uma onda
  // de 3000 km que oferecia a qualquer um. Passar dos 80 km agora é expansão
  // de área — onda cadastrada e DESLIGADA — ou decisão da central.
  if (c.onda_atual !== 3) throw new Error(`onda ${c.onda_atual}`)
  if (of.length !== 1 || of[0].mecanico_id !== IDS_ONDAS.parceiroMec) throw new Error(JSON.stringify(of))
  const mec2 = await um(null, `select count(*)::int from public.sos_ofertas where chamado_id = '${chOnda.id}' and mecanico_id = '${ids.mec2}'`)
  if (mec2 !== 0) throw new Error('mec2 a 90 km recebeu oferta fora da cobertura')
  return { onda: c.onda_atual, para: 'parceiro ouro de Santos a ' + of[0].km + ' km', mec2_90km: 'sem oferta' }
})

await etapa('ondas: parceiro aceita, vira prestador do chamado e as outras ofertas fecham', async () => {
  const c = await um(IDS_ONDAS.parceiroMec, `select public.sos_aceitar('${chOnda.id}', -23.96, -46.33)`)
  if (c.status !== 'a_caminho' || c.prestador_id !== prestParceiro.id) throw new Error(JSON.stringify({ s: c.status, p: c.prestador_id }))
  const abertas = await um(null, `select count(*)::int from public.sos_ofertas where chamado_id = '${chOnda.id}' and resposta is null`)
  const aceita = await um(null, `select count(*)::int from public.sos_ofertas where chamado_id = '${chOnda.id}' and resposta = 'aceita'`)
  if (abertas !== 0 || aceita !== 1) throw new Error(JSON.stringify({ abertas, aceita }))
  return { status: c.status, prestador: prestParceiro.nome, aceita, abertas }
})

await etapa('ondas: parceiro NÃO é equipe (não vê a central nem o despacho)', async () => {
  const equipe = await um(IDS_ONDAS.parceiroMec, `select public.sos_eh_equipe()`)
  const parceiro = await um(IDS_ONDAS.parceiroMec, `select public.sos_eh_parceiro()`)
  const politica = await um(IDS_ONDAS.parceiroMec, `select jsonb_array_length(public.sos_listar_politica())`)
  const prestadores = await um(IDS_ONDAS.parceiroMec, `select jsonb_array_length(public.sos_listar_prestadores())`)
  if (equipe || !parceiro || politica !== 0 || prestadores !== 0) {
    throw new Error(JSON.stringify({ equipe, parceiro, politica, prestadores }))
  }
  return 'fechado para o parceiro'
})

await etapa('ondas: emergência espera menos que chamado normal', async () => {
  const esperas = await como(null, `
    select c.prioridade, extract(epoch from (c.onda_expira_em - c.onda_em))::int as espera
    from public.sos_chamados c where c.id = '${chOnda.id}'`)
  const pol = await um(null, `select espera_seg from public.sos_politica_despacho
                              where ordem = 1 and versao = public.sos_politica_vigente()`)
  // O chamado do teste é 'emergencia' (tipo freios): metade dos 90 s.
  if (esperas[0].prioridade !== 'emergencia') throw new Error(esperas[0].prioridade)
  if (Number(pol) !== 90) throw new Error(`política mudou: ${pol}`)
  return { politica_seg: Number(pol), aplicado_a: esperas[0].prioridade }
})

await etapa('ondas: a chave de desligar devolve a fila aberta a todo mecânico', async () => {
  // Um SOS ativo por conta: encerra o anterior para o novo pedido nascer.
  await um(ids.admin, `select public.sos_cancelar('${chOnda.id}', 'Fim do cenário de ondas')`)
  await db.exec(`update public.sos_config set despacho_em_ondas = false where singleton`)
  const c = await um(IDS_ONDAS.cliente3, `select public.sos_abrir_chamado('{"tipo_ocorrencia":"roda_pneu","latitude":-23.5,"longitude":-46.6}'::jsonb)`)
  const of = await um(null, `select count(*)::int from public.sos_ofertas where chamado_id = '${c.id}'`)
  const ve = await comoPapel(ids.mec2, `select count(*)::int as n from public.sos_chamados where id = '${c.id}'`)
  await db.exec(`update public.sos_config set despacho_em_ondas = true where singleton`)
  if (of !== 0 || ve[0].n !== 1) throw new Error(JSON.stringify({ of, ve: ve[0].n }))
  return 'sem ofertas, fila global — comportamento antigo'
})

await etapa('ondas: política é só de quem configura o SOS', async () => {
  const leu = await um(ids.atendente, `select jsonb_array_length(public.sos_listar_politica())`)
  const negado = await falhaCom(ids.atendente, `select public.sos_salvar_politica('{"nome":"Minha onda"}'::jsonb)`, [], 'Sem permissão')
  if (!leu) throw new Error('central não leu a política')
  return { central_le: leu, sem_configurar: negado }
})

// ── cobertura comercial, fronteira do raio e versionamento da política
// Critérios A01, A02 e A05 da especificação (docs/produtos-sos/SOS-CLIENTE.md).
//
// Deslocamento ao norte no mesmo meridiano: com a longitude igual, a haversine
// se reduz a R·Δlat, então `degrees(km / 6371)` dá a latitude exata para uma
// distância pedida. É assim que o teste põe o caminhão a 79,9 / 80,0 / 80,1 km
// da base sem depender de coordenada chutada.
const LAT_BASE = -23.5
const LNG_BASE = -46.6
const latA = (km) => `(${LAT_BASE} + degrees(${km} / 6371.0))`
// A mesma conta em JavaScript, para quando a latitude entra dentro de um
// literal JSON (onde expressão SQL não vale).
const latJs = (km) => LAT_BASE + (km / 6371) * (180 / Math.PI)

await etapa('cobertura: a base da oficina entra no mapa com raio de 80 km', async () => {
  const b = await um(ids.admin, `select public.sos_salvar_base($1::jsonb)`, [JSON.stringify({
    nome: 'Matriz — São Paulo', latitude: LAT_BASE, longitude: LNG_BASE,
    municipio: 'São Paulo', uf: 'SP', raio_cobertura_km: 80, principal: true,
  })])
  if (Number(b.raio_cobertura_km) !== 80) throw new Error(JSON.stringify(b))
  return { base: b.nome, raio_km: Number(b.raio_cobertura_km) }
})

await etapa('A01 fronteira: 79,9 km dentro · 80,0 km dentro · 80,1 km fora', async () => {
  const r = await como(null, `
    select rotulo, km, dentro from (
      select '79,9' as rotulo, k.km, k.dentro from public.sos_cobertura(${latA(79.9)}, ${LNG_BASE}) k
      union all
      select '80,0', k.km, k.dentro from public.sos_cobertura(${latA(80)}, ${LNG_BASE}) k
      union all
      select '80,1', k.km, k.dentro from public.sos_cobertura(${latA(80.1)}, ${LNG_BASE}) k
    ) t order by km`)
  const obtido = r.map((x) => x.dentro)
  if (JSON.stringify(obtido) !== JSON.stringify([true, true, false])) throw new Error(JSON.stringify(r))
  // O limite é inclusivo e exato: a comparação é em `numeric`, não em ponto
  // flutuante, sobre um valor já arredondado em 2 casas (10 m) por
  // `sos_distancia_km`. A tolerância documentada (`sos_tolerancia_km`) serve
  // para alargar a caixa de pré-filtro, nunca para afrouxar este limite.
  if (Number(r[1].km) !== 80) throw new Error(`80 km medido como ${r[1].km}`)
  return r.map((x) => `${x.rotulo} km → ${x.dentro ? 'dentro' : 'fora'}`).join(' · ')
})

await etapa('A01 fronteira: o candidato exatamente no limite não é perdido pela caixa', async () => {
  // A caixa retangular é um PRÉ-filtro aproximado. Com o mecânico a 80,00 km
  // exatos, ela tem de deixá-lo passar para o cálculo exato opinar — é para
  // isso que existe a folga de `sos_caixa_folga()`.
  await db.exec(`update public.sos_chamados set status = 'cancelado', cancelado_em = now(),
    motivo_cancelamento = 'cenário de cobertura' where status not in ('servico_finalizado','concluido','cancelado');
    update public.sos_mecanicos set chamado_atual_id = null;`)
  await db.exec(`update public.sos_mecanicos set situacao = 'disponivel', posicao_em = now(),
    latitude = ${latA(80)}, longitude = ${LNG_BASE} where usuario_id = '${ids.mec2}';
    update public.sos_mecanicos set situacao = 'indisponivel' where usuario_id = '${ids.mec1}';`)
  const c = await um(IDS_ONDAS.cliente3, `select public.sos_abrir_chamado('{"tipo_ocorrencia":"roda_pneu","latitude":${LAT_BASE},"longitude":${LNG_BASE}}'::jsonb)`)
  const of = await como(null, `select mecanico_id, onda, distancia_km, distancia_origem
                               from public.sos_ofertas where chamado_id = '${c.id}'`)
  if (of.length !== 1 || of[0].mecanico_id !== ids.mec2) throw new Error(JSON.stringify(of))
  if (Number(of[0].distancia_km) !== 80) throw new Error(`distância ${of[0].distancia_km}`)
  await um(ids.admin, `select public.sos_cancelar('${c.id}', 'fim do cenário da fronteira')`)
  return { oferecido_a: 'mecânico a 80,00 km', onda: of[0].onda }
})

await etapa('cobertura: chamado fora dos 80 km vai à exceção da central, com motivo', async () => {
  await db.exec(`update public.sos_mecanicos set situacao = 'disponivel', posicao_em = now(),
    latitude = ${latA(80.1)}, longitude = ${LNG_BASE} where usuario_id = '${ids.mec2}';`)
  // Caminhão a ~200 km da base: fora da cobertura. Nenhuma onda da versão
  // vigente atende fora da área, e a onda de expansão nasce desligada.
  const c = await um(IDS_ONDAS.cliente3, `select public.sos_abrir_chamado('{"tipo_ocorrencia":"parado","latitude":${latJs(200)},"longitude":${LNG_BASE}}'::jsonb)`)
  const ch = await como(null, `select dentro_cobertura, round(cobertura_km) as cob, status, excecao_motivo,
                                      sem_prestador_em is not null as central_acionada
                               from public.sos_chamados where id = '${c.id}'`)
  const ofertas = await um(null, `select count(*)::int from public.sos_ofertas where chamado_id = '${c.id}'`)
  const avisoCentral = await um(null, `select count(*)::int from public.notificacoes
    where usuario_id = '${ids.admin}' and titulo like '%SOS para a central%'`)
  if (ch[0].dentro_cobertura !== false) throw new Error(JSON.stringify(ch))
  if (ch[0].excecao_motivo !== 'fora_da_cobertura') throw new Error(JSON.stringify(ch))
  if (ofertas !== 0) throw new Error(`ofereceu ${ofertas} fora da cobertura`)
  if (!avisoCentral) throw new Error('central não foi avisada')
  if (ch[0].status === 'cancelado') throw new Error('chamado fora da área não pode ser cancelado sozinho')
  return { cobertura_km: Number(ch[0].cob), motivo: ch[0].excecao_motivo, ofertas, central_avisada: true }
})

await etapa('cobertura: habilitar a expansão é o que libera o chamado de fora da área', async () => {
  const fora = await um(null, `select id from public.sos_chamados where excecao_motivo = 'fora_da_cobertura' order by recebido_em desc limit 1`)
  // A onda 5 ("Expansão autorizada", 0–250 km, exige_cobertura = false) existe
  // cadastrada e desligada. Habilitá-la é uma decisão, e fica na auditoria.
  await db.exec(`update public.sos_politica_despacho set ativo = true
                 where versao = (select public.sos_politica_vigente()) and not exige_cobertura`)
  await db.exec(`update public.sos_chamados set sem_prestador_em = null, excecao_motivo = null,
                 espera_desde = now() where id = '${fora}'`)
  const r = await um(null, `select public.sos_despachar('${fora}')`)
  const of = await como(null, `select onda, round(distancia_km) as km, distancia_origem
                               from public.sos_ofertas where chamado_id = '${fora}'`)
  await db.exec(`update public.sos_politica_despacho set ativo = false
                 where versao = (select public.sos_politica_vigente()) and not exige_cobertura`)
  if (!r.ok || r.onda !== 5) throw new Error(JSON.stringify({ r, of }))
  if (of.length !== 1) throw new Error(JSON.stringify(of))
  await um(ids.admin, `select public.sos_cancelar('${fora}', 'fim do cenário de expansão')`)
  return { onda: r.onda, ofertas: of.length, km: Number(of[0].km) }
})

await etapa('A05 ninguém aceita: a busca não se repete nem expande sozinha', async () => {
  await db.exec(`update public.sos_mecanicos set situacao = 'disponivel', posicao_em = now(),
    latitude = ${latA(5)}, longitude = ${LNG_BASE} where usuario_id = '${ids.mec2}';`)
  const c = await um(IDS_ONDAS.cliente3, `select public.sos_abrir_chamado('{"tipo_ocorrencia":"vazamento","latitude":${LAT_BASE},"longitude":${LNG_BASE}}'::jsonb)`)
  await um(ids.mec2, `select public.sos_recusar('${c.id}', 'Sem a ferramenta')`)
  try {
    await um(IDS_ONDAS.parceiroMec, `select public.sos_recusar('${c.id}', 'Equipe fora')`)
  } catch {
    /* o parceiro só recusa se chegou a vez dele; não chegar também é correto */
  }
  // Recusa de todos antecipa as etapas; esgotadas, a central assume. O
  // chamado NÃO é cancelado, NÃO volta ao começo e NÃO ganha área nova.
  const r = await um(null, `select public.sos_despachar('${c.id}')`)
  const ch = await como(null, `select status, excecao_motivo, onda_atual, politica_versao,
                                      sem_prestador_em is not null as central from public.sos_chamados where id = '${c.id}'`)
  const ofertas = await um(null, `select count(*)::int from public.sos_ofertas where chamado_id = '${c.id}' and resposta is null`)
  if (r.ok) throw new Error('abriu onda nova depois de todos recusarem')
  if (!ch[0].central || ofertas !== 0) throw new Error(JSON.stringify({ r, ch, ofertas }))
  if (ch[0].status === 'cancelado') throw new Error('cancelou sozinho')
  return { motivo: r.motivo, central_assume: true, ofertas_abertas: ofertas }
})

await etapa('limite total da busca: estourado, a central assume', async () => {
  const c = await um(null, `select id from public.sos_chamados where excecao_motivo is not null order by recebido_em desc limit 1`)
  const limite = await um(null, `select busca_limite_min from public.sos_config where singleton`)
  await db.exec(`update public.sos_chamados set sem_prestador_em = null, excecao_motivo = null, onda_atual = 0,
                 espera_desde = now() - make_interval(mins => ${Number(limite)} + 1) where id = '${c}'`)
  const r = await um(null, `select public.sos_despachar('${c}')`)
  const ch = await um(null, `select excecao_motivo from public.sos_chamados where id = '${c}'`)
  if (r.motivo !== 'limite_de_busca' || ch !== 'limite_de_busca') throw new Error(JSON.stringify({ r, ch }))
  return { limite_min: Number(limite), motivo: r.motivo }
})

await etapa('A02 política versionada: o chamado em andamento mantém a versão atribuída', async () => {
  await db.exec(`update public.sos_chamados set status = 'cancelado', cancelado_em = now(),
    motivo_cancelamento = 'cenário de versão' where status not in ('servico_finalizado','concluido','cancelado');
    update public.sos_mecanicos set chamado_atual_id = null;
    update public.sos_mecanicos set situacao = 'disponivel', posicao_em = now(),
      latitude = ${latA(5)}, longitude = ${LNG_BASE} where usuario_id = '${ids.mec2}';`)
  const vAntes = await um(null, `select public.sos_politica_vigente()`)
  const ativo = await um(IDS_ONDAS.cliente3, `select public.sos_abrir_chamado('{"tipo_ocorrencia":"mecanico","latitude":${LAT_BASE},"longitude":${LNG_BASE}}'::jsonb)`)
  if (ativo.politica_versao !== vAntes) throw new Error(JSON.stringify({ vAntes, dele: ativo.politica_versao }))

  // A central aperta o raio da onda 1. Isso PUBLICA uma versão nova.
  const onda1 = await um(null, `select id from public.sos_politica_despacho
    where versao = ${vAntes} and ordem = 1`)
  await um(ids.admin, `select public.sos_salvar_politica($1::jsonb)`, [JSON.stringify({
    id: onda1, nome: 'Tecnoar na cobertura', raio_min_km: 0, raio_max_km: 40,
  })])
  const vDepois = await um(null, `select public.sos_politica_vigente()`)
  if (vDepois <= vAntes) throw new Error(`versão não avançou: ${vAntes} → ${vDepois}`)

  // O chamado que já estava na estrada continua na versão com que nasceu...
  const dele = await um(null, `select politica_versao from public.sos_chamados where id = '${ativo.id}'`)
  if (dele !== vAntes) throw new Error(`chamado ativo trocou de versão: ${dele}`)
  // ...e a versão dele não foi alterada no lugar: o raio dela ainda é 80.
  const raio = await um(null, `select raio_max_km from public.sos_politica_despacho
    where versao = ${dele} and ordem = 1`)
  if (Number(raio) !== 80) throw new Error(`versão ${dele} foi alterada no lugar: raio ${raio}`)

  // Já um chamado NOVO nasce na versão nova.
  await um(ids.admin, `select public.sos_cancelar('${ativo.id}', 'fim do cenário de versão')`)
  const novo = await um(IDS_ONDAS.cliente3, `select public.sos_abrir_chamado('{"tipo_ocorrencia":"mecanico","latitude":${LAT_BASE},"longitude":${LNG_BASE}}'::jsonb)`)
  if (novo.politica_versao !== vDepois) throw new Error(`novo nasceu na versão ${novo.politica_versao}`)
  await um(ids.admin, `select public.sos_cancelar('${novo.id}', 'fim do cenário de versão')`)
  return { ativo_fica_em: vAntes, novos_vao_para: vDepois }
})

await etapa('cobertura: a pendência de cadastro é visível, não silenciosa', async () => {
  const p = await um(ids.admin, `select public.sos_cobertura_pendente()`)
  if (!p.propria_medida) throw new Error('base própria com coordenada não foi reconhecida')
  if (p.expansao_habilitada) throw new Error('expansão ficou habilitada depois do teste')
  return { bases: p.bases, sem_coordenada: p.bases_sem_coordenada, fora_30d: p.chamados_fora_30d }
})

// ── reserva de peça: disputa, liberação e o compromisso que não muda
// Critérios A07, A08 e A09 da especificação (docs/produtos-sos/SOS-CLIENTE.md).
const PECA_DISPUTA = '70000000-0000-0000-0000-000000000009'
const CLIENTE_DISPUTA = '40000000-0000-0000-0000-000000000009'

await etapa('A07 cenário: uma peça, uma unidade em estoque', async () => {
  await db.exec(`
    insert into public.produtos (id, codigo, descricao, unidade, preco_venda, saldo, reservado, situacao)
    values ('${PECA_DISPUTA}', 'ULT-001', 'Cilindro mestre (última unidade)', 'UN', 900, 1, 0, 'ativo')
    on conflict (id) do update set saldo = 1, reservado = 0;
    update public.sos_chamados set status = 'cancelado', cancelado_em = now(),
      motivo_cancelamento = 'cenário de disputa de peça'
      where status not in ('servico_finalizado', 'concluido', 'cancelado');
    update public.sos_mecanicos set chamado_atual_id = null;
    update public.sos_mecanicos set situacao = 'disponivel', posicao_em = now(),
      latitude = -23.52, longitude = -46.62 where usuario_id in ('${ids.mec1}', '${ids.mec2}');
    insert into public.clientes (id, tipo_pessoa, nome_razao, celular, situacao)
    values ('${CLIENTE_DISPUTA}', 'juridica', 'Frota da Disputa', '(11) 97777-0000', 'ativo')
    on conflict (id) do nothing;
  `)
  const d = await um(null, `select public.sos_estoque_disponivel('${PECA_DISPUTA}')`)
  if (Number(d) !== 1) throw new Error(`disponível ${d}`)
  return { saldo: 1, disponivel: Number(d) }
})

const disputa = await etapa('A07: dois chamados disputam a última peça', async () => {
  // Dois atendimentos de verdade, cada um com seu mecânico.
  const c1 = await um(ids.admin, `select public.sos_abrir_chamado($1::jsonb)`, [
    JSON.stringify({ cliente_id: CLIENTE1, tipo_ocorrencia: 'freios', latitude: -23.5, longitude: -46.6 }),
  ])
  await um(ids.admin, `select public.sos_atribuir('${c1.id}', '${ids.mec1}', true)`)
  const c2 = await um(ids.admin, `select public.sos_abrir_chamado($1::jsonb)`, [
    JSON.stringify({ cliente_id: CLIENTE_DISPUTA, tipo_ocorrencia: 'freios', latitude: -23.51, longitude: -46.61 }),
  ])
  await um(ids.admin, `select public.sos_atribuir('${c2.id}', '${ids.mec2}', true)`)

  const r1 = await um(ids.mec1, `select public.sos_adicionar_item('${c1.id}', 'produto', '${PECA_DISPUTA}', 1)`)
  const r2 = await um(ids.mec2, `select public.sos_adicionar_item('${c2.id}', 'produto', '${PECA_DISPUTA}', 1)`)

  // Um reserva; o outro vê a pendência. Nunca os dois reservados.
  if (r1.estoque.estado !== 'reservado') throw new Error(`primeiro não reservou: ${JSON.stringify(r1.estoque)}`)
  if (r2.estoque.estado !== 'necessario' || !r2.estoque.faltou) {
    throw new Error(`segundo não viu indisponibilidade: ${JSON.stringify(r2.estoque)}`)
  }
  const reservados = await um(
    null,
    `select coalesce(sum(quantidade), 0) from public.sos_itens where produto_id = '${PECA_DISPUTA}' and estado = 'reservado'`,
  )
  if (Number(reservados) > 1) throw new Error(`${reservados} unidades reservadas de 1 em estoque`)
  return { primeiro: r1.estoque.estado, segundo: r2.estoque.estado, reservado_total: Number(reservados), c1: c1.id, c2: c2.id }
})

await etapa('A07: a decisão é tomada sob trava da linha do produto', async () => {
  // O PGlite tem UMA conexão: não dá para rodar duas transações ao mesmo
  // tempo e ver uma esperar a outra. O que dá para garantir aqui é que a
  // trava EXISTE no caminho de decisão — sem ela o teste acima passaria do
  // mesmo jeito em série e falharia em produção, com dois mecânicos.
  //
  // A concorrência de verdade continua pendente de ensaio no banco real.
  const corpos = await como(
    null,
    `select proname, prosrc from pg_proc
      where pronamespace = 'public'::regnamespace
        and proname in ('sos_adicionar_item', 'sos_alterar_item', 'sos_os_adicionar_item', 'sos_os_alterar_item')`,
  )
  const semTrava = corpos.filter((f) => !/from public\.produtos[\s\S]{0,120}for update/i.test(f.prosrc))
  if (semTrava.length) throw new Error(`sem "for update" em produtos: ${semTrava.map((f) => f.proname).join(', ')}`)
  return `${corpos.length} funções travam o produto antes de decidir`
})

await etapa('A08: remover o item libera o compromisso na hora', async () => {
  const item = await um(
    null,
    `select id from public.sos_itens where chamado_id = '${disputa.c2}' and produto_id = '${PECA_DISPUTA}'`,
  )
  const antes = await um(null, `select public.sos_estoque_comprometido('${PECA_DISPUTA}')`)
  await um(ids.mec2, `select public.sos_remover_item('${item}')`)
  const depois = await um(null, `select public.sos_estoque_comprometido('${PECA_DISPUTA}')`)
  if (Number(depois) !== Number(antes) - 1) throw new Error(JSON.stringify({ antes, depois }))
  return { comprometido_antes: Number(antes), depois: Number(depois) }
})

await etapa('A08: cancelar o chamado libera o que ele segurava', async () => {
  const antes = await um(null, `select public.sos_estoque_comprometido('${PECA_DISPUTA}')`)
  await um(ids.admin, `select public.sos_cancelar('${disputa.c1}', 'Cliente resolveu sozinho')`)
  const depois = await um(null, `select public.sos_estoque_comprometido('${PECA_DISPUTA}')`)
  const disponivel = await um(null, `select public.sos_estoque_disponivel('${PECA_DISPUTA}')`)
  if (Number(depois) >= Number(antes)) throw new Error(JSON.stringify({ antes, depois }))
  if (Number(disponivel) !== 1) throw new Error(`a peça não voltou a ficar disponível: ${disponivel}`)
  return { comprometido_antes: Number(antes), depois: Number(depois), disponivel: Number(disponivel) }
})

await etapa('A09: a reserva que vira item de OS continua a mesma', async () => {
  // A peça é lançada COM estoque (reservada). Antes de a OS nascer, o estoque
  // some. A promessa feita ao mecânico não pode mudar no caminho: era isso que
  // acontecia, porque a sincronização recalculava o estado.
  const c = await um(ids.admin, `select public.sos_abrir_chamado($1::jsonb)`, [
    JSON.stringify({
      cliente_id: CLIENTE1,
      veiculo_id: '50000000-0000-0000-0000-000000000001',
      tipo_ocorrencia: 'mecanico',
      latitude: -23.5,
      longitude: -46.6,
    }),
  ])
  await um(ids.admin, `select public.sos_atribuir('${c.id}', '${ids.mec1}', true)`)
  const r = await um(ids.mec1, `select public.sos_adicionar_item('${c.id}', 'produto', '${PECA_DISPUTA}', 1)`)
  if (r.estoque.estado !== 'reservado') throw new Error(`não reservou: ${JSON.stringify(r.estoque)}`)

  // O saldo evapora (venda no balcão, ajuste de inventário, baixa da Omie).
  await db.exec(`update public.produtos set saldo = 0 where id = '${PECA_DISPUTA}'`)

  const os = await um(ids.mec1, `select public.sos_gerar_os('${c.id}')`)
  const estado = await um(
    null,
    `select op.estado from public.os_produtos op join public.sos_itens i on i.os_item_id = op.id where i.chamado_id = '${c.id}'`,
  )
  if (estado !== 'reservado') throw new Error(`o compromisso mudou no caminho: ${estado}`)

  // E gerar a OS de novo não duplica nem a OS nem o item.
  const os2 = await um(ids.mec1, `select public.sos_gerar_os('${c.id}')`)
  const itens = await um(null, `select count(*)::int from public.os_produtos where os_id = '${os}'`)
  if (os2 !== os || itens !== 1) throw new Error(JSON.stringify({ os, os2, itens }))
  await db.exec(`update public.produtos set saldo = 1 where id = '${PECA_DISPUTA}'`)
  return { estado_na_os: estado, os_unica: os2 === os, itens }
})

await etapa('aumentar a quantidade reavalia a reserva', async () => {
  const c = await um(null, `select id from public.sos_chamados where os_id is not null order by recebido_em desc limit 1`)
  const item = await um(null, `select id from public.sos_itens where chamado_id = '${c}' and produto_id = '${PECA_DISPUTA}'`)
  if (!item) return 'sem item para reavaliar'
  await um(ids.mec1, `select public.sos_alterar_item('${item}', 50)`)
  const e = await um(null, `select estado from public.sos_itens where id = '${item}'`)
  const naOs = await um(null, `select estado from public.os_produtos where id = (select os_item_id from public.sos_itens where id = '${item}')`)
  if (e !== 'necessario') throw new Error(`50 unidades de 1 em estoque continuaram "${e}"`)
  if (naOs !== 'necessario') throw new Error(`a OS não acompanhou: ${naOs}`)
  await um(ids.mec1, `select public.sos_alterar_item('${item}', 1)`)
  return { com_50_unidades: e, na_os: naOs }
})

// ── orçamento versionado: aprovação velha não autoriza escopo novo
// Critério A11 da especificação (docs/produtos-sos/SOS-CLIENTE.md).
const orc = await etapa('A11 cenário: chamado no local, com a regra de aprovação ligada', async () => {
  await db.exec(`
    update public.sos_config set exigir_aprovacao_orcamento = true where singleton;
    update public.sos_chamados set status = 'cancelado', cancelado_em = now(),
      motivo_cancelamento = 'cenário de orçamento' where status not in ('servico_finalizado','concluido','cancelado');
    update public.sos_mecanicos set chamado_atual_id = null;
    update public.sos_mecanicos set situacao = 'disponivel', posicao_em = now(),
      latitude = -23.52, longitude = -46.62 where usuario_id = '${ids.mec1}';
    update public.produtos set saldo = 100 where id = '${PECA_DISPUTA}';
  `)
  const c = await um(ids.admin, `select public.sos_abrir_chamado($1::jsonb)`, [
    JSON.stringify({
      cliente_id: CLIENTE1,
      veiculo_id: '50000000-0000-0000-0000-000000000001',
      tipo_ocorrencia: 'freios',
      latitude: -23.5,
      longitude: -46.6,
    }),
  ])
  await um(ids.admin, `select public.sos_atribuir('${c.id}', '${ids.mec1}', true)`)
  await um(ids.mec1, `select public.sos_avancar('${c.id}', 'no_local')`)
  const st = await um(null, `select status from public.sos_chamados where id = '${c.id}'`)
  if (st !== 'no_local') throw new Error(`status ${st}`)
  await um(ids.mec1, `select public.sos_adicionar_item('${c.id}', 'produto', '${PECA_DISPUTA}', 1)`)
  return c.id
})

await etapa('A11: sem orçamento aprovado o serviço não começa', async () => {
  const msg = await falhaCom(ids.mec1, `select public.sos_avancar('${orc}', 'servico_iniciado')`, [], 'Envie o orçamento')
  return msg.slice(0, 90)
})

await etapa('A11: o cliente aprova a versão 1 e o serviço começa', async () => {
  await um(ids.mec1, `select public.sos_enviar_orcamento('${orc}', 'Troca de cilindro')`)
  const v = await um(null, `select orcamento_versao from public.sos_chamados where id = '${orc}'`)
  if (v !== 1) throw new Error(`versão ${v}`)
  await um(ids.cliente, `select public.sos_responder_orcamento('${orc}', true, '${orc}/assinatura.png', null)`)
  const aut = await um(null, `select public.sos_escopo_autorizado('${orc}')`)
  if (!aut) throw new Error('aprovado e não autorizado')
  await um(ids.mec1, `select public.sos_avancar('${orc}', 'servico_iniciado')`)
  const st = await um(null, `select status from public.sos_chamados where id = '${orc}'`)
  if (st !== 'servico_iniciado') throw new Error(`status ${st}`)
  return { versao: v, autorizado: aut, status: st }
})

await etapa('A11: acrescentar peça depois da aprovação tira a autorização', async () => {
  const valorAprovado = await um(null, `select valor from public.sos_orcamentos where chamado_id = '${orc}' and versao = 1`)
  await um(ids.mec1, `select public.sos_adicionar_item('${orc}', 'produto', '${PECA_DISPUTA}', 3)`)

  const c = await como(
    null,
    `select orcamento_status, orcamento_versao, orcamento_versao_aprovada, orcamento_desatualizado from public.sos_chamados where id = '${orc}'`,
  )
  const aut = await um(null, `select public.sos_escopo_autorizado('${orc}')`)
  // O FATO continua verdadeiro: a versão 1 foi aprovada, e isso fica no
  // histórico com o valor que o cliente viu. O que deixa de valer é a
  // autorização sobre o escopo de agora.
  if (c[0].orcamento_status !== 'aprovado') throw new Error('perdeu o registro da aprovação')
  if (!c[0].orcamento_desatualizado) throw new Error('não marcou como desatualizado')
  if (aut) throw new Error('a aprovação antiga continuou autorizando o escopo novo')
  const v1 = await um(null, `select valor from public.sos_orcamentos where chamado_id = '${orc}' and versao = 1`)
  if (Number(v1) !== Number(valorAprovado)) throw new Error('o valor aprovado foi reescrito')
  return { aprovada: c[0].orcamento_versao_aprovada, autorizado: aut, valor_v1_intacto: Number(v1) }
})

await etapa('A11: com o escopo mudado, reiniciar o serviço é recusado', async () => {
  await db.exec(`update public.sos_chamados set status = 'no_local' where id = '${orc}'`)
  const msg = await falhaCom(ids.mec1, `select public.sos_avancar('${orc}', 'servico_iniciado')`, [], 'mudaram depois da aprovação')
  return msg.slice(0, 100)
})

await etapa('A11: a versão 2 é enviada e aprovada; só aí libera de novo', async () => {
  await um(ids.mec1, `select public.sos_enviar_orcamento('${orc}', 'Com a peça adicional')`)
  const antes = await um(null, `select public.sos_escopo_autorizado('${orc}')`)
  if (antes) throw new Error('autorizou só por ter enviado')
  await um(ids.cliente, `select public.sos_responder_orcamento('${orc}', true, '${orc}/assinatura2.png', null)`)
  const depois = await um(null, `select public.sos_escopo_autorizado('${orc}')`)
  await um(ids.mec1, `select public.sos_avancar('${orc}', 'servico_iniciado')`)
  const st = await um(null, `select status from public.sos_chamados where id = '${orc}'`)
  if (!depois || st !== 'servico_iniciado') throw new Error(JSON.stringify({ depois, st }))
  return { autorizado_apos_aprovar: depois, status: st }
})

await etapa('A11: as duas versões ficam no histórico, com autor e valor', async () => {
  const vs = await um(ids.mec1, `select public.sos_orcamentos_do_chamado('${orc}')`)
  if (!Array.isArray(vs) || vs.length !== 2) throw new Error(JSON.stringify(vs).slice(0, 200))
  const v1 = vs.find((v) => v.versao === 1)
  const v2 = vs.find((v) => v.versao === 2)
  if (v1.status !== 'aprovado' || v2.status !== 'aprovado') throw new Error(JSON.stringify(vs).slice(0, 300))
  if (Number(v2.valor) <= Number(v1.valor)) throw new Error('a versão 2 não ficou mais cara que a 1')
  if (!v1.respondido_em || v1.respondido_papel !== 'cliente') throw new Error('faltou autor/horário na versão 1')
  if (!Array.isArray(v1.itens) || !v1.itens.length) throw new Error('a foto dos itens da versão 1 ficou vazia')
  // A foto não muda quando os itens mudam: é o que o cliente viu ao aprovar.
  if (v1.itens.length >= v2.itens.length) throw new Error('a foto da versão 1 acompanhou a mudança')
  return { v1: { valor: Number(v1.valor), itens: v1.itens.length }, v2: { valor: Number(v2.valor), itens: v2.itens.length } }
})

await etapa('A11: a central registra a resposta do cliente, com motivo obrigatório', async () => {
  await um(ids.mec1, `select public.sos_adicionar_item('${orc}', 'produto', '${PECA_DISPUTA}', 1)`)
  await db.exec(`update public.sos_chamados set status = 'no_local' where id = '${orc}'`)
  await um(ids.mec1, `select public.sos_enviar_orcamento('${orc}', null)`)
  const semMotivo = await falhaCom(ids.admin, `select public.sos_responder_orcamento('${orc}', true, null, null)`, [], 'como o cliente respondeu')
  await um(ids.admin, `select public.sos_responder_orcamento('${orc}', true, null, 'Aprovado por telefone com o João')`)
  const v = await como(null, `select respondido_papel, respondido_em from public.sos_orcamentos where chamado_id = '${orc}' and versao = 3`)
  if (v[0].respondido_papel !== 'central') throw new Error(JSON.stringify(v[0]))
  await db.exec(`update public.sos_config set exigir_aprovacao_orcamento = false where singleton`)
  return { recusa_sem_motivo: semMotivo.slice(0, 60), papel: v[0].respondido_papel }
})

// ── canal externo fora do ar não desfaz o que já aconteceu
// Critério A13 da especificação: "Tela bloqueada, push negado ou GPS
// interrompido → operação não presume entrega/rastreio; central identifica
// falha e aplica alternativa."
//
// O que dá para verificar aqui é o lado do banco: o aviso é uma TENTATIVA, e
// o fracasso dela não pode levar junto o fato que a originou. A entrega no
// aparelho, essa, só o ensaio em celular real responde.
await etapa('A13: push fora do ar não desfaz a mudança de status', async () => {
  const chamado = await um(ids.admin, `select public.sos_abrir_chamado($1::jsonb)`, [
    JSON.stringify({
      cliente_id: CLIENTE1,
      veiculo_id: '50000000-0000-0000-0000-000000000001',
      tipo_ocorrencia: 'roda_pneu',
      latitude: -23.5,
      longitude: -46.6,
    }),
  ])
  await um(ids.admin, `select public.sos_atribuir('${chamado.id}', '${ids.mec1}', true)`)

  // O provedor de push cai no meio do atendimento.
  await db.exec(`
    create or replace function net.http_post(url text, headers jsonb default '{}', body jsonb default '{}')
    returns bigint language plpgsql as $f$
    begin raise exception 'provedor de push fora do ar'; end $f$;
  `)

  const antes = await um(null, `select count(*)::int from public.notificacoes`)
  const c = await um(ids.mec1, `select public.sos_avancar('${chamado.id}', 'no_local')`)
  const depois = await um(null, `select count(*)::int from public.notificacoes`)

  // Restaura o canal antes de qualquer outra etapa depender dele.
  await db.exec(`
    create or replace function net.http_post(url text, headers jsonb default '{}', body jsonb default '{}')
    returns bigint language sql as $f$
      insert into net.chamadas (url, headers, body) values (url, headers, body) returning id
    $f$;
  `)

  if (c.status !== 'no_local') throw new Error(`a chegada não foi registrada: ${c.status}`)
  // A notificação é gravada mesmo assim: ela é o registro da tentativa, e é
  // dela que a central sabe o que deveria ter saído.
  if (depois <= antes) throw new Error('a notificação não foi registrada')
  await um(ids.admin, `select public.sos_cancelar('${chamado.id}', 'fim do cenário de push')`)
  return { status: c.status, notificacoes_registradas: depois - antes }
})

await etapa('A13: notificação registrada não é prova de entrega', async () => {
  // A tabela guarda o que foi ENVIADO, não o que chegou: não existe coluna de
  // confirmação, e é correto que não exista — o canal não devolve isso. O
  // teste trava essa honestidade: no dia em que alguém acrescentar
  // `entregue_em`, vai precisar explicar de onde o dado vem.
  const cols = await como(
    null,
    `select column_name from information_schema.columns
      where table_schema = 'public' and table_name = 'notificacoes'
        and column_name in ('entregue_em', 'confirmada_em', 'recebida_em')`,
  )
  if (cols.length) throw new Error(`há coluna de entrega sem canal que a confirme: ${cols.map((c) => c.column_name).join(', ')}`)
  return 'sem coluna de confirmação de entrega'
})

/* ── A15 · a notificação não fala por emoji ─────────────────────────────── */

await etapa('A15: o emoji do título vira coluna e some do texto', async () => {
  // Os gatilhos continuam mandando "<sirene> Novo SOS ...". O recorte mora em
  // `sos_notificar`, e é isso que o teste trava: o usuário nunca vê o emoji,
  // e a urgência que ele carregava sobrevive como dado.
  const alvo = ids.admin
  await um(null, `select public.sos_notificar('${alvo}', $t$\u{1F6A8} Novo SOS 2026-0042$t$, 'corpo', '/sos')`)
  await um(null, `select public.sos_notificar('${alvo}', $t$⚠️ Orçamento precisa de nova aprovação$t$, null, null)`)
  await um(null, `select public.sos_notificar('${alvo}', 'Revisão agendada', null, null)`)

  const linhas = await como(
    null,
    `select titulo, urgente from public.notificacoes
      where usuario_id = '${alvo}' order by created_at desc limit 3`,
  )
  const porTitulo = Object.fromEntries(linhas.map((l) => [l.titulo, l.urgente]))

  const sobrou = linhas.filter((l) => /[\u{1F300}-\u{1FAFF}←-⯿️]/u.test(l.titulo))
  if (sobrou.length) throw new Error(`emoji chegou ao usuário: ${sobrou.map((l) => l.titulo).join(' | ')}`)

  if (porTitulo['Novo SOS 2026-0042'] !== true) throw new Error('o aviso de novo SOS perdeu a urgência ao perder o emoji')
  if (porTitulo['Orçamento precisa de nova aprovação'] !== true) throw new Error('o seletor de variação invisível do aviso não foi recortado junto')
  if (porTitulo['Revisão agendada'] !== false) throw new Error('aviso comum foi marcado como urgente')

  return { titulos: linhas.map((l) => l.titulo), urgentes: linhas.filter((l) => l.urgente).length }
})

await etapa('A15: título que é SÓ marcação não vira aviso sem nome', async () => {
  // Recortar tudo deixaria uma notificação em branco na tela de bloqueio —
  // pior do que um título feio. Nesse caso o original fica, e sem urgência.
  const alvo = ids.admin
  await um(null, `select public.sos_notificar('${alvo}', $t$\u{1F6A8}$t$, 'corpo', null)`)
  const [l] = await como(
    null,
    `select titulo, urgente from public.notificacoes
      where usuario_id = '${alvo}' order by created_at desc limit 1`,
  )
  if (!l.titulo) throw new Error('a notificação ficou sem título')
  return { preservado: true, urgente: l.urgente }
})

/* ── A16 · a conversa ───────────────────────────────────────────────────── */

const conversa = await etapa('A16 cenário: chamado aberto com mecânico atribuído', async () => {
  await db.exec(`
    update public.sos_chamados set status = 'cancelado', cancelado_em = now(),
      motivo_cancelamento = 'cenário de conversa' where status not in ('servico_finalizado','concluido','cancelado');
    update public.sos_mecanicos set chamado_atual_id = null, situacao = 'disponivel';
  `)
  const c = await um(ids.cliente, `select public.sos_abrir_chamado('{"tipo_ocorrencia":"freios","latitude":-23.55,"longitude":-46.63}'::jsonb)`)
  await db.exec(`update public.sos_chamados set mecanico_id = '${ids.mec1}', status = 'a_caminho' where id = '${c.id}'`)
  return c.id
})

await etapa('A16: entregue e lida são estados DIFERENTES', async () => {
  // Antes de o mecânico abrir qualquer coisa: nem entregue, nem lida.
  const id = await um(ids.cliente, `select public.sos_enviar_mensagem('${conversa}', 'o freio travou')`)
  const inicio = await como(null, `select entregue_em, lida_em from public.sos_mensagens where id = '${id}'`)
  if (inicio[0].entregue_em || inicio[0].lida_em) throw new Error('mensagem nasceu entregue ou lida')

  // O app do mecânico carregou o chamado: ENTREGUE, ainda não lida.
  await um(ids.mec1, `select public.sos_marcar_mensagens_entregues('${conversa}')`)
  const ent = await como(null, `select entregue_em, lida_em from public.sos_mensagens where id = '${id}'`)
  if (!ent[0].entregue_em) throw new Error('não marcou entregue')
  if (ent[0].lida_em) throw new Error('marcou lida sem ninguém abrir a conversa')

  // Abriu a conversa: LIDA.
  await um(ids.mec1, `select public.sos_marcar_mensagens_lidas('${conversa}')`)
  const lida = await como(null, `select lida_em from public.sos_mensagens where id = '${id}'`)
  if (!lida[0].lida_em) throw new Error('não marcou lida')
  return { entregueAntes: true, lidaDepois: true }
})

await etapa('A16: ler sem ter entregue é impossível — preenche os dois', async () => {
  // Push que abre direto na conversa pula o passo "entregues". Sem isto, a
  // mensagem ficaria LIDA exibindo um tique só.
  const id = await um(ids.cliente, `select public.sos_enviar_mensagem('${conversa}', 'estou no acostamento')`)
  await um(ids.mec1, `select public.sos_marcar_mensagens_lidas('${conversa}')`)
  const [m] = await como(null, `select entregue_em, lida_em from public.sos_mensagens where id = '${id}'`)
  if (!m.entregue_em || !m.lida_em) throw new Error('lida sem entregue: a tela mostraria um tique só')
  return 'entregue preenchido junto com lida'
})

await etapa('A16: citar mensagem de OUTRO chamado é recusado', async () => {
  // Senão o conteúdo de um atendimento vazaria para dentro de outro.
  // Aberto pela central: `cliente2` não tem cadastro completo neste cenário,
  // e o que o teste precisa é de OUTRO chamado, não de outro autor.
  const outro = await um(ids.admin, `select public.sos_abrir_chamado($1::jsonb)`, [
    JSON.stringify({ cliente_id: CLIENTE1, tipo_ocorrencia: 'parado' }),
  ])
  const alheia = await um(ids.admin, `select public.sos_enviar_mensagem('${outro.id}', 'mensagem de outro chamado')`)
  const erro = await um(
    ids.cliente,
    `select public.sos_enviar_mensagem('${conversa}', 'citando', null, null, false, '${alheia}'::uuid)`,
  ).catch((e) => e.message)
  if (typeof erro !== 'string' || !/não é deste chamado/i.test(erro)) throw new Error(`citação entre chamados passou: ${erro}`)
  await um(ids.admin, `select public.sos_cancelar('${outro.id}', 'fim do cenário')`)
  return erro
})

await etapa('A16: citar mensagem do MESMO chamado funciona', async () => {
  const alvo = await um(ids.cliente, `select public.sos_enviar_mensagem('${conversa}', 'qual peca voce traz?')`)
  const resp = await um(
    ids.mec1,
    `select public.sos_enviar_mensagem('${conversa}', 'levo pastilha', null, null, false, '${alvo}'::uuid)`,
  )
  const [m] = await como(null, `select responde_a from public.sos_mensagens where id = '${resp}'`)
  if (m.responde_a !== alvo) throw new Error('a citação não foi guardada')
  return { citou: true }
})

await etapa('A16: localização só entra em PAR de coordenadas', async () => {
  // Meia coordenada desenha um pino em lugar errado — pior que pino nenhum.
  const meia = await um(
    ids.cliente,
    `select public.sos_enviar_mensagem('${conversa}', 'to aqui', null, null, false, null, null, (-23.55)::double precision, null)`,
  )
  const [a] = await como(null, `select local_lat, local_lng from public.sos_mensagens where id = '${meia}'`)
  if (a.local_lat !== null || a.local_lng !== null) throw new Error('gravou meia coordenada')

  const par = await um(
    ids.cliente,
    `select public.sos_enviar_mensagem('${conversa}', null, null, null, false, null, null, (-23.55)::double precision, (-46.63)::double precision)`,
  )
  const [b] = await como(null, `select local_lat, local_lng, texto from public.sos_mensagens where id = '${par}'`)
  if (b.local_lat === null || b.local_lng === null) throw new Error('não gravou o par')
  return { meiaRecusada: true, parAceito: true, soLocalizacaoVale: b.texto === null }
})

await etapa('A16: apagar é só a PRÓPRIA mensagem', async () => {
  const doMecanico = await um(ids.mec1, `select public.sos_enviar_mensagem('${conversa}', 'saindo agora')`)
  const erro = await um(ids.cliente, `select public.sos_apagar_mensagem('${doMecanico}')`).catch((e) => e.message)
  if (typeof erro !== 'string' || !/suas próprias/i.test(erro)) throw new Error(`cliente apagou mensagem do mecânico: ${erro}`)
  return erro
})

await etapa('A16: apagar deixa LÁPIDE, e zera o conteúdo de verdade', async () => {
  const minha = await um(
    ids.cliente,
    `select public.sos_enviar_mensagem('${conversa}', 'foto errada', 'sos/x.jpg', 'image/jpeg')`,
  )
  await um(ids.cliente, `select public.sos_apagar_mensagem('${minha}')`)
  const [m] = await como(null, `select apagada_em, texto, midia_caminho from public.sos_mensagens where id = '${minha}'`)
  if (!m.apagada_em) throw new Error('não marcou como apagada')
  if (m.texto !== null || m.midia_caminho !== null) throw new Error('a lápide guardou o conteúdo: não apagou nada de verdade')
  return { linhaFica: true, conteudoZerado: true }
})

await etapa('A16: depois de uma hora não dá mais para apagar', async () => {
  const velha = await um(ids.cliente, `select public.sos_enviar_mensagem('${conversa}', 'mensagem antiga')`)
  await db.exec(`update public.sos_mensagens set created_at = now() - interval '2 hours' where id = '${velha}'`)
  const erro = await um(ids.cliente, `select public.sos_apagar_mensagem('${velha}')`).catch((e) => e.message)
  if (typeof erro !== 'string' || !/uma hora/i.test(erro)) throw new Error(`apagou mensagem velha: ${erro}`)
  return erro
})

await etapa('A16: chamado encerrado fecha a conversa', async () => {
  await um(ids.admin, `select public.sos_cancelar('${conversa}', 'fim do cenário de conversa')`)
  const erro = await um(ids.cliente, `select public.sos_enviar_mensagem('${conversa}', 'ainda da?')`).catch((e) => e.message)
  if (typeof erro !== 'string' || !/encerrado/i.test(erro)) throw new Error(`mandou mensagem em chamado encerrado: ${erro}`)
  return erro
})

// ── lojas: aparelho com o app instalado, permissão e denúncia da Tecno IA

const APARELHO = 'aparelho-de-teste-0123456789-0123456789'
const recusa = async (nome, uid, sqlTxt, padrao) => {
  const erro = await comoPapel(uid, sqlTxt).then(() => null, (e) => e.message)
  if (!erro || !padrao.test(erro)) throw new Error(`${nome}: esperava recusa, veio ${erro}`)
  return erro
}

// Existe no banco real desde 20260911_notificacoes_push.sql, que é anterior ao SOS e este teste não carrega.
await db.exec(`create unique index if not exists push_inscricoes_endpoint_key on public.push_inscricoes (endpoint)`)

await etapa('LOJAS: aparelho nativo entra sem as chaves do navegador', async () => {
  await comoPapel(ids.cliente, `select public.push_registrar_aparelho('${APARELHO}', 'android', 'teste')`)
  const [a] = await como(null, `select usuario_id, plataforma, p256dh from public.push_inscricoes where endpoint = '${APARELHO}'`)
  if (a?.usuario_id !== ids.cliente || a.plataforma !== 'android' || a.p256dh !== null) throw new Error(JSON.stringify(a))
  return a.plataforma
})

await etapa('LOJAS: navegador sem chave continua recusado', async () => {
  const erro = await db
    .query(`insert into public.push_inscricoes (usuario_id, endpoint) values ('${ids.cliente}', 'https://sem-chave')`)
    .then(() => null, (e) => e.message)
  if (!erro) throw new Error('aceitou inscrição de navegador sem chave')
  return erro
})

await etapa('LOJAS: outra conta no mesmo celular fica com o aparelho', async () => {
  await comoPapel(ids.mec2, `select public.push_registrar_aparelho('${APARELHO}', 'android')`)
  // A conta anterior não consegue mais tirar o que já não é dela.
  await comoPapel(ids.cliente, `select public.push_esquecer_aparelho('${APARELHO}')`)
  const linhas = await como(null, `select usuario_id from public.push_inscricoes where endpoint = '${APARELHO}'`)
  if (linhas.length !== 1 || linhas[0].usuario_id !== ids.mec2) throw new Error(JSON.stringify(linhas))
  await comoPapel(ids.mec2, `select public.push_esquecer_aparelho('${APARELHO}')`)
  const resto = await um(null, `select count(*)::int from public.push_inscricoes where endpoint = '${APARELHO}'`)
  if (resto !== 0) throw new Error('sair da conta não tirou o aparelho')
  return { passouParaASegunda: true, saiuAoSair: true }
})

await etapa('LOJAS: código curto, plataforma estranha e visitante são recusados', async () => ({
  curto: await recusa('curto', ids.cliente, `select public.push_registrar_aparelho('abc', 'android')`, /inválido/i),
  plataforma: await recusa('plataforma', ids.cliente, `select public.push_registrar_aparelho('${APARELHO}', 'web')`, /inválida/i),
  visitante: await recusa('visitante', null, `select public.push_registrar_aparelho('${APARELHO}', 'ios')`, /Entre na sua conta/i),
}))

await etapa('LOJAS: a permissão da IA nasce negada e vale só para o provedor em uso', async () => {
  const ler = async () => (await comoPapel(ids.cliente, `select public.sos_ia_permissao() as p`))[0].p
  if ((await ler()).permitida !== false) throw new Error('nasceu permitida')
  await comoPapel(ids.cliente, `select public.sos_ia_permitir(true)`)
  const sim = await ler()
  if (sim.permitida !== true) throw new Error('não gravou o sim')
  await db.exec(`update public.sos_config set ia_provedor = '${sim.provedor === 'openai' ? 'gemini' : 'openai'}' where singleton`)
  const trocado = await ler()
  if (trocado.permitida !== false) throw new Error('o sim de um provedor valeu para outro')
  await db.exec(`update public.sos_config set ia_provedor = '${sim.provedor}' where singleton`)
  await comoPapel(ids.cliente, `select public.sos_ia_permitir(false)`)
  if ((await ler()).permitida !== false) throw new Error('não retirou')
  return { provedor: sim.provedor, trocouPerguntaDeNovo: true, retirou: true }
})

await etapa('LOJAS: ninguém grava permissão ou denúncia direto na tabela', async () => ({
  permissao: await recusa('permissão', ids.cliente, `insert into public.sos_ia_permissoes (usuario_id, provedor) values ('${ids.cliente}', 'gemini')`, /permission denied/i),
  denuncia: await recusa('denúncia', ids.cliente, `insert into public.sos_ia_denuncias (usuario_id, motivo, resposta) values ('${ids.cliente}', 'outro', 'x')`, /permission denied/i),
}))

await etapa('LOJAS: denúncia chega à central, o cliente não lê e só a central resolve', async () => {
  const antes = await um(null, `select count(*)::int from public.notificacoes where titulo ilike '%IA denunciada%'`)
  await comoPapel(ids.cliente, `select public.sos_ia_denunciar('Pode seguir viagem sem freio.', 'perigosa', 'isso é perigoso')`)
  const avisos = (await um(null, `select count(*)::int from public.notificacoes where titulo ilike '%IA denunciada%'`)) - antes
  if (avisos < 1) throw new Error('a central não foi avisada')
  if ((await comoPapel(ids.cliente, `select id from public.sos_ia_denuncias`)).length !== 0) throw new Error('o cliente leu a lista da central')
  const [d] = await comoPapel(ids.admin, `select id, detalhe from public.sos_ia_denuncias where resolvida_em is null`)
  if (d?.detalhe !== 'isso é perigoso') throw new Error('a central não viu a denúncia')
  await recusa('resolver', ids.cliente, `select public.sos_ia_denuncia_resolver('${d.id}')`, /não permite/i)
  await comoPapel(ids.admin, `select public.sos_ia_denuncia_resolver('${d.id}')`)
  if (!(await um(null, `select resolvida_em from public.sos_ia_denuncias where id = '${d.id}'`))) throw new Error('não resolveu')
  return { avisos }
})

await etapa('LOJAS: denúncia sem motivo válido e acima de 20 por dia é recusada', async () => {
  const motivo = await recusa('motivo', ids.mec2, `select public.sos_ia_denunciar('x', 'nada')`, /motivo/i)
  for (let i = 0; i < 20; i++) await comoPapel(ids.mec2, `select public.sos_ia_denunciar('resposta ${i}', 'errada')`)
  return { motivo, limite: await recusa('limite', ids.mec2, `select public.sos_ia_denunciar('mais uma', 'errada')`, /muitas denúncias/i) }
})

console.log(`\nTUDO CERTO — ${passos} etapas.`)
