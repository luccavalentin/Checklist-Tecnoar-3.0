// Confere, no banco reconstruído de produção, se a permissão "financeiro"
// pode sequer ser concedida a alguém que não seja administrador.
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm'
import { andaimeSupabase, lerSql, listarSql } from './_banco.mjs'

const db = new PGlite({ extensions: { pgcrypto, pg_trgm } })
await andaimeSupabase(db)
for (const a of listarSql('supabase/historico-producao')) await db.exec(lerSql('supabase/historico-producao', a))

const r1 = await db.query(`select chave from public.recursos where chave in ('financeiro','indicadores','ordens_servico') order by 1`)
console.log('recursos presentes:', r1.rows.map((x) => x.chave).join(', ') || '(nenhum)')

const r2 = await db.query(`select nome from public.perfis_acesso where nome ilike '%financ%'`)
console.log('perfis com nome financeiro:', r2.rows.map((x) => x.nome).join(', ') || '(nenhum)')

// A FK de perfil_permissoes aponta para recursos.chave?
const r3 = await db.query(`
  select conname, pg_get_constraintdef(oid) as def from pg_constraint
  where conrelid = 'public.perfil_permissoes'::regclass and contype = 'f'`)
console.log('\nFKs de perfil_permissoes:')
for (const c of r3.rows) console.log(' ', c.conname, '→', c.def)

// Tentar conceder a permissão que a tela exige.
const perfil = await db.query(`select id, nome from public.perfis_acesso where nome ilike '%financ%' limit 1`)
if (perfil.rows.length) {
  try {
    await db.query(`insert into public.perfil_permissoes (perfil_id, recurso, acao) values ($1, 'financeiro', 'visualizar')`, [
      perfil.rows[0].id,
    ])
    console.log('\nconceder financeiro/visualizar ao perfil:', 'FUNCIONOU')
  } catch (e) {
    console.log('\nconceder financeiro/visualizar ao perfil: RECUSADO —', e.message)
    console.log('  → quem não é admin nunca tem pode("financeiro", …) verdadeiro.')
  }
}

// O que a tela de permissões oferece vem de `recursos`.
const r4 = await db.query(`select count(*)::int as n from public.recursos`)
console.log(`\nrecursos cadastrados: ${r4.rows[0].n} (a tela de perfis lista a partir daqui)`)
