// Backtest da adequação à reforma tributária (20261224_reforma_tributaria_2027.sql).
//
// Mesmo princípio do teste-checklist.mjs: banco reconstruído do histórico de
// produção mais as migrações pendentes.
//
// O que este teste tem de provar, nesta ordem de importância:
//
//   1. Nada que já existia mudou. `valor_total` continua sendo a base.
//   2. O tributo é calculado POR FORA e bate com a alíquota da data.
//   3. Sem alíquota cadastrada para a data, NÃO apura — e não finge zero.
//   4. Desconto e acréscimo mudam a base, e o tributo acompanha.
//   5. A escrita do próprio cálculo não chama o gatilho de novo (sem recursão).
//
//   node scripts/testes-checklist/teste-fiscal.mjs
import { fazerComo, fazerComoPapel, fazerUm, montarBanco } from './_banco.mjs'

let passos = 0
async function etapa(nome, fn) {
  try {
    const r = await fn()
    passos++
    console.log('✔', nome, r === undefined ? '' : typeof r === 'string' ? r : JSON.stringify(r))
    return r
  } catch (e) {
    console.log('✘', nome, '→', e.message)
    if (e.where) console.log('   onde:', e.where.split('\n')[0])
    process.exit(1)
  }
}
const igual = (a, b, oque) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) {
    throw new Error(`${oque}: esperava ${JSON.stringify(b)}, veio ${JSON.stringify(a)}`)
  }
}
const n = (v) => (v === null || v === undefined ? null : Number(v))

const { db } = await montarBanco()
const como = fazerComo(db)
const um = fazerUm(como)
const comoPapel = fazerComoPapel(db, como)

/* ───────────────────────────────── o que a migração trouxe */

await etapa('a tabela de alíquotas tem 2027 com a fonte escrita', async () => {
  const [r] = await como(null,
    `select ibs::float8 ibs, cbs::float8 cbs, cbs_referencia::float8 ref, fonte
       from tributos_vigencia where vigencia_de = '2027-01-01'`)
  igual([r.ibs, r.cbs, r.ref], [0.1, 10.4, 10.5], 'alíquotas de 2027')
  if (!/Senado/.test(r.fonte)) throw new Error('a linha não diz de onde veio o número')
  return { ibs: r.ibs, cbs: r.cbs, referencia: r.ref }
})

await etapa('2028 tem IBS, mas a CBS ainda não foi fixada', async () => {
  const [r] = await como(null,
    `select ibs::float8 ibs, cbs from tributos_vigencia where vigencia_de = '2028-01-01'`)
  igual([r.ibs, r.cbs], [0.1, null], 'alíquotas de 2028')
  return 'CBS nula de propósito'
})

await etapa('a identidade fiscal nasce em branco e com uma linha só', async () => {
  const [r] = await como(null,
    `select count(*)::int linhas, bool_and(cnpj is null and regime is null) vazia,
            max(procedimento_split) split from empresa_fiscal`)
  igual([r.linhas, r.vazia], [1, true], 'empresa_fiscal')
  igual(r.split, 'nenhum', 'procedimento do split')
  return 'uma linha, sem CNPJ e sem regime'
})

await etapa('a linha única não pode ser duplicada', async () => {
  try {
    await db.query(`insert into empresa_fiscal (unica) values (false)`)
    throw new Error('aceitou uma segunda linha')
  } catch (e) {
    if (/aceitou/.test(e.message)) throw e
    return 'recusada pela restrição'
  }
})

await etapa('o regime do cliente existe e começa não informado', async () => {
  const r = await um(null,
    `select count(*) filter (where regime_tributario is not null)::int from clientes`)
  igual(r, 0, 'clientes com regime preenchido')
  return 'nenhum cliente com regime suposto'
})

/* ───────────────────────────────── montar uma OS para medir */

const ids = {
  admin: '00000000-0000-0000-0000-0000000000f1',
  curioso: '00000000-0000-0000-0000-0000000000f2',
}

await etapa('dados base', async () => {
  // `auth.users` tem gatilho que já cria a linha em `usuarios`; aqui só se
  // completa o que ele não sabe — situação ativa e a flag de administrador.
  await db.exec(`
    insert into auth.users (id, email) values
      ('${ids.admin}', 'admin.fiscal@tecnoar.test'),
      ('${ids.curioso}', 'curioso.fiscal@tecnoar.test');
  `)
  const perfilVazio = await um(null,
    `insert into perfis_acesso (nome, descricao)
     values ('Sem nada (fiscal)', 'Perfil de teste sem permissão') returning id`)
  await db.query(
    `insert into usuarios (id, nome_completo, email, situacao, is_admin, perfil_id) values
       ($1, 'Administração', 'admin.fiscal@tecnoar.test', 'ativo', true, null),
       ($2, 'Curioso', 'curioso.fiscal@tecnoar.test', 'ativo', false, $3)
     on conflict (id) do update set
       nome_completo = excluded.nome_completo, situacao = excluded.situacao,
       is_admin = excluded.is_admin, perfil_id = excluded.perfil_id`,
    [ids.admin, ids.curioso, perfilVazio])

  const podeConfigurar = await um(ids.admin, `select tem_permissao('fiscal', 'configurar')`)
  const curiosoPode = await um(ids.curioso, `select tem_permissao('fiscal', 'visualizar')`)
  igual([podeConfigurar, curiosoPode], [true, false], 'permissões de partida')

  ids.cliente = await um(ids.admin,
    `insert into clientes (nome_razao, tipo_pessoa, regime_tributario)
     values ('Frotista de Teste', 'juridica', 'regular') returning id`)
  ids.veiculo = await um(ids.admin,
    `insert into veiculos (placa, descricao, cliente_id, tipo)
     values ('TST1A23', 'Scania R450 de teste', $1, 'cavalo') returning id`, [ids.cliente])
  return { cliente: ids.cliente.slice(0, 8) }
})

// `aberta_em` manda na data da apuração enquanto a OS está aberta.
async function novaOS(abertaEm) {
  return um(ids.admin,
    `insert into ordens_servico (cliente_id, veiculo_id, aberta_em, aberta_por)
     values ($1, $2, $3, $4) returning id`,
    [ids.cliente, ids.veiculo, abertaEm, ids.admin])
}
const lerOS = async (id) => (await como(null,
  `select valor_total::float8 total, base_fiscal::float8 base, valor_ibs::float8 ibs,
          valor_cbs::float8 cbs, valor_com_tributos::float8 com_tributos,
          tributos_apurados_em from ordens_servico where id = $1`, [id]))[0]

/* ───────────────────────────────── 2027: apura e bate */

const os2027 = await novaOS('2027-03-10 09:00-03')

const situacao = async (id) => {
  const [r] = await como(null,
    `select tributos_situacao s, tributos_itens_sem_classificacao q, valor_cbs from ordens_servico where id = $1`, [id])
  return [r.s, r.q, n(r.valor_cbs)]
}

await etapa('sem o regime da Tecnoar, a OS de 2027 não apura e diz por quê', async () => {
  const os = await novaOS('2027-02-10 09:00-03')
  await como(ids.admin,
    `insert into os_produtos (os_id, descricao, quantidade, valor_unitario) values ($1, 'Lona', 1, 1000)`, [os])
  igual(await situacao(os), ['empresa_sem_regime', null, null], 'OS sem regime')
  await db.query(`update empresa_fiscal set regime = 'regular' where unica`)
  igual(await situacao(os), ['apurado', 1, 104], 'depois de informar o regime')
  await como(null, `delete from os_produtos where os_id = $1`, [os])
  await db.query(`update ordens_servico set situacao = 'inativo' where id = $1`, [os])
  return 'em branco não apura; ao informar o regime, recalcula sozinha'
})

await etapa('OS de 2027: o tributo sai por fora e bate com a alíquota', async () => {
  await como(ids.admin,
    `insert into os_produtos (os_id, descricao, quantidade, valor_unitario)
     values ($1, 'Diafragma', 2, 500)`, [os2027])
  await como(ids.admin,
    `insert into os_servicos (os_id, descricao, quantidade, valor_unitario)
     values ($1, 'Mão de obra', 1, 300)`, [os2027])
  const o = await lerOS(os2027)
  igual(n(o.total), 1300, 'valor_total (a base comercial)')
  igual(n(o.base), 1300, 'base fiscal')
  igual(n(o.ibs), 1.3, 'IBS a 0,1%')
  igual(n(o.cbs), 135.2, 'CBS a 10,4%')
  igual(n(o.com_tributos), 1436.5, 'total com tributos')
  if (!o.tributos_apurados_em) throw new Error('não marcou quando apurou')
  return { base: o.base, ibs: o.ibs, cbs: o.cbs, com_tributos: o.com_tributos }
})

await etapa('valor_total NÃO foi contaminado pelo tributo', async () => {
  const o = await lerOS(os2027)
  if (n(o.total) !== n(o.base)) throw new Error('valor_total deixou de ser a base')
  if (n(o.total) === n(o.com_tributos)) throw new Error('valor_total virou o total com tributos')
  return 'valor_total = 1300, como sempre foi'
})

await etapa('cada item carrega a própria base e o próprio destaque', async () => {
  const linhas = await como(null,
    `select descricao, base_fiscal::float8 base, valor_ibs::float8 ibs, valor_cbs::float8 cbs
       from os_produtos where os_id = $1
      union all
     select descricao, base_fiscal::float8, valor_ibs::float8, valor_cbs::float8
       from os_servicos where os_id = $1 order by 1`, [os2027])
  igual(linhas.map((l) => [l.descricao, n(l.base), n(l.ibs), n(l.cbs)]),
    [['Diafragma', 1000, 1, 104], ['Mão de obra', 300, 0.3, 31.2]], 'destaque por item')
  return linhas.length + ' itens com destaque'
})

await etapa('desconto muda a base, e o tributo acompanha', async () => {
  await como(ids.admin, `update ordens_servico set desconto = 300 where id = $1`, [os2027])
  await como(ids.admin, `select recalcular_totais_os($1)`, [os2027])
  const o = await lerOS(os2027)
  igual(n(o.total), 1000, 'valor_total depois do desconto')
  igual([n(o.base), n(o.ibs), n(o.cbs)], [1000, 1, 104], 'tributo sobre a base com desconto')
  return { base: o.base, ibs: o.ibs, cbs: o.cbs }
})

await etapa('item recusado sai da base e perde o destaque', async () => {
  await como(ids.admin,
    `update os_servicos set aprovacao = 'recusado' where os_id = $1`, [os2027])
  const o = await lerOS(os2027)
  igual(n(o.total), 700, 'valor_total sem o serviço recusado')
  igual(n(o.base), 700, 'base sem o serviço recusado')
  const [s] = await como(null,
    `select base_fiscal, valor_ibs from os_servicos where os_id = $1`, [os2027])
  igual([s.base_fiscal, s.valor_ibs], [null, null], 'destaque do item recusado')
  return 'o recusado não deixou número para trás'
})

/* ───────────────────────────────── antes de 2027: não apura */

await etapa('OS de 2026 não apura, e não finge zero', async () => {
  const os = await novaOS('2026-11-05 09:00-03')
  await como(ids.admin,
    `insert into os_produtos (os_id, descricao, quantidade, valor_unitario)
     values ($1, 'Diafragma', 1, 500)`, [os])
  const o = await lerOS(os)
  igual(n(o.total), 500, 'valor_total de 2026')
  igual([o.base, o.ibs, o.cbs, o.tributos_apurados_em], [null, null, null, null],
    'colunas fiscais antes da vigência')
  return 'nulo, não zero'
})

await etapa('OS de 2028 não apura: a CBS do ano ainda não foi fixada', async () => {
  const os = await novaOS('2028-04-02 09:00-03')
  await como(ids.admin,
    `insert into os_produtos (os_id, descricao, quantidade, valor_unitario)
     values ($1, 'Diafragma', 1, 500)`, [os])
  const o = await lerOS(os)
  igual([o.base, o.ibs, o.cbs], [null, null, null], 'colunas fiscais em 2028')
  return 'sem alíquota completa, não apura'
})

/* ───────────────────────────────── a vista dos débitos */

await etapa('os débitos do período separam IBS de CBS', async () => {
  const linhas = await como(ids.admin,
    `select competencia, ordens::int, base::float8, debito_ibs::float8 ibs, debito_cbs::float8 cbs
       from debitos_fiscais_mensal order by competencia`)
  igual(linhas.length, 1, 'competências com apuração')
  igual([linhas[0].competencia, n(linhas[0].base), n(linhas[0].ibs), n(linhas[0].cbs)],
    ['2027-03', 700, 0.7, 72.8], 'débitos de março de 2027')
  return linhas[0]
})

await etapa('a vista roda com os privilégios de quem consulta', async () => {
  const r = await um(null,
    `select count(*)::int from pg_views v
       join pg_class c on c.relname = v.viewname
      where v.viewname = 'debitos_fiscais_mensal'
        and c.reloptions @> array['security_invoker=true']`)
  igual(r, 1, 'security_invoker na vista')
  return 'security_invoker = true'
})

/* ───────────────────────────────── permissão e RLS */

await etapa('o recurso fiscal existe com as duas ações', async () => {
  const r = await um(null,
    `select array_to_string(acoes, ',') from recursos where chave = 'fiscal'`)
  igual(r, 'visualizar,configurar', 'ações do recurso fiscal')
  return r
})

await etapa('sem sessão, ninguém lê a identidade fiscal nem as alíquotas', async () => {
  const e = await comoPapel(null, `select count(*)::int n from empresa_fiscal`)
  const t = await comoPapel(null, `select count(*)::int n from tributos_vigencia`)
  igual([e[0].n, t[0].n], [0, 0], 'leitura anônima')
  return 'as duas tabelas fechadas para anônimo'
})

await etapa('estar autenticado não basta: sem permissão, não lê', async () => {
  const e = await comoPapel(ids.curioso, `select count(*)::int n from empresa_fiscal`)
  const t = await comoPapel(ids.curioso, `select count(*)::int n from tributos_vigencia`)
  igual([e[0].n, t[0].n], [0, 0], 'leitura sem fiscal:visualizar')
  const admin = await comoPapel(ids.admin, `select count(*)::int n from empresa_fiscal`)
  igual(admin[0].n, 1, 'leitura do administrador')
  return 'curioso 0, administrador 1'
})

await etapa('sem permissão de configurar, não se mexe na identidade fiscal', async () => {
  const linhas = await comoPapel(ids.curioso,
    `update empresa_fiscal set cnpj = '00.000.000/0001-00' where unica returning cnpj`)
  igual(linhas.length, 0, 'linhas alteradas por quem não pode')
  const cnpj = await um(null, `select cnpj from empresa_fiscal where unica`)
  igual(cnpj, null, 'CNPJ depois da tentativa')
  return 'a RLS barrou a escrita'
})

await etapa('o administrador consegue preencher a identidade fiscal', async () => {
  const linhas = await comoPapel(ids.admin,
    `update empresa_fiscal set cnpj = '11.222.333/0001-81', regime = 'regular'
      where unica returning cnpj, regime`)
  igual(linhas.length, 1, 'linhas alteradas pelo administrador')
  igual([linhas[0].cnpj, linhas[0].regime], ['11.222.333/0001-81', 'regular'], 'identidade fiscal')
  return linhas[0]
})

/* ───────────────────────────────── tentativas de burlar */

ids.atendente = '00000000-0000-0000-0000-0000000000f3'

await etapa('um atendente que edita OS, mas sem permissão fiscal', async () => {
  await db.exec(`insert into auth.users (id, email) values ('${ids.atendente}', 'atendente.fiscal@tecnoar.test')`)
  const perfil = await um(null,
    `insert into perfis_acesso (nome, descricao)
     values ('Atendente (fiscal)', 'Edita OS, sem fiscal') returning id`)
  await db.query(
    `insert into perfil_permissoes (perfil_id, recurso, acao)
     select $1, 'ordens_servico', a::acao_permissao
       from unnest(array['visualizar','criar','editar']) a`, [perfil])
  await db.query(
    `insert into usuarios (id, nome_completo, email, situacao, is_admin, perfil_id)
     values ($1, 'Atendente', 'atendente.fiscal@tecnoar.test', 'ativo', false, $2)
     on conflict (id) do update set situacao = 'ativo', is_admin = false, perfil_id = excluded.perfil_id`,
    [ids.atendente, perfil])
  const [edita, fiscal] = [
    await um(ids.atendente, `select tem_permissao('ordens_servico', 'editar')`),
    await um(ids.atendente, `select tem_permissao('fiscal', 'visualizar')`),
  ]
  igual([edita, fiscal], [true, false], 'permissões do atendente')
  return 'edita OS, não vê fiscal'
})

await etapa('gravar valor de CBS direto na OS pela API não pega', async () => {
  const antes = await lerOS(os2027)
  await comoPapel(ids.atendente,
    `update ordens_servico set valor_cbs = 0.01, valor_ibs = 0, valor_com_tributos = 1,
            base_fiscal = 1, tributos_apurados_em = null where id = $1`, [os2027])
  const depois = await lerOS(os2027)
  igual([n(depois.cbs), n(depois.ibs), n(depois.com_tributos), n(depois.base)],
    [n(antes.cbs), n(antes.ibs), n(antes.com_tributos), n(antes.base)], 'colunas fiscais da OS')
  if (!depois.tributos_apurados_em) throw new Error('conseguiu apagar a marca da apuração')
  return 'o banco devolveu os números que ele calculou'
})

await etapa('inserir item com IBS inventado não pega', async () => {
  await comoPapel(ids.atendente,
    `insert into os_produtos (os_id, descricao, quantidade, valor_unitario, base_fiscal, valor_ibs, valor_cbs)
     values ($1, 'Lona', 1, 100, 1, 999, 999)`, [os2027])
  const [p] = await como(null,
    `select base_fiscal::float8 base, valor_ibs::float8 ibs, valor_cbs::float8 cbs
       from os_produtos where os_id = $1 and descricao = 'Lona'`, [os2027])
  // 100 de 1.100 em itens, com 300 de desconto na OS: a parte dele é 72,73.
  igual([n(p.base), n(p.ibs), n(p.cbs)], [72.73, 0.07, 7.56], 'destaque do item novo')
  return 'o item saiu com o cálculo do banco'
})

await etapa('editar item tentando zerar o destaque não pega', async () => {
  await comoPapel(ids.atendente,
    `update os_produtos set valor_cbs = 0, valor_ibs = 0 where os_id = $1 and descricao = 'Lona'`, [os2027])
  const [p] = await como(null,
    `select valor_ibs::float8 ibs, valor_cbs::float8 cbs from os_produtos
      where os_id = $1 and descricao = 'Lona'`, [os2027])
  igual([n(p.ibs), n(p.cbs)], [0.07, 7.56], 'destaque depois da tentativa')
  return 'continua 0,07 e 7,56'
})

await etapa('ninguém de fora chama a apuração na mão', async () => {
  for (const uid of [ids.atendente, ids.curioso]) {
    try {
      await comoPapel(uid, `select calcular_tributos_os($1)`, [os2027])
      throw new Error('a função aceitou chamada de conta logada')
    } catch (e) {
      if (/aceitou/.test(e.message)) throw e
      if (!/permission denied/.test(e.message)) throw e
    }
  }
  return 'permission denied para as duas contas'
})

await etapa('quem vê OS mas não tem fiscal não lê os débitos', async () => {
  const ve = await comoPapel(ids.atendente, `select count(*)::int n from ordens_servico`)
  const deb = await comoPapel(ids.atendente, `select count(*)::int n from debitos_fiscais_mensal`)
  const adm = await comoPapel(ids.admin, `select count(*)::int n from debitos_fiscais_mensal`)
  if (ve[0].n < 1) throw new Error('o atendente devia enxergar as OS')
  igual([deb[0].n, adm[0].n], [0, 1], 'débitos para atendente e administrador')
  return { os_visiveis: ve[0].n, debitos_atendente: 0, debitos_admin: 1 }
})

await etapa('quem não tem fiscal não lê alíquota nem pela função', async () => {
  const r = await comoPapel(ids.atendente, `select (tributos_na_data('2027-05-01')).cbs`)
  igual(r[0].cbs, null, 'alíquota vista pelo atendente')
  const a = await comoPapel(ids.admin, `select (tributos_na_data('2027-05-01')).cbs::float8 cbs`)
  igual(n(a[0].cbs), 10.4, 'alíquota vista pelo administrador')
  return 'a função respeita a RLS de quem pergunta'
})

await etapa('o atendente não escreve alíquota', async () => {
  try {
    await comoPapel(ids.atendente,
      `insert into tributos_vigencia (vigencia_de, ibs, cbs, fonte) values ('2029-01-01', 0, 0, 'eu mesmo')`)
    throw new Error('aceitou alíquota de quem não pode')
  } catch (e) {
    if (/aceitou/.test(e.message)) throw e
  }
  const alterou = await comoPapel(ids.atendente,
    `update tributos_vigencia set cbs = 0 where vigencia_de = '2027-01-01' returning id`)
  igual(alterou.length, 0, 'linhas alteradas pelo atendente')
  return 'inserir e alterar barrados'
})

await etapa('dado fiscal fora do formato é recusado pelo banco', async () => {
  const recusas = []
  const tentativas = [
    [`update empresa_fiscal set cnpj = '11222333000181' where unica`, 'CNPJ sem máscara'],
    [`update empresa_fiscal set cnpj = '<script>alert(1)</script>' where unica`, 'CNPJ com script'],
    [`update empresa_fiscal set uf = 'sao paulo' where unica`, 'UF inválida'],
    [`update empresa_fiscal set razao_social = repeat('x', 5000) where unica`, 'razão social gigante'],
    [`update empresa_fiscal set procedimento_split = 'qualquer' where unica`, 'split inexistente'],
    [`insert into tributos_vigencia (vigencia_de, ibs, cbs, fonte) values ('2030-01-01', 900, 10, 'teste de faixa')`, 'alíquota de 900%'],
    [`insert into tributos_vigencia (vigencia_de, ibs, cbs, fonte) values ('2030-01-01', -1, 10, 'teste de faixa')`, 'alíquota negativa'],
    [`insert into tributos_vigencia (vigencia_de, vigencia_ate, ibs, cbs, fonte) values ('2030-01-01', '2029-01-01', 1, 1, 'teste de faixa')`, 'fim antes do início'],
    [`insert into tributos_vigencia (vigencia_de, ibs, cbs, fonte) values ('2030-01-01', 1, 1, '')`, 'sem fonte'],
    [`update produtos set cst = 'abc' where true`, 'CST com letra'],
    [`update servicos set classificacao_tributaria = '12' where true`, 'cClassTrib curto'],
  ]
  for (const [sql, oque] of tentativas) {
    try {
      await comoPapel(ids.admin, sql)
      // update sem linha não testa nada: garante que havia linha para recusar
      const tabela = /from|update (\w+)/.exec(sql)
      if (/^update (produtos|servicos)/.test(sql)) {
        const linhas = await um(null, `select count(*)::int from ${tabela[1]}`)
        if (linhas === 0) { recusas.push(oque + ' (sem linhas)'); continue }
      }
      throw new Error(`aceitou: ${oque}`)
    } catch (e) {
      if (/^aceitou/.test(e.message)) throw e
      recusas.push(oque)
    }
  }
  const cnpj = await um(null, `select cnpj from empresa_fiscal where unica`)
  igual(cnpj, '11.222.333/0001-81', 'CNPJ depois das tentativas')
  return recusas.length + ' tentativas recusadas'
})

await etapa('injeção pelo texto vira texto, não comando', async () => {
  const linhas = await comoPapel(ids.admin,
    `update empresa_fiscal set razao_social = $1 where unica returning razao_social`,
    [`Tecnoar'); drop table clientes; --`])
  igual(linhas[0].razao_social, `Tecnoar'); drop table clientes; --`, 'razão social gravada')
  const existe = await um(null, `select to_regclass('public.clientes') is not null`)
  igual(existe, true, 'tabela clientes depois da tentativa')
  return 'guardado como texto, nada executado'
})

await etapa('a virada do ano conta no horário de Brasília', async () => {
  const vespera = await novaOS('2026-12-31 22:30-03')
  const primeiro = await novaOS('2027-01-01 00:10-03')
  for (const os of [vespera, primeiro]) {
    await como(ids.admin,
      `insert into os_produtos (os_id, descricao, quantidade, valor_unitario) values ($1, 'Lona', 1, 100)`, [os])
  }
  const [a, b] = [await lerOS(vespera), await lerOS(primeiro)]
  igual([a.tributos_apurados_em === null, n(b.cbs)], [true, 10.4], 'véspera e primeiro dia')
  const comp = await como(ids.admin,
    `select competencia from debitos_fiscais_mensal where competencia like '2027-01' or competencia like '2026-12'`)
  igual(comp.map((c) => c.competencia), ['2027-01'], 'competência do primeiro dia')
  return '22h30 de 31/12 fica em 2026; 00h10 de 01/01 vai para 2027'
})

await etapa('apuração em massa: 200 itens numa OS, sem recursão e com soma exata', async () => {
  const os = await novaOS('2027-08-01 09:00-03')
  await como(ids.admin,
    `insert into os_produtos (os_id, descricao, quantidade, valor_unitario)
     select $1, 'Peça ' || g, 1, 33.33 from generate_series(1, 200) g`, [os])
  const o = await lerOS(os)
  igual(n(o.total), 6666, 'valor_total com 200 itens')
  igual([n(o.ibs), n(o.cbs), n(o.com_tributos)], [6.67, 693.26, 7365.93], 'tributo da OS grande')
  return { itens: 200, ibs: o.ibs, cbs: o.cbs }
})

/* ───────────────────────────────── alíquota nova e pendências (20261225) */

await etapa('cadastrar a CBS de 2028 apura na hora as OS em aberto do ano', async () => {
  const aberta = await novaOS('2028-05-10 09:00-03')
  const paga = await novaOS('2028-05-11 09:00-03')
  for (const os of [aberta, paga]) {
    await como(ids.admin,
      `insert into os_produtos (os_id, descricao, quantidade, valor_unitario) values ($1, 'Lona', 1, 1000)`, [os])
  }
  await db.query(`update ordens_servico set pago_em = now() where id = $1`, [paga])
  igual([(await lerOS(aberta)).cbs, (await lerOS(paga)).cbs], [null, null], 'antes da alíquota')

  await comoPapel(ids.admin,
    `update tributos_vigencia set cbs = 8.8, cbs_referencia = 8.9,
            fonte = 'Teste: alíquota de 2028 fixada' where vigencia_de = '2028-01-01'`)
  const [a, p] = [await lerOS(aberta), await lerOS(paga)]
  igual([n(a.ibs), n(a.cbs)], [1, 88], 'OS em aberto depois da alíquota')
  igual(p.cbs, null, 'OS paga não muda')
  return 'aberta apurada (CBS 88,00); paga intacta'
})

await etapa('mexer na alíquota de um ano não toca OS paga de outro ano', async () => {
  const antes = await lerOS(os2027)
  await comoPapel(ids.admin, `update tributos_vigencia set cbs = 8.7 where vigencia_de = '2028-01-01'`)
  const depois = await lerOS(os2027)
  igual(n(depois.cbs), n(antes.cbs), 'OS de 2027')
  return 'só o ano mexido é recalculado'
})

await etapa('quem não configura fiscal não muda alíquota para forçar recálculo', async () => {
  const alterou = await comoPapel(ids.atendente,
    `update tributos_vigencia set cbs = 0 where vigencia_de = '2028-01-01' returning id`)
  igual(alterou.length, 0, 'linhas alteradas pelo atendente')
  return 'barrado pela RLS'
})

await etapa('as pendências contam o que falta, para quem tem a permissão', async () => {
  const [r] = await comoPapel(ids.admin, `select fiscal_pendencias() p`)
  const p = r.p
  for (const k of ['clientes_sem_regime', 'produtos_sem_cst', 'servicos_sem_codigo', 'empresa_sem_regime']) {
    if (typeof p[k] !== 'number') throw new Error(`faltou a contagem ${k}`)
  }
  igual(p.empresa_sem_regime, 0, 'empresa sem regime (o admin preencheu antes)')
  try {
    await comoPapel(ids.atendente, `select fiscal_pendencias()`)
    throw new Error('aceitou quem não tem fiscal')
  } catch (e) {
    if (/aceitou/.test(e.message)) throw e
  }
  try {
    await comoPapel(null, `select fiscal_pendencias()`)
    throw new Error('aceitou sem sessão')
  } catch (e) {
    if (/aceitou/.test(e.message)) throw e
  }
  return { clientes_sem_regime: p.clientes_sem_regime, produtos_sem_cst: p.produtos_sem_cst }
})

/* ───────────────────────────────── regime e classificação (20261227) */

const empresa = (campos) => comoPapel(ids.admin, `update empresa_fiscal set ${campos} where unica returning regime`)
const somaItens = async (os) => (await como(null,
  `select sum(base_fiscal)::float8 base, sum(valor_ibs)::float8 ibs, sum(valor_cbs)::float8 cbs from (
     select base_fiscal, valor_ibs, valor_cbs from os_produtos where os_id = $1
     union all select base_fiscal, valor_ibs, valor_cbs from os_servicos where os_id = $1) x`, [os]))[0]
const novaPeca = (codigo, cst, classe) => um(null,
  `insert into produtos (codigo, descricao, cst, classificacao_tributaria) values ($1, $1, $2, $3) returning id`,
  [codigo, cst, classe])
const porPeca = (os, produto, valor) => como(ids.admin,
  `insert into os_produtos (os_id, produto_id, descricao, quantidade, valor_unitario) values ($1, $2, 'Peça', 1, $3)`,
  [os, produto, valor])

await etapa('Simples dentro do DAS, MEI e não contribuinte não destacam', async () => {
  const os = await novaOS('2027-09-10 09:00-03')
  await como(ids.admin,
    `insert into os_produtos (os_id, descricao, quantidade, valor_unitario) values ($1, 'Lona', 1, 1000)`, [os])
  igual(await situacao(os), ['apurado', 1, 104], 'regime regular')
  for (const r of ['simples', 'mei', 'nao_contribuinte']) {
    await empresa(`regime = '${r}'`)
    igual(await situacao(os), ['regime_sem_destaque', null, null], r)
  }
  ids.osRegime = os
  return 'os três sem destaque, com o motivo gravado'
})

await etapa('Simples com IBS e CBS por fora destaca só a partir do semestre da opção', async () => {
  const antes = await novaOS('2027-06-30 22:30-03')
  await como(ids.admin,
    `insert into os_produtos (os_id, descricao, quantidade, valor_unitario) values ($1, 'Lona', 1, 1000)`, [antes])
  await empresa(`regime = 'simples', ibs_cbs_por_fora_desde = '2027-07-01'`)
  igual(await situacao(ids.osRegime), ['apurado', 1, 104], 'setembro')
  igual(await situacao(antes), ['regime_sem_destaque', null, null], '30 de junho à noite')
  return 'junho dentro do DAS, setembro por fora'
})

await etapa('opção por fora só existe no Simples e só começa em janeiro ou julho', async () => {
  for (const c of [`ibs_cbs_por_fora_desde = '2027-03-15'`, `regime = 'regular'`, `regime = 'mei'`, `regime = null`]) {
    let passou = false
    try { await empresa(c); passou = true } catch (e) { if (!/empresa_fiscal_opcao_por_fora/.test(e.message)) throw e }
    if (passou) throw new Error('aceitou ' + c)
  }
  await empresa(`regime = 'regular', ibs_cbs_por_fora_desde = null`)
  return '4 combinações recusadas'
})

await etapa('regime novo não apaga o que foi apurado no regime anterior', async () => {
  const marco = await novaOS('2027-03-20 09:00-03')
  await como(ids.admin,
    `insert into os_produtos (os_id, descricao, quantidade, valor_unitario) values ($1, 'Lona', 1, 1000)`, [marco])
  await empresa(`regime = 'simples', regime_desde = '2027-08-01'`)
  igual(await situacao(marco), ['apurado', 1, 104], 'março, no regime antigo')
  igual(await situacao(ids.osRegime), ['regime_sem_destaque', null, null], 'setembro, no novo')
  await empresa(`regime = 'regular', regime_desde = null`)
  igual(await situacao(ids.osRegime), ['apurado', 1, 104], 'de volta ao regular')
  return 'março preservado'
})

await etapa('classificação com redução de 60% paga 40% da alíquota', async () => {
  const os = await novaOS('2027-10-01 09:00-03')
  const integral = await novaPeca('FISC-INT', '000', '000001')
  ids.reduzida = await novaPeca('FISC-RED', '200', '200999')
  await porPeca(os, integral, 1000)
  igual(await situacao(os), ['apurado', 0, 104], 'só a integral')
  await porPeca(os, ids.reduzida, 1000)
  igual(await situacao(os), ['classificacao_sem_regra', null, null], 'código sem regra')
  await comoPapel(ids.admin,
    `insert into classificacoes_tributarias (codigo, descricao, reducao_ibs, reducao_cbs, fonte)
     values ('200999', 'Redução de teste', 60, 60, 'Teste automático')`)
  const o = await lerOS(os)
  igual([n(o.base), n(o.ibs), n(o.cbs), n(o.com_tributos)], [2000, 1.4, 145.6, 2147], 'com a regra cadastrada')
  ids.osClasse = os
  return 'sem regra não apura; com a regra, 104,00 + 41,60'
})

await etapa('item isento não entra na base nem no tributo', async () => {
  await comoPapel(ids.admin,
    `insert into classificacoes_tributarias (codigo, descricao, reducao_ibs, reducao_cbs, fonte)
     values ('410999', 'Não incidência de teste', 100, 100, 'Teste automático')`)
  await porPeca(ids.osClasse, await novaPeca('FISC-ISE', '410', '410999'), 500)
  const o = await lerOS(ids.osClasse)
  igual([n(o.total), n(o.base), n(o.cbs), n(o.com_tributos)], [2500, 2000, 145.6, 2647], 'OS com item isento')
  return 'total 2.500, base 2.000'
})

await etapa('desconto e acréscimo são rateados, e a soma dos itens fecha com a OS', async () => {
  const os = await novaOS('2027-10-05 09:00-03')
  const integral = await novaPeca('FISC-INT2', '000', '000001')
  for (let i = 1; i <= 37; i++) await porPeca(os, i % 3 ? integral : ids.reduzida, 7.77 * i + 0.01)
  await como(ids.admin,
    `insert into os_servicos (os_id, descricao, quantidade, valor_unitario) values ($1, 'Mão de obra', 1, 333.33)`, [os])
  for (const [d, a] of [[0, 0], [123.45, 0], [0, 77.77], [1000, 0.01]]) {
    await db.query(`update ordens_servico set desconto = $2, acrescimo = $3 where id = $1`, [os, d, a])
    await como(ids.admin, `select recalcular_totais_os($1)`, [os])
    const [o, s] = [await lerOS(os), await somaItens(os)]
    const r = (v) => Math.round(n(v) * 100)
    igual([r(s.base), r(s.ibs), r(s.cbs)], [r(o.base), r(o.ibs), r(o.cbs)], `soma com desconto ${d} e acréscimo ${a}`)
    igual(r(o.base), r(o.total), 'base = total da OS')
  }
  const neg = await um(null,
    `select count(*)::int from os_produtos where os_id = $1 and least(base_fiscal, valor_ibs, valor_cbs) < 0`, [os])
  igual(neg, 0, 'itens com valor negativo')
  return '38 itens, 4 combinações, zero centavo de diferença'
})

await etapa('desconto maior que a OS e OS sem item não quebram o cálculo', async () => {
  const os = await novaOS('2027-10-06 09:00-03')
  await como(ids.admin, `update ordens_servico set acrescimo = 100 where id = $1`, [os])
  await como(ids.admin, `select recalcular_totais_os($1)`, [os])
  igual(await situacao(os), ['apurado', 0, 10.4], 'só acréscimo')
  await como(ids.admin,
    `insert into os_produtos (os_id, descricao, quantidade, valor_unitario) values ($1, 'Lona', 1, 50)`, [os])
  await como(ids.admin, `update ordens_servico set desconto = 9999 where id = $1`, [os])
  await como(ids.admin, `select recalcular_totais_os($1)`, [os])
  const o = await lerOS(os)
  igual([n(o.total), n(o.base), n(o.cbs)], [0, 0, 0], 'total zerado pelo desconto')
  return 'sem divisão por zero'
})

await etapa('mudar a classificação no cadastro refaz a OS em aberto, não a paga', async () => {
  const peca = await novaPeca('FISC-MUDA', '000', '000001')
  const aberta = await novaOS('2027-11-01 09:00-03')
  const paga = await novaOS('2027-11-02 09:00-03')
  for (const os of [aberta, paga]) await porPeca(os, peca, 1000)
  await db.query(`update ordens_servico set pago_em = now() where id = $1`, [paga])
  await db.query(`update produtos set cst = '200', classificacao_tributaria = '200999' where id = $1`, [peca])
  igual([(await situacao(aberta))[2], (await situacao(paga))[2]], [41.6, 104], 'aberta e paga')
  const [c] = await como(null, `select classificacao_tributaria c from os_produtos where os_id = $1`, [paga])
  igual(c.c, '000001', 'classificação guardada na OS paga')
  await comoPapel(ids.admin, `update classificacoes_tributarias set reducao_cbs = 50 where codigo = '200999'`)
  igual([(await situacao(aberta))[2], (await situacao(paga))[2]], [52, 104], 'depois de mudar a regra')
  return 'a paga ficou como foi cobrada'
})

await etapa('OS aberta em dezembro e encerrada em janeiro conta em 2027', async () => {
  const os = await novaOS('2026-12-30 09:00-03')
  await como(ids.admin,
    `insert into os_produtos (os_id, descricao, quantidade, valor_unitario) values ($1, 'Lona', 1, 1000)`, [os])
  igual(await situacao(os), ['sem_aliquota', null, null], 'ainda aberta')
  await db.query(`update ordens_servico set pago_em = '2027-01-04 10:00-03' where id = $1`, [os])
  await db.query(`update ordens_servico set encerrada_em = '2027-01-04 11:00-03' where id = $1`, [os])
  igual(await situacao(os), ['apurado', 1, 104], 'depois de encerrar')
  await db.query(`update ordens_servico set encerrada_em = null where id = $1`, [os])
  igual((await situacao(os))[2], 104, 'reabrir uma paga não apaga o tributo cobrado')
  return 'a data do encerramento vale'
})

await etapa('regra incoerente ou de cálculo próprio é recusada', async () => {
  const ruins = [
    ['000002', 30, 0, 'integral com redução'], ['200001', 0, 0, 'reduzida sem redução'],
    ['410001', 0, 0, 'imune pagando'], ['620001', 0, 0, 'monofásica'], ['510001', 50, 50, 'diferimento'],
    ['200002', 101, 0, 'redução acima de 100'], ['200003', -1, 10, 'redução negativa'], ['20', 10, 10, 'código curto'],
  ]
  for (const [c, i, b, oque] of ruins) {
    let passou = false
    try {
      await comoPapel(ids.admin,
        `insert into classificacoes_tributarias (codigo, descricao, reducao_ibs, reducao_cbs, fonte)
         values ($1, 'Teste', $2, $3, 'Teste automático')`, [c, i, b])
      passou = true
    } catch (e) { if (!/violates check/.test(e.message)) throw e }
    if (passou) throw new Error('aceitou ' + oque)
  }
  let contradiz = false
  try { await novaPeca('FISC-X', '000', '200999'); contradiz = true } catch (e) { if (!/cst_da_classificacao/.test(e.message)) throw e }
  if (contradiz) throw new Error('aceitou CST 000 com cClassTrib 200')
  return ruins.length + 1 + ' recusadas'
})

await etapa('sem permissão fiscal, ninguém lê nem muda as regras, nem forja a situação', async () => {
  for (const uid of [ids.atendente, null]) {
    igual((await comoPapel(uid, `select count(*)::int n from classificacoes_tributarias`))[0].n, 0, 'leitura')
    let entrou = false
    try {
      await comoPapel(uid, `insert into classificacoes_tributarias (codigo, descricao, reducao_ibs, reducao_cbs, fonte)
        values ('200888', 'Invasão', 100, 100, 'ninguém')`)
      entrou = true
    } catch (e) { if (!/row-level security|permission denied/.test(e.message)) throw e }
    if (entrou) throw new Error('inseriu regra sem permissão')
  }
  igual((await comoPapel(ids.atendente,
    `update classificacoes_tributarias set reducao_cbs = 100 returning codigo`)).length, 0, 'regras alteradas')
  await comoPapel(ids.atendente,
    `update ordens_servico set tributos_situacao = 'regime_sem_destaque', tributos_itens_sem_classificacao = 0 where id = $1`,
    [ids.osRegime])
  await comoPapel(ids.atendente,
    `update os_produtos set classificacao_tributaria = '410999' where os_id = $1`, [ids.osRegime])
  igual(await situacao(ids.osRegime), ['apurado', 1, 104], 'OS depois da tentativa')
  const [i] = await como(null, `select classificacao_tributaria c from os_produtos where os_id = $1`, [ids.osRegime])
  igual(i.c, null, 'classificação do item depois da tentativa')
  try {
    await comoPapel(ids.atendente, `select fiscal_situacao_da_empresa('2027-05-01')`)
    throw new Error('aceitou a função interna')
  } catch (e) { if (!/permission denied/.test(e.message)) throw e }
  return 'tudo barrado'
})

await etapa('as pendências apontam a classificação sem regra', async () => {
  await db.query(`update servicos set situacao = situacao`)
  await novaPeca('FISC-ORFA', '200', '200777')
  const [r] = await comoPapel(ids.admin, `select fiscal_pendencias() p`)
  igual(r.p.classificacoes_sem_regra, ['200777'], 'códigos sem regra')
  return '200777'
})

console.log(`\nTUDO CERTO — ${passos} etapas.`)
process.exit(0)
