// Isola o bug de `garantir_cliente_e_veiculo`: qual combinação de argumentos
// quebra, e qual passa.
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

async function tentar(rotulo, sql, params) {
  try {
    const r = await como(admin, sql, params)
    console.log('✔', rotulo, JSON.stringify(r[0]))
  } catch (e) {
    console.log('✘', rotulo, '→', e.message)
  }
}

console.log('— cliente novo + placa nova (nada existe ainda)')
await tentar(
  'novo/novo',
  `select * from garantir_cliente_e_veiculo(null, 'Frota A', '12345678909', null, 'AAA1A11', 'Volvo', 'cavalo')`,
)

console.log('\n— agora a placa JÁ existe e o cliente é conhecido')
await tentar(
  'placa existente + cliente conhecido (mesmo nome)',
  `select * from garantir_cliente_e_veiculo(null, 'Frota A', '12345678909', null, 'AAA1A11', 'Volvo', 'cavalo')`,
)

console.log('\n— placa existente, cliente passado por id')
const cli = await um(null, `select id from clientes where nome_razao = 'Frota A'`)
await tentar(
  'placa existente + cliente_id explícito',
  `select * from garantir_cliente_e_veiculo($1, null, null, null, 'AAA1A11', null, null)`,
  [cli],
)

console.log('\n— veículo passado por id (caminho em que a tela já sabe o veículo)')
const vei = await um(null, `select id from veiculos where placa_normalizada = 'AAA1A11'`)
await tentar('veiculo_id explícito', `select * from garantir_cliente_e_veiculo($1, null, null, $2, null, null, null)`, [
  cli,
  vei,
])

console.log('\n— placa nova, sem cliente nenhum (veículo órfão)')
await tentar('placa nova sem cliente', `select * from garantir_cliente_e_veiculo(null, null, null, null, 'BBB2B22', null, null)`)

console.log('\n— placa órfã existente + cliente conhecido (o caminho de adoção)')
await tentar(
  'adoção do veículo órfão',
  `select * from garantir_cliente_e_veiculo($1, null, null, null, 'BBB2B22', null, null)`,
  [cli],
)
