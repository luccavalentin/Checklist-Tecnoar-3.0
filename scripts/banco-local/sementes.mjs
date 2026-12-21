// Contas e registros de TESTE do ambiente local. Vivem só na memória deste
// processo e somem ao fechar: nada daqui chega ao banco da Tecnoar.
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

export const SENHA = 'teste-local-123'
export const CONTAS = [
  { chave: 'admin', nome: 'Admin Local', admin: true },
  { chave: 'gestao', nome: 'Gestão Local', perfil: 'Gestão' },
  { chave: 'recepcao', nome: 'Recepção Local', perfil: 'Recepção' },
  { chave: 'mecanico', nome: 'Mecânico Local', perfil: 'Operação Mecânica' },
  { chave: 'lider', nome: 'Líder Local', perfil: 'Operação Mecânica' },
].map((c, i) => ({ ...c, id: id(i + 1), email: `${c.chave}@local.test`, senha: SENHA }))

export async function semear(db) {
  const u = Object.fromEntries(CONTAS.map((c) => [c.chave, c.id]))
  for (const c of CONTAS) {
    await db.query('insert into auth.users (id, email) values ($1, $2)', [c.id, c.email])
    await db.query(
      `update usuarios set nome_completo = $2, is_admin = $3, situacao = 'ativo',
         perfil_id = (select id from perfis_acesso where nome = $4) where id = $1`,
      [c.id, c.nome, Boolean(c.admin), c.perfil ?? null],
    )
  }
  const como = async (quem, sql, p = []) => {
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [u[quem]])
    return Object.values((await db.query(sql, p)).rows[0] ?? {})[0]
  }

  // Tarefas da equipe: um caso de cada situação que a tela precisa mostrar.
  const oficina = await como('gestao', `select tarefas_salvar_setor(null, 'Oficina', '#fc6400')`)
  const atendimento = await como('gestao', `select tarefas_salvar_setor(null, 'Atendimento', '#0086c4')`)
  await como('gestao', `select tarefas_salvar_pessoa($1, $2, array[$2]::uuid[])`, [u.lider, oficina])
  await como('gestao', `select tarefas_salvar_pessoa($1, $2)`, [u.mecanico, oficina])
  await como('gestao', `select tarefas_salvar_pessoa($1, $2)`, [u.recepcao, atendimento])
  const criar = (quem, titulo, para, dias, prioridade = 'normal', descricao = null) =>
    como(quem, `select tarefas_criar($1, $2, $3, current_date + $4::int, $5)`, [titulo, descricao, u[para], dias, prioridade])

  await criar('gestao', 'Conferir validade dos extintores', 'mecanico', 3, 'alta', 'São seis: três no pátio, dois no estoque e um na recepção.')
  const cuicas = await criar('recepcao', 'Separar cuícas para o pedido de sexta', 'mecanico', 1)
  await como('mecanico', `select tarefas_mover($1, 'fazendo')`, [cuicas])
  await como('mecanico', `select tarefas_pedir_prorrogacao($1, current_date + 4, 'A entrega do fornecedor atrasou.')`, [cuicas])
  const bancada = await criar('mecanico', 'Organizar a bancada de válvulas', 'mecanico', 2, 'baixa')
  await como('mecanico', `select tarefas_mover($1, 'aguardando')`, [bancada])
  const clientes = await criar('gestao', 'Ligar para clientes sem retorno há 60 dias', 'recepcao', 0, 'urgente')
  await como('gestao', `select tarefas_comentar($1, 'Consegue terminar hoje?', true)`, [clientes])
  const nota = await criar('recepcao', 'Pedir segunda via da nota do compressor', 'gestao', 1)
  await como('gestao', `select tarefas_entregar($1, 'Fornecedor mandou por e-mail, está na pasta de notas.')`, [nota])
  const feita = await criar('lider', 'Trocar lâmpadas do box 3', 'lider', 0)
  await como('lider', 'select tarefas_concluir($1)', [feita])
  await como('gestao', `select tarefas_salvar_rotina(null, 'Drenar o compressor', 'Abrir a válvula de baixo até sair só ar.', $1, 'semanal', '{1,4}', null, null, 'normal', true)`, [u.mecanico])
  await como('gestao', `select tarefas_salvar_rotina(null, 'Renovar o alvará', null, $1, 'anual', '{}', 10, 3, 'alta', true)`, [u.gestao])
  // Atrasada e parada: só dá para simular mexendo na data direto.
  const atrasada = await criar('gestao', 'Devolver molas trocadas ao fornecedor', 'mecanico', 0)
  await db.query(`update tarefas set prazo = current_date - 4, prazo_original = current_date - 4, updated_at = now() - interval '6 days' where id = $1`, [atrasada])

  await db.query(`insert into clientes (tipo_pessoa, nome_razao, documento, celular, municipio, uf) values
    ('juridica', 'Transportes de Teste Ltda', '11222333000181', '11988887777', 'São Paulo', 'SP')`)
  await db.query(`insert into veiculos (placa, descricao, cliente_id, tipo, km_atual)
    select 'TST1A23', 'Cavalo mecânico de teste', id, 'cavalo', 100000 from clientes limit 1`)

  // Socorro: base, dois mecânicos a caminho e um chamado esperando.
  await db.query(`update sos_bases b set latitude = -23.5229, longitude = -46.7095, municipio = 'São Paulo', uf = 'SP', nome = 'Matriz de teste'
    from sos_prestadores p where p.id = b.prestador_id and p.tipo = 'proprio'`)
  const cliente_id = (await db.query('select id from clientes limit 1')).rows[0].id
  const pedir = async (quem, tipo, lat, lng, endereco) =>
    (await como(quem, 'select sos_abrir_chamado($1::jsonb)', [JSON.stringify({ cliente_id, tipo_ocorrencia: tipo, latitude: lat, longitude: lng, endereco })])).id
  for (const [quem, lat, lng] of [['mecanico', -23.5475, -46.6361], ['lider', -23.4995, -46.6251]])
    await como(quem, `select sos_definir_situacao('disponivel', $1::float8, $2::float8)`, [lat, lng])
  const freios = await pedir('admin', 'freios', -23.5876, -46.6576, 'Av. Pedro Álvares Cabral, Vila Mariana')
  await como('mecanico', 'select sos_aceitar($1, -23.5475, -46.6361)', [freios])
  const pneu = await pedir('admin', 'roda_pneu', -23.4356, -46.4731, 'Rod. Hélio Smidt, Guarulhos')
  await como('lider', 'select sos_aceitar($1, -23.4995, -46.6251)', [pneu])
  await pedir('admin', 'parado', -23.5329, -46.7917, 'Av. dos Autonomistas, Osasco')
  return CONTAS
}
