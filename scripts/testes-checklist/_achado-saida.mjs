// `registrar_saida_patio` com a OS ligada a uma entrada do pátio — o fluxo
// normal da recepção. A suspeita: `where id = v_os.entrada_id and saida_em is
// null` referencia `saida_em` sem qualificar, e `saida_em` é também nome de
// coluna de retorno da função.
import { fazerComo, fazerUm, montarBanco } from './_banco.mjs'

const { db } = await montarBanco()
const como = fazerComo(db)
const um = fazerUm(como)

const admin = '00000000-0000-0000-0000-0000000000a1'
await db.query(`insert into auth.users (id, email) values ($1, 'a@t.test')`, [admin])
await db.query(
  `insert into usuarios (id, nome_completo, email, situacao, is_admin) values ($1, 'Admin', 'a@t.test', 'ativo', true)
   on conflict (id) do update set situacao = 'ativo', is_admin = true`,
  [admin],
)

const cliente = (await db.query(
  `insert into clientes (tipo_pessoa, nome_razao) values ('juridica', 'Frota Saída') returning id`,
)).rows[0]
const veiculo = (await db.query(
  `insert into veiculos (placa, descricao, cliente_id, tipo, km_atual) values ('SAI1A11', 'Scania', $1, 'cavalo', 50000) returning id`,
  [cliente.id],
)).rows[0]
const servico = (await db.query(
  `insert into servicos (codigo, descricao, valor_padrao) values ('S1', 'Serviço', 100) returning id`,
)).rows[0]

async function cenario(rotulo, comEntrada) {
  const entrada = comEntrada
    ? (await db.query(
        `insert into entradas_patio (cliente_id, veiculo_id, km, recebido_por) values ($1, $2, 50100, $3) returning id`,
        [cliente.id, veiculo.id, admin],
      )).rows[0]
    : null

  const os = (await db.query(
    `insert into ordens_servico (cliente_id, veiculo_id, entrada_id, km, aberta_por) values ($1, $2, $3, 50100, $4) returning id`,
    [cliente.id, veiculo.id, entrada?.id ?? null, admin],
  )).rows[0]
  await db.query(
    `insert into os_servicos (os_id, servico_id, descricao, quantidade, valor_unitario, aprovacao)
     values ($1, $2, 'Serviço', 1, 100, 'aprovado')`,
    [os.id, servico.id],
  )

  try {
    const r = await como(admin, `select * from registrar_saida_patio($1, 'pix', 100, false, null, null, 30, null, null)`, [os.id])
    const ent = comEntrada
      ? await um(null, `select situacao from entradas_patio where id = $1`, [entrada.id])
      : '(sem entrada)'
    console.log('✔', rotulo, JSON.stringify({ recibo: r[0].recibo, entrada: ent }))
  } catch (e) {
    console.log('✘', rotulo, '→', e.message)
  }
}

await cenario('OS sem entrada do pátio (avulsa)', false)
await cenario('OS ligada a uma entrada do pátio (fluxo da recepção)', true)
