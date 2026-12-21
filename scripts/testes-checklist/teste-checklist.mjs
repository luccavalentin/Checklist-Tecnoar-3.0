// Backtest do Checklist Tecnoar.
//
// Reconstrói o banco aplicando o HISTÓRICO DE PRODUÇÃO inteiro (o mesmo SQL que
// rodou no banco do cliente) mais as migrações pendentes, e então exercita os
// fluxos de ponta a ponta: cadastro, permissões, recepção, OS, checklist,
// estoque, pátio, saída com faturamento e garantia, indicadores e exclusão.
//
// Falha = exceção com a etapa que quebrou. Rode sempre que mexer em migração,
// função do banco ou regra de permissão.
//
//   cd scripts/testes-checklist && npm install
//   node scripts/testes-checklist/teste-checklist.mjs
import { fazerComo, fazerComoPapel, fazerUm, montarBanco } from './_banco.mjs'
import { conferirPermissoes } from './_permissoes.mjs'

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

const { db, aplicados } = await montarBanco()
const como = fazerComo(db)
const um = fazerUm(como)
// A RLS só vale para quem NÃO é dono da tabela: a API do Supabase entra como
// `authenticated`, e é nesse papel que os testes de isolamento têm de rodar.
const comoPapel = fazerComoPapel(db, como)

await etapa('banco reconstruído do histórico de produção', () => ({
  historico: aplicados.historico.length,
  pendentes: aplicados.pendentes.length,
}))

/** Falha esperada: devolve a mensagem, ou estoura se a operação passou. */
async function falhaCom(uid, sql, params, trecho) {
  try {
    await um(uid, sql, params)
  } catch (e) {
    if (trecho && !e.message.includes(trecho)) throw new Error(`erro diferente do esperado: ${e.message}`)
    return e.message
  }
  throw new Error(`permitiu: esperava recusa com "${trecho}"`)
}

/* ══════════════════════════════════════════════════ 0. integridade do banco */

await etapa('toda tabela de `public` tem RLS ligada', async () => {
  const r = await db.query(`
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity order by 1`)
  // O Supabase expõe o schema `public` pela API: tabela sem RLS é tabela
  // aberta a qualquer conta logada, mesmo que nenhuma tela a use.
  if (r.rows.length) throw new Error(`sem RLS: ${r.rows.map((x) => x.relname).join(', ')}`)
  const total = await db.query(`select count(*)::int n from pg_class c join pg_namespace nn on nn.oid = c.relnamespace
                                where nn.nspname = 'public' and c.relkind = 'r'`)
  return `${total.rows[0].n} tabelas`
})

await etapa('toda função security definer tem search_path fixo', async () => {
  // Função definer sem `search_path` fixo pode ser desviada por um schema
  // plantado no caminho de busca de quem chama. O histórico tem migrações de
  // endurecimento justamente para isso; aqui a regra passa a ser verificada.
  const r = await db.query(`
    select p.proname, pg_get_function_identity_arguments(p.oid) as args
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.prosecdef
       and (p.proconfig is null or not exists (
             select 1 from unnest(p.proconfig) c where c like 'search\\_path=%'))
     order by 1`)
  if (r.rows.length) throw new Error(`${r.rows.length} sem search_path: ${r.rows.map((x) => x.proname).join(', ')}`)
  const total = await db.query(`select count(*)::int n from pg_proc
                                where pronamespace = 'public'::regnamespace and prosecdef`)
  return `${total.rows[0].n} funções definer`
})

await etapa('todo recurso e ação que o código exige existe no banco', async () => {
  // `perfil_permissoes.recurso` tem chave estrangeira para `recursos.chave`:
  // exigir um recurso que não está cadastrado torna a permissão IMPOSSÍVEL de
  // conceder, e a tela fica restrita a administradores sem dar erro nenhum.
  // Foi assim que o Financeiro ficou inacessível (corrigido em 20261003).
  const r = await conferirPermissoes(db)
  if (r.semRecurso.length) {
    throw new Error(
      `recurso inexistente: ${r.semRecurso.map((x) => `${x.recurso}/${x.acao} (${x.arquivos[0]})`).join(' · ')}`,
    )
  }
  if (r.semAcao.length) {
    throw new Error(`ação não declarada: ${r.semAcao.map((x) => `${x.recurso}/${x.acao}`).join(' · ')}`)
  }
  return { recursos: r.recursos, pares_no_codigo: r.pares, sem_tela: r.orfaos.length }
})

await etapa('as rotinas de servidor foram agendadas', async () => {
  const r = await db.query(`select jobname, schedule from cron.job order by jobname`)
  if (!r.rows.length) throw new Error('nenhuma rotina agendada')
  return r.rows.map((x) => `${x.jobname} (${x.schedule})`)
})

/* ═════════════════════════════════════════════ 1. cadastros e permissões */

const ids = {
  admin: '00000000-0000-0000-0000-0000000000a1',
  oficina: '00000000-0000-0000-0000-0000000000b1',
  recepcao: '00000000-0000-0000-0000-0000000000c1',
  mecanico: '00000000-0000-0000-0000-0000000000d1',
  curioso: '00000000-0000-0000-0000-0000000000e1',
}

const refs = await etapa('dados base: usuários, perfis e cadastros', async () => {
  await db.exec(`
    insert into auth.users (id, email) values
      ('${ids.admin}', 'admin@tecnoar.test'),
      ('${ids.oficina}', 'oficina@tecnoar.test'),
      ('${ids.recepcao}', 'recepcao@tecnoar.test'),
      ('${ids.mecanico}', 'mecanico@tecnoar.test'),
      ('${ids.curioso}', 'curioso@tecnoar.test');
  `)

  const perfilOficina = (await db.query(`select id from perfis_acesso where nome = 'Oficina' limit 1`)).rows[0]
  const perfilRecepcao = (await db.query(`select id from perfis_acesso where nome ilike '%recep%' limit 1`)).rows[0]
  const perfilVazio = (await db.query(
    `insert into perfis_acesso (nome, descricao) values ('Sem nada', 'Perfil de teste sem permissão') returning id`,
  )).rows[0]
  const funcaoMec = (await db.query(`select id from funcoes where atua_como_mecanico limit 1`)).rows[0]

  // `auth.users` tem gatilho que já cria a linha em `usuarios` (etapa 1 da
  // fundação): aqui só se completa o que o gatilho não sabe — perfil, função,
  // situação ativa e a flag de administrador.
  await db.query(
    `insert into usuarios (id, nome_completo, email, situacao, is_admin, perfil_id, funcao_id) values
       ($1, 'Administração', 'admin@tecnoar.test', 'ativo', true, null, null),
       ($2, 'Oficina Teste', 'oficina@tecnoar.test', 'ativo', false, $6, $7),
       ($3, 'Recepção Teste', 'recepcao@tecnoar.test', 'ativo', false, $8, null),
       ($4, 'Mecânico Teste', 'mecanico@tecnoar.test', 'ativo', false, $6, $7),
       ($5, 'Curioso', 'curioso@tecnoar.test', 'ativo', false, $9, null)
     on conflict (id) do update set
       nome_completo = excluded.nome_completo, situacao = excluded.situacao,
       is_admin = excluded.is_admin, perfil_id = excluded.perfil_id, funcao_id = excluded.funcao_id`,
    [
      ids.admin,
      ids.oficina,
      ids.recepcao,
      ids.mecanico,
      ids.curioso,
      perfilOficina?.id ?? null,
      funcaoMec?.id ?? null,
      perfilRecepcao?.id ?? perfilOficina?.id ?? null,
      perfilVazio.id,
    ],
  )

  const cliente = (await db.query(
    `insert into clientes (tipo_pessoa, nome_razao, documento, celular, municipio, uf)
     values ('juridica', 'Transportes Backtest Ltda', '11222333000181', '11988887777', 'São Paulo', 'SP')
     returning id, codigo`,
  )).rows[0]
  const veiculo = (await db.query(
    `insert into veiculos (placa, descricao, cliente_id, tipo, km_atual)
     values ('BTS1A23', 'Scania R450 2022', $1, 'cavalo', 100000) returning id`,
    [cliente.id],
  )).rows[0]
  const produto = (await db.query(
    `insert into produtos (codigo, descricao, unidade, preco_venda, preco_custo, saldo, estoque_minimo)
     values ('PST-001', 'Pastilha de freio dianteira', 'UN', 180, 90, 10, 4) returning id`,
  )).rows[0]
  const servico = (await db.query(
    `insert into servicos (codigo, descricao, valor_padrao) values ('SRV-001', 'Troca de pastilhas', 150) returning id`,
  )).rows[0]

  return {
    cliente: cliente.id,
    veiculo: veiculo.id,
    produto: produto.id,
    servico: servico.id,
    perfilVazio: perfilVazio.id,
    funcaoMec: funcaoMec?.id ?? null,
  }
})

await etapa('permissão: admin pode tudo; perfil vazio não pode nada', async () => {
  const adminOS = await um(ids.admin, `select tem_permissao('ordens_servico', 'editar')`)
  const curioso = await um(ids.curioso, `select tem_permissao('ordens_servico', 'editar')`)
  const minhas = await como(ids.curioso, `select count(*)::int n from minhas_permissoes()`)
  if (!adminOS || curioso) throw new Error(JSON.stringify({ adminOS, curioso }))
  if (minhas[0].n !== 0) throw new Error(`perfil vazio tem ${minhas[0].n} permissões`)
  return { admin: 'tudo', perfil_vazio: 0 }
})

await etapa('permissão: o recurso financeiro pode ser concedido a um perfil', async () => {
  // Era impossível antes de 20261003: `perfil_permissoes.recurso` tem chave
  // estrangeira para `recursos.chave`, e `financeiro` não estava cadastrado.
  const existe = await um(null, `select exists (select 1 from recursos where chave = 'financeiro')`)
  if (!existe) throw new Error('recurso financeiro não cadastrado')
  await db.query(`insert into perfil_permissoes (perfil_id, recurso, acao) values ($1, 'financeiro', 'visualizar')`, [
    refs.perfilVazio,
  ])
  const pode = await um(ids.curioso, `select tem_permissao('financeiro', 'visualizar')`)
  if (!pode) throw new Error('concedida, mas tem_permissao continua falso')
  await db.query(`delete from perfil_permissoes where perfil_id = $1 and recurso = 'financeiro'`, [refs.perfilVazio])
  return 'concedida e revogada'
})

/* ════════════════════════════════════════════════ 2. recepção e abertura da OS */

await etapa('cadastro na hora: cliente e veículo novos pela placa', async () => {
  const r = await como(
    ids.admin,
    `select * from garantir_cliente_e_veiculo(null, 'Frota Nova Teste', '12345678909', null, 'NVA2B34', 'Volvo FH', 'cavalo')`,
  )
  const x = r[0]
  if (!x.cliente_criado || !x.veiculo_criado) throw new Error(JSON.stringify(x))
  // Repetir não duplica: é o caminho do atendimento na portaria, tocado duas vezes.
  const r2 = await como(
    ids.admin,
    `select * from garantir_cliente_e_veiculo(null, 'Frota Nova Teste', '12345678909', null, 'NVA2B34', 'Volvo FH', 'cavalo')`,
  )
  if (r2[0].cliente_criado || r2[0].veiculo_criado) throw new Error('duplicou no segundo toque')
  if (r2[0].veiculo_id !== x.veiculo_id) throw new Error('mesma placa gerou veículo diferente')
  return { criou: true, repetiu_sem_duplicar: true }
})

const entrada = await etapa('recepção: veículo entra no pátio e abre prontuário', async () => {
  const e = (await db.query(
    `insert into entradas_patio (cliente_id, veiculo_id, motorista_nome, km, condicao_entrada, recebido_por)
     values ($1, $2, 'João Motorista', 100500, 'Rodando', $3) returning id, numero, km_anterior, km_inconsistente`,
    [refs.cliente, refs.veiculo, ids.recepcao],
  )).rows[0]
  // `tg_entrada_registrar_prontuario` escreve o evento na ficha do veículo.
  const ev = await um(null, `select count(*)::int from eventos_veiculo where veiculo_id = $1`, [refs.veiculo])
  if (!ev) throw new Error('entrada não gerou evento no prontuário do veículo')
  return { id: e.id, numero: Number(e.numero), km_anterior: e.km_anterior, eventos_veiculo: ev }
})

await etapa('recepção: o km do veículo nunca retrocede', async () => {
  // O gatilho usa `greatest(km_atual, novo)`: entrada com km menor (digitação
  // errada, odômetro trocado) não rebaixa o cadastro. Esta é a proteção REAL
  // do banco.
  //
  // `km_inconsistente` e `km_anterior`, por outro lado, são calculados na tela
  // (src/paginas/operacao/Recepcao.tsx) e gravados como vêm — o banco não os
  // confere. São sinalização para o atendente, não controle: qualquer outro
  // caminho de escrita pode gravá-los em branco sem ninguém notar.
  const antes = await um(null, `select km_atual from veiculos where id = $1`, [refs.veiculo])
  await db.query(`insert into entradas_patio (cliente_id, veiculo_id, km, recebido_por) values ($1, $2, 90000, $3)`, [
    refs.cliente,
    refs.veiculo,
    ids.recepcao,
  ])
  const depois = await um(null, `select km_atual from veiculos where id = $1`, [refs.veiculo])
  if (Number(depois) !== Number(antes)) throw new Error(`km caiu de ${antes} para ${depois}`)

  const ultimo = await como(ids.admin, `select * from ultimo_km_veiculo($1)`, [refs.veiculo])
  await db.query(`delete from entradas_patio where veiculo_id = $1 and km = 90000`, [refs.veiculo])
  return { km_atual: Number(depois), ultimo_evento_km: ultimo[0]?.km ?? null }
})

const os = await etapa('OS: abertura e totais calculados pelos itens', async () => {
  const statusEntrada = (await db.query(
    `select id from status_os where categoria = 'entrada' and situacao = 'ativo' order by ordem limit 1`,
  )).rows[0]
  const o = (await db.query(
    `insert into ordens_servico (cliente_id, veiculo_id, entrada_id, status_id, km, problema_alegado, aberta_por)
     values ($1, $2, $3, $4, 100500, 'Barulho no freio dianteiro', $5) returning id, numero`,
    // A OS NASCE DA ENTRADA DO PÁTIO. É o fluxo real da recepção — e é o que
    // expõe o fechamento da entrada na saída. Com `entrada_id` nulo, dois bugs
    // de `registrar_saida_patio` ficavam invisíveis.
    [refs.cliente, refs.veiculo, entrada.id, statusEntrada?.id ?? null, ids.admin],
  )).rows[0]

  await db.query(
    `insert into os_servicos (os_id, servico_id, codigo, descricao, quantidade, valor_unitario, aprovacao)
     values ($1, $2, 'SRV-001', 'Troca de pastilhas', 1, 150, 'aprovado')`,
    [o.id, refs.servico],
  )
  await db.query(
    `insert into os_produtos (os_id, produto_id, codigo, descricao, unidade, quantidade, valor_unitario, aprovacao, estado)
     values ($1, $2, 'PST-001', 'Pastilha de freio dianteira', 'UN', 2, 180, 'aprovado', 'reservado')`,
    [o.id, refs.produto],
  )

  const t = (await db.query(`select valor_servicos, valor_produtos, valor_total from ordens_servico where id = $1`, [o.id]))
    .rows[0]
  // `tg_os_item_totais` tem de somar sozinho: total digitado à mão divergiria do item.
  if (Number(t.valor_servicos) !== 150 || Number(t.valor_produtos) !== 360 || Number(t.valor_total) !== 510) {
    throw new Error(JSON.stringify(t))
  }
  return { numero: Number(o.numero), ...t, id: o.id }
})

await etapa('OS: `valor_total` do item é coluna gerada (não aceita valor à mão)', async () => {
  // `os_produtos.valor_total` é `generated always`: quantidade × unitário −
  // desconto. Se alguém pudesse gravar, o total da OS deixaria de bater com
  // os itens e ninguém notaria até a cobrança.
  await falhaCom(
    ids.admin,
    `insert into os_produtos (os_id, descricao, quantidade, valor_unitario, valor_total) values ($1, 'Forçado', 1, 10, 999)`,
    [os.id],
    'non-DEFAULT',
  )
  return 'recusado pelo banco'
})

/* ════════════════════════════════════════════════════════════ 3. checklist */

const modelo = await etapa('checklist: modelo com itens e versão', async () => {
  const m = (await db.query(
    `insert into checklist_modelos (descricao, tipo, tipo_veiculo, versao_atual)
     values ('Freios — entrada', 'tecnico_inicial', 'cavalo', 1) returning id, versao_atual`,
  )).rows[0]
  await db.query(
    `insert into checklist_modelo_itens (modelo_id, versao, secao, ordem, texto, tipo_resposta, obrigatorio, exige_medicao, unidade_medicao)
     values
       ($1, 1, 'Freios', 1, 'Espessura da pastilha dianteira', 'estado', true, true, 'mm'),
       ($1, 1, 'Freios', 2, 'Vazamento no circuito', 'estado', true, false, null),
       ($1, 1, 'Pneus', 3, 'Profundidade dos sulcos', 'estado', false, false, null)`,
    [m.id],
  )
  return { id: m.id, versao: m.versao_atual }
})

const chk = await etapa('checklist: iniciar copia os itens da versão vigente', async () => {
  const id = await um(
    ids.admin,
    `select iniciar_checklist($1, $2, $3, $4, 100500, 'Freios', current_date, null)`,
    [modelo.id, os.id, refs.veiculo, refs.cliente],
  )
  const r = await como(null, `select versao, situacao, modelo_descricao from checklists where id = $1`, [id])
  const n = await um(null, `select count(*)::int from checklist_respostas where checklist_id = $1`, [id])
  if (n !== 3) throw new Error(`copiou ${n} itens`)
  if (r[0].versao !== 1) throw new Error(`versão ${r[0].versao}`)
  return { id, versao: r[0].versao, itens: n, situacao: r[0].situacao }
})

await etapa('checklist: nova versão do modelo não mexe no checklist em andamento', async () => {
  const nova = await um(ids.admin, `select nova_versao_checklist($1)`, [modelo.id])
  const r = await como(null, `select versao from checklists where id = $1`, [chk.id])
  const itens = await um(null, `select count(*)::int from checklist_respostas where checklist_id = $1`, [chk.id])
  if (nova !== 2) throw new Error(`nova versão = ${nova}`)
  if (r[0].versao !== 1 || itens !== 3) throw new Error(JSON.stringify({ versao: r[0].versao, itens }))
  return { modelo_agora_em: nova, checklist_segue_em: r[0].versao }
})

await etapa('checklist: progresso conta respondidos e negativos', async () => {
  const resp = await como(null, `select id, texto, obrigatorio, exige_medicao from checklist_respostas where checklist_id = $1 order by ordem`, [
    chk.id,
  ])
  await db.query(`update checklist_respostas set resposta = 'ok', medicao = 12.5, respondido_em = now(), respondido_por = $2 where id = $1`, [
    resp[0].id,
    ids.mecanico,
  ])
  await db.query(`update checklist_respostas set resposta = 'nao_ok', observacao = 'Mangueira suando', respondido_em = now(), respondido_por = $2 where id = $1`, [
    resp[1].id,
    ids.mecanico,
  ])
  const p = await como(ids.admin, `select * from progresso_checklist($1)`, [chk.id])
  const soma = p.reduce((s, x) => ({ total: s.total + x.total, resp: s.resp + x.respondidos, neg: s.neg + x.negativos }), {
    total: 0,
    resp: 0,
    neg: 0,
  })
  if (soma.total !== 3 || soma.resp !== 2 || soma.neg !== 1) throw new Error(JSON.stringify({ soma, p }))
  return soma
})

await etapa('checklist: concluir com obrigatório em branco é recusado', async () => {
  const resp = await como(null, `select id from checklist_respostas where checklist_id = $1 and resposta is null`, [chk.id])
  // Sobrou só o item NÃO obrigatório (sulcos). Então concluir deve passar —
  // o teste confere a regra nos dois sentidos.
  if (resp.length !== 1) throw new Error(`${resp.length} em branco`)
  await um(ids.admin, `select concluir_checklist($1)`, [chk.id])
  const s = await um(null, `select situacao from checklists where id = $1`, [chk.id])
  if (s !== 'concluido') throw new Error(`situação ${s}`)
  return 'item opcional em branco não impede concluir'
})

await etapa('checklist: obrigatório em branco impede concluir', async () => {
  const id = await um(ids.admin, `select iniciar_checklist($1, $2, $3, $4, 100500, 'Freios', current_date, null)`, [
    modelo.id,
    os.id,
    refs.veiculo,
    refs.cliente,
  ])
  const msg = await falhaCom(ids.admin, `select concluir_checklist($1)`, [id], '')
  await db.query(`update checklists set situacao = 'cancelado' where id = $1`, [id])
  return msg.slice(0, 120)
})

await etapa('checklist: reabrir exige motivo e volta para em_andamento', async () => {
  await um(ids.admin, `select reabrir_checklist($1, 'Revisar medição da pastilha')`, [chk.id])
  const s = await um(null, `select situacao from checklists where id = $1`, [chk.id])
  if (s !== 'em_andamento') throw new Error(`situação ${s}`)
  await um(ids.admin, `select concluir_checklist($1)`, [chk.id])
  return 'reaberto e concluído de novo'
})

/* ══════════════════════════════════════════════════════════════ 4. estoque */

await etapa('estoque: movimento altera saldo e fica registrado', async () => {
  const antes = await um(null, `select saldo from produtos where id = $1`, [refs.produto])
  const depois = await um(ids.admin, `select movimentar_estoque($1, 'entrada', 5, 'Compra de teste', null, null)`, [refs.produto])
  const mov = await um(null, `select count(*)::int from estoque_movimentos where produto_id = $1`, [refs.produto])
  if (Number(depois) !== Number(antes) + 5) throw new Error(JSON.stringify({ antes, depois }))
  if (!mov) throw new Error('movimento não registrado')
  return { antes: Number(antes), depois: Number(depois), movimentos: mov }
})

await etapa('estoque: saída além do saldo é recusada', async () => {
  const saldo = await um(null, `select saldo from produtos where id = $1`, [refs.produto])
  const msg = await falhaCom(
    ids.admin,
    `select movimentar_estoque($1, 'saida', ${Number(saldo) + 1}, 'Tentativa além do saldo', null, null)`,
    [refs.produto],
    '',
  )
  return msg.slice(0, 120)
})

await etapa('estoque: indicadores enxergam o item crítico', async () => {
  await db.query(`update produtos set saldo = 1, estoque_minimo = 4 where id = $1`, [refs.produto])
  const i = await como(ids.admin, `select * from indicadores_estoque()`)
  if (!i[0] || i[0].criticos < 1) throw new Error(JSON.stringify(i[0]))
  await db.query(`update produtos set saldo = 15 where id = $1`, [refs.produto])
  return i[0]
})

/* ═══════════════════════════════════════════════════ 5. pátio e saída */

await etapa('pátio: indicadores respondem com o veículo recebido', async () => {
  const i = await como(ids.admin, `select * from indicadores_patio()`)
  if (!i.length) throw new Error('sem retorno')
  return i[0]
})

await etapa('saída: situação aponta as pendências antes de liberar', async () => {
  const s = await como(ids.admin, `select * from situacao_para_saida($1)`, [os.id])
  const x = s[0]
  if (!x) throw new Error('sem retorno')
  if (Number(x.valor_total) !== 510) throw new Error(JSON.stringify(x))
  if (x.ja_saiu) throw new Error('OS nova já marcada como saída')
  return { total: Number(x.valor_total), saldo: Number(x.saldo), itens_pendentes: x.itens_pendentes, ja_saiu: x.ja_saiu }
})

await etapa('saída: item pendente de aprovação impede a liberação', async () => {
  const item = (await db.query(
    `insert into os_produtos (os_id, descricao, quantidade, valor_unitario, aprovacao)
     values ($1, 'Item aguardando o cliente', 1, 50, 'pendente') returning id`,
    [os.id],
  )).rows[0]
  const msg = await falhaCom(ids.admin, `select * from registrar_saida_patio($1, 'pix', 560, false, null, null, 30, null, null)`, [os.id], 'aprovação')
  await db.query(`delete from os_produtos where id = $1`, [item.id])
  return msg.slice(0, 110)
})

await etapa('saída: saldo em aberto sem fatura é recusado', async () => {
  const msg = await falhaCom(ids.admin, `select * from registrar_saida_patio($1, 'pix', 100, false, null, null, 30, null, null)`, [os.id], 'aberto')
  return msg.slice(0, 110)
})

await etapa('saída: sem permissão de editar OS, não dá saída', async () => {
  const msg = await falhaCom(ids.curioso, `select * from registrar_saida_patio($1, 'pix', 510, false, null, null, 30, null, null)`, [os.id], 'permissão')
  return msg.slice(0, 110)
})

const saida = await etapa('saída: faturada em 3 parcelas, com garantia do checklist final', async () => {
  // Garantia nasce do checklist FINAL concluído com prazo definido.
  const mFinal = (await db.query(
    `insert into checklist_modelos (descricao, tipo, versao_atual) values ('Saída — final', 'final_os', 1) returning id`,
  )).rows[0]
  await db.query(
    `insert into checklist_modelo_itens (modelo_id, versao, secao, ordem, texto, obrigatorio)
     values ($1, 1, 'Conferência', 1, 'Teste de rodagem feito', false)`,
    [mFinal.id],
  )
  const cFinal = await um(ids.admin, `select iniciar_checklist($1, $2, $3, $4, 100520, 'Saída', current_date, null)`, [
    mFinal.id,
    os.id,
    refs.veiculo,
    refs.cliente,
  ])
  await db.query(`update checklists set garantia_dias = 90, garantia_km = 20000 where id = $1`, [cFinal])
  await um(ids.admin, `select concluir_checklist($1)`, [cFinal])

  const r = await como(ids.admin, `select * from registrar_saida_patio($1, 'pix', 110, true, 3, current_date + 30, 30, null, 'Saída de teste')`, [
    os.id,
  ])
  const x = r[0]
  const parcelas = await como(null, `select numero, valor, vencimento from fatura_parcelas where fatura_id = $1 order by numero`, [
    x.fatura_id,
  ])
  const soma = parcelas.reduce((s, p) => s + Number(p.valor), 0)
  // O saldo é 510 − 110 = 400 em 3 parcelas: a divisão sobra centavos, e o
  // resto tem de ir na primeira — a soma precisa fechar exatamente.
  if (parcelas.length !== 3) throw new Error(`${parcelas.length} parcelas`)
  if (Math.abs(soma - 400) > 0.005) throw new Error(`parcelas somam ${soma}, não 400`)
  if (Number(parcelas[0].valor) < Number(parcelas[1].valor)) throw new Error('o resto não foi para a primeira parcela')
  if (x.garantias_criadas < 1) throw new Error('nenhuma garantia criada')
  return {
    recibo: x.recibo,
    parcelas: parcelas.map((p) => Number(p.valor)),
    soma,
    garantias: x.garantias_criadas,
  }
})

await etapa('saída: repetir a saída não duplica recibo, fatura nem garantia', async () => {
  const antes = await como(
    null,
    `select (select count(*)::int from faturas where os_id = $1) f,
            (select count(*)::int from garantias where os_id = $1) g`,
    [os.id],
  )
  const msg = await falhaCom(ids.admin, `select * from registrar_saida_patio($1, 'pix', 110, true, 3, null, 30, null, null)`, [os.id], 'já teve a saída')
  const depois = await como(
    null,
    `select (select count(*)::int from faturas where os_id = $1) f,
            (select count(*)::int from garantias where os_id = $1) g`,
    [os.id],
  )
  if (antes[0].f !== depois[0].f || antes[0].g !== depois[0].g) throw new Error('duplicou')
  return { recusa: msg.slice(0, 70), faturas: depois[0].f, garantias: depois[0].g }
})

await etapa('saída: a OS encerra e a entrada do pátio é encerrada com ela', async () => {
  const o = await como(null, `select saida_em, encerrada_em, recibo_numero from ordens_servico where id = $1`, [os.id])
  if (!o[0].saida_em) throw new Error('saida_em vazio')
  if (!o[0].encerrada_em) throw new Error('encerrada_em vazio')
  // O fechamento da entrada é o que tira o veículo do pátio. Ficou quebrado
  // por dois motivos (ambiguidade e valor fora do enum) até 20261005; sem
  // esta asserção, o teste passaria com o veículo eternamente "no pátio".
  const e = await como(null, `select situacao, saida_em from entradas_patio where id = $1`, [entrada.id])
  if (e[0].situacao !== 'encerrada' || !e[0].saida_em) throw new Error(JSON.stringify(e[0]))
  return { recibo: o[0].recibo_numero, entrada: e[0].situacao }
})

/* ══════════════════════════════════════════════ 6. garantias e peças em teste */

await etapa('garantia: vigência contada do checklist final', async () => {
  const g = await como(null, `select inicio, fim, km_inicial, km_limite, descricao_item from garantias where os_id = $1 order by created_at limit 1`, [
    os.id,
  ])
  const x = g[0]
  if (!x) throw new Error('sem garantia')
  const dias = Math.round((Date.parse(x.fim) - Date.parse(x.inicio)) / 86_400_000)
  if (dias !== 90) throw new Error(`${dias} dias`)
  if (Number(x.km_limite) - Number(x.km_inicial) !== 20000) throw new Error(JSON.stringify(x))
  return { dias, km: Number(x.km_limite) - Number(x.km_inicial), item: x.descricao_item }
})

await etapa('peças em teste: SLA responde sem dados e com dados', async () => {
  const vazio = await como(ids.admin, `select * from sla_pecas_teste()`)
  // Uma no prazo e uma vencida: o SLA tem de separar as duas.
  await db.query(
    `insert into pecas_teste (cliente_id, veiculo_id, peca, entrada_em, sla_horas, prazo_em, status) values
       ($1, $2, 'Válvula de freio', now() - interval '20 days', 72, current_date - 5, 'em_teste'),
       ($1, $2, 'Cilindro mestre',  now() - interval '1 day',  72, current_date + 3, 'em_teste')`,
    [refs.cliente, refs.veiculo],
  )
  const comDados = await como(ids.admin, `select * from sla_pecas_teste()`)
  const x = comDados[0]
  if (Number(x.vencido) < 1) throw new Error(`peça com prazo passado não entrou em "vencido": ${JSON.stringify(x)}`)
  if (Number(x.no_prazo) + Number(x.atencao) + Number(x.vencido) < 2) throw new Error(JSON.stringify(x))
  return { vazio: vazio[0], com_dados: x }
})

/* ════════════════════════════════════════════════════════ 7. indicadores */

await etapa('indicadores de gestão, vendas e CRM respondem', async () => {
  const gestao = await como(ids.admin, `select * from indicadores_gestao(current_date - 30, current_date)`)
  const vendas = await como(ids.admin, `select * from indicadores_vendas(current_date - 30, current_date)`)
  const crm = await como(ids.admin, `select * from indicadores_crm()`)
  const perf = await como(ids.admin, `select * from performance_equipe(current_date - 30, current_date, null, null)`)
  const alertas = await como(ids.admin, `select * from alertas_gestao(20)`)
  if (!gestao.length || !vendas.length || !crm.length) throw new Error('indicador sem retorno')
  return {
    os_concluidas: gestao[0].os_concluidas_periodo,
    garantias_vigentes: gestao[0].garantias_vigentes,
    vendas: vendas[0].quantidade,
    equipe: perf.length,
    alertas: alertas.length,
  }
})

await etapa('indicadores: sem permissão, não respondem', async () => {
  // `indicadores_patio` chegou a ter execução concedida ao público; duas
  // migrações do histórico revogaram isso. O teste fixa a regra.
  const msg = await falhaCom(ids.curioso, `select * from indicadores_gestao(current_date - 30, current_date)`, [], '')
  return msg.slice(0, 90)
})

await etapa('indicadores do pátio não são executáveis por anônimo', async () => {
  const r = await db.query(`
    select has_function_privilege('anon', p.oid, 'execute') as anon,
           has_function_privilege('authenticated', p.oid, 'execute') as auth
      from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'indicadores_patio'`)
  if (r.rows.some((x) => x.anon)) throw new Error('anon pode executar indicadores_patio')
  return { anon: false, authenticated: r.rows.every((x) => x.auth) }
})

/* ══════════════════════════════════════════════════════════ 8. exclusão */

await etapa('exclusão: prévia lista as dependências antes de apagar', async () => {
  const p = await um(ids.admin, `select previa_exclusao('veiculos', $1)`, [refs.veiculo])
  if (!p) throw new Error('sem prévia')
  return typeof p === 'object' ? Object.keys(p) : String(p).slice(0, 120)
})

await etapa('exclusão: sem permissão é recusada e o registro continua lá', async () => {
  // `excluir_registro` não lança: devolve {ok:false, erro}. A verificação de
  // permissão está em `previa_exclusao`, chamada por ela — então o teste
  // precisa olhar o retorno E confirmar que nada foi apagado. Um teste que só
  // esperasse exceção passaria achando que houve recusa.
  const r = await um(ids.curioso, `select excluir_registro('veiculos', $1)`, [refs.veiculo])
  if (r?.ok !== false) throw new Error(`permitiu: ${JSON.stringify(r)}`)
  const existe = await um(null, `select exists (select 1 from veiculos where id = $1)`, [refs.veiculo])
  if (!existe) throw new Error('o veículo foi apagado mesmo com a recusa')
  return { ok: r.ok, erro: String(r.erro).slice(0, 80) }
})

await etapa('exclusão: com permissão, apaga e deixa rastro na auditoria', async () => {
  const v = (await db.query(
    `insert into veiculos (placa, descricao, cliente_id, tipo) values ('DEL1A11', 'Para excluir', $1, 'outro') returning id`,
    [refs.cliente],
  )).rows[0]
  const r = await um(ids.admin, `select excluir_registro('veiculos', $1)`, [v.id])
  if (r?.ok !== true) throw new Error(JSON.stringify(r))
  const existe = await um(null, `select exists (select 1 from veiculos where id = $1)`, [v.id])
  const auditado = await um(null, `select count(*)::int from auditoria where acao = 'excluir' and entidade_id = $1::text`, [v.id])
  if (existe) throw new Error('não apagou')
  // Sem o registro na auditoria, uma exclusão legítima fica indistinguível de
  // um dado que nunca existiu.
  if (!auditado) throw new Error('apagou sem registrar na auditoria')
  return { apagou: true, auditoria: auditado }
})

/* ══════════════════════════════════════════════════════════════ 9. Omie */

await etapa('Omie: a fila de pendentes de envio responde', async () => {
  const r = await como(ids.admin, `select * from omie_pendentes_de_envio()`)
  return r.map((x) => `${x.entidade}: ${x.total} (${x.com_erro} com erro)`)
})

await etapa('A14: nada no caminho da saída do pátio depende do ERP', async () => {
  // O critério A14 pede que a indisponibilidade do ERP não perca serviço nem
  // compromisso. No desenho atual isso é verdade por construção, e o teste
  // registra o PORQUÊ: a Omie é acionada pelo cliente e pela função de borda,
  // nunca pelo banco. Não há chamada HTTP ao ERP dentro da transação que
  // encerra a OS — logo não há o que falhar junto.
  //
  // `net.chamadas` é o substituto de `pg_net` do andaime: tudo que o banco
  // tentaria enviar passa por lá. Se algum dia alguém puser um `net.http_post`
  // para a Omie no caminho da saída, este teste acusa.
  const chamadas = await como(null, `select url from net.chamadas`)
  const aoErp = chamadas.filter((c) => /omie/i.test(c.url ?? ''))
  if (aoErp.length) throw new Error(`o banco chamou o ERP: ${aoErp.map((c) => c.url).join(', ')}`)

  // E o que a saída produziu continua lá, inteiro.
  const r = await como(
    null,
    `select (select count(*)::int from faturas where os_id = $1) faturas,
            (select count(*)::int from fatura_parcelas p join faturas f on f.id = p.fatura_id where f.os_id = $1) parcelas,
            (select count(*)::int from garantias where os_id = $1) garantias,
            (select saida_em is not null from ordens_servico where id = $1) saiu`,
    [os.id],
  )
  if (!r[0].saiu || !r[0].faturas || r[0].parcelas !== 3 || !r[0].garantias) throw new Error(JSON.stringify(r[0]))
  return { chamadas_ao_erp: 0, ...r[0] }
})

await etapa('A14: a pendência de envio ao ERP é visível e some quando resolve', async () => {
  const antes = await como(ids.admin, `select * from omie_pendentes_de_envio() where entidade = 'clientes'`)
  if (Number(antes[0].total) < 1) throw new Error('o cliente criado aqui deveria estar pendente de envio')

  // O envio dá certo: a Omie devolve o id, que é o identificador de
  // correlação. A linha sai da fila por ter o id — não por uma marca de
  // "enviado" que poderia ficar mentindo se o ERP não tivesse aceitado.
  await db.query(`update clientes set omie_id = '999001', omie_enviado_em = now(), omie_erro = null where id = $1`, [refs.cliente])
  const depois = await como(ids.admin, `select * from omie_pendentes_de_envio() where entidade = 'clientes'`)
  if (Number(depois[0].total) !== Number(antes[0].total) - 1) throw new Error(JSON.stringify({ antes: antes[0], depois: depois[0] }))

  // Reprocessar é idempotente: quem já tem `omie_id` não volta para a fila.
  await db.query(`update clientes set omie_enviado_em = now() where id = $1`, [refs.cliente])
  const terceira = await como(ids.admin, `select * from omie_pendentes_de_envio() where entidade = 'clientes'`)
  if (Number(terceira[0].total) !== Number(depois[0].total)) throw new Error('reprocessar devolveu a linha para a fila')
  return { pendentes_antes: Number(antes[0].total), depois: Number(depois[0].total) }
})

await etapa('A14: recusa do ERP fica registrada e mantém a linha na fila', async () => {
  const outro = (await db.query(
    `insert into clientes (tipo_pessoa, nome_razao, documento) values ('fisica', 'Recusado pelo ERP', '98765432100') returning id`,
  )).rows[0]
  await db.query(`update clientes set omie_erro = 'CNPJ inválido para a Omie' where id = $1`, [outro.id])
  const r = await como(ids.admin, `select * from omie_pendentes_de_envio() where entidade = 'clientes'`)
  // A linha continua pendente E contada como erro: some da fila só quando o
  // ERP aceitar. Um "enviado com erro" que saísse da fila viraria cadastro
  // perdido entre os dois sistemas.
  if (Number(r[0].com_erro) < 1) throw new Error('a recusa não foi contada')
  return { pendentes: Number(r[0].total), com_erro: Number(r[0].com_erro) }
})

/* ═══════════════════════════════════════════════════════ 10. RLS na prática */

await etapa('RLS: conta sem permissão não lê cadastro de cliente', async () => {
  const n = await comoPapel(ids.curioso, `select count(*)::int n from clientes`)
  if (n[0].n !== 0) throw new Error(`leu ${n[0].n} clientes`)
  const comPermissao = await comoPapel(ids.admin, `select count(*)::int n from clientes`)
  if (comPermissao[0].n === 0) throw new Error('admin também não leu — a política está fechada demais')
  return { sem_permissao: 0, admin: comPermissao[0].n }
})

await etapa('RLS: sem sessão (anônimo) não lê nada do cadastro', async () => {
  const clientes = await comoPapel(null, `select count(*)::int n from clientes`)
  const veiculos = await comoPapel(null, `select count(*)::int n from veiculos`)
  const os = await comoPapel(null, `select count(*)::int n from ordens_servico`)
  if (clientes[0].n || veiculos[0].n || os[0].n) {
    throw new Error(JSON.stringify({ clientes: clientes[0].n, veiculos: veiculos[0].n, os: os[0].n }))
  }
  return 'anônimo não lê cliente, veículo nem OS'
})

await etapa('RLS: sem permissão não lê OS, checklist, fatura nem auditoria', async () => {
  const r = {}
  for (const t of ['ordens_servico', 'checklists', 'checklist_respostas', 'faturas', 'fatura_parcelas', 'garantias', 'auditoria', 'estoque_movimentos']) {
    const n = await comoPapel(ids.curioso, `select count(*)::int n from ${t}`)
    r[t] = n[0].n
  }
  const vazou = Object.entries(r).filter(([, n]) => n > 0)
  if (vazou.length) throw new Error(`vazou: ${vazou.map(([t, n]) => `${t}=${n}`).join(', ')}`)
  return `${Object.keys(r).length} tabelas fechadas`
})

await etapa('RLS: sem permissão não ESCREVE em cadastro', async () => {
  // Leitura fechada e escrita aberta é o erro clássico: a tela não mostra,
  // mas a API aceita. Aqui a tentativa é pela tabela, como a API faria.
  await db.exec('set role authenticated')
  try {
    await como(ids.curioso, `insert into clientes (tipo_pessoa, nome_razao) values ('fisica', 'Invasor')`)
    throw new Error('conseguiu inserir cliente sem permissão')
  } catch (e) {
    if (!/policy|permission|denied/i.test(e.message)) throw e
    return e.message.slice(0, 80)
  } finally {
    await db.exec('reset role')
  }
})

console.log(`\nTUDO CERTO — ${passos} etapas.`)
