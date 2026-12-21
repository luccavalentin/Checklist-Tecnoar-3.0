// Reconstrói o banco da Tecnoar num PostgreSQL de verdade (PGlite, em memória).
//
// A diferença em relação a scripts/testes-sos/: ali o esqueleto das TABELAS é
// derivado de src/tipos/supabase.ts e só as migrações do SOS são aplicadas de
// verdade. Aqui o banco é construído aplicando o HISTÓRICO DE PRODUÇÃO inteiro,
// na ordem — o mesmo SQL que rodou no banco do cliente. É o que permite testar
// as funções do Checklist (recepção, OS, checklist, pátio, garantias, peças,
// financeiro), que não existem no esqueleto.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm'
import { instrucoes, resumo } from './_statements.mjs'

export const PROJETO = fileURLToPath(new URL('../..', import.meta.url))

/**
 * Extensões que o Supabase tem e o PGlite não. O andaime oferece um substituto
 * para o que o SQL de produção realmente usa:
 *
 *   · pg_net   → net.http_post, que aqui grava em net.chamadas em vez de fazer
 *                uma requisição. É o que permite CONFERIR o que o banco tentou
 *                enviar, em vez de só não quebrar.
 *   · pg_cron  → cron.schedule/unschedule, que registram em cron.job.
 *
 * O `create extension` é neutralizado aqui, e não editando o histórico: o
 * histórico é o SQL que rodou em produção e não deve ser alterado para um teste
 * passar.
 */
const RE_EXTENSAO = /create\s+extension\s+(?:if\s+not\s+exists\s+)?"?(pg_net|pg_cron)"?[^;]*;/gi

function neutralizar(sql) {
  return sql.replace(RE_EXTENSAO, (m) => `/* (teste) ${m.replace(/\s+/g, ' ').replace(/\*\//g, '* /')} */`)
}

/**
 * Arquivos de `migrations/` que NÃO devem ser aplicados sobre o histórico.
 *
 * Isto era deduzido comparando o nome depois do carimbo de data com os de
 * `historico-producao/`, e a dedução errava feio: produção divide
 * `20260912_sos_tecnoar.sql` em oito partes, então o monolito não casava com
 * nada, entrava como "pendente" e era aplicado DEPOIS do histórico —
 * revertendo correções posteriores. Na prática o banco de teste ficava com
 * `sos_eh_mecanico` na versão antiga enquanto produção já tinha a nova, e mais
 * oito funções na mesma situação. Teste que roda num banco diferente do real
 * não prova o que diz provar.
 *
 * A regra não é "já está em produção" — é "aplicar isto REVERTERIA o
 * histórico". Ver o `_leia` do JSON, que explica a diferença e como revalidar.
 */
export function naoAplicar() {
  const p = path.join(PROJETO, 'supabase/historico-producao/JA-APLICADAS.json')
  if (!fs.existsSync(p)) return new Set()
  return new Set(Object.keys(JSON.parse(fs.readFileSync(p, 'utf8')).nao_aplicar ?? {}))
}

export function listarSql(dir, filtro = () => true) {
  return fs
    .readdirSync(path.join(PROJETO, dir))
    .filter((a) => a.endsWith('.sql') && filtro(a))
    .sort()
}

export function lerSql(dir, arquivo) {
  return neutralizar(fs.readFileSync(path.join(PROJETO, dir, arquivo), 'utf8'))
}

/**
 * Andaime do Supabase que o banco espera existir: auth.users e auth.uid(),
 * storage, net.http_post, schema privado, papéis anon/authenticated/service_role
 * e substitutos de pg_cron. Reaproveita scripts/testes-sos/esqueleto.mjs
 * cortando fora as tabelas derivadas dos tipos — aqui quem cria tabela é o
 * histórico de produção.
 */
export async function andaimeSupabase(db) {
  const { gerarEsqueleto } = await import(
    `file:///${path.join(PROJETO, 'scripts/testes-sos/esqueleto.mjs').replaceAll('\\', '/')}`
  )
  const { sql } = gerarEsqueleto(path.join(PROJETO, 'src/tipos/supabase.ts'))
  const corte = sql.indexOf('create type public.')
  if (corte < 0) throw new Error('esqueleto.mjs mudou de formato: não achei onde os enums começam')
  await db.exec(sql.slice(0, corte))

  // O andaime do teste do SOS só precisava de `storage.buckets(id, name,
  // public, file_size_limit)`. O histórico de produção configura buckets com
  // mais colunas do que isso — o Supabase real as tem.
  await db.exec(`
    alter table storage.buckets add column if not exists owner uuid;
    alter table storage.buckets add column if not exists created_at timestamptz default now();
    alter table storage.buckets add column if not exists updated_at timestamptz default now();
    alter table storage.buckets add column if not exists allowed_mime_types text[];
    alter table storage.buckets add column if not exists avif_autodetection boolean default false;
    alter table storage.objects add column if not exists owner uuid;
    alter table storage.objects add column if not exists metadata jsonb;
    alter table storage.objects add column if not exists path_tokens text[];
    alter table storage.objects add column if not exists created_at timestamptz default now();
    alter table storage.objects add column if not exists updated_at timestamptz default now();
    alter table storage.objects add column if not exists last_accessed_at timestamptz;
  `)

  // O histórico publica tabelas no realtime; no PGlite a publicação não existe.
  await db.exec('create publication supabase_realtime;').catch(() => {})

  // Substituto de pg_cron: registra a intenção, para o teste poder conferir o
  // que FOI agendado em vez de só deixar o SQL rodar.
  await db.exec(`
    create schema if not exists cron;
    create table if not exists cron.job (
      jobid bigint generated always as identity primary key,
      jobname text unique, schedule text, command text);
    create or replace function cron.schedule(job_name text, schedule text, command text) returns bigint
      language sql as $f$
        insert into cron.job (jobname, schedule, command) values (job_name, schedule, command)
        on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command
        returning jobid
      $f$;
    create or replace function cron.unschedule(job_name text) returns boolean
      language sql as $f$ delete from cron.job where jobname = job_name returning true $f$;
    -- O pg_cron real também aceita desagendar pelo id, e o histórico usa as duas formas.
    create or replace function cron.unschedule(job_id bigint) returns boolean
      language sql as $f$ delete from cron.job where jobid = job_id returning true $f$;
  `)
}

/**
 * Banco pronto: histórico de produção + migrações pendentes.
 *
 * Em caso de falha, o arquivo é reaplicado instrução por instrução para o erro
 * apontar a linha — um `exec` de 2000 linhas só diz que algo quebrou.
 */
export async function montarBanco({ comPendentes = true, aoAplicar } = {}) {
  const db = new PGlite({ extensions: { pgcrypto, pg_trgm } })
  await andaimeSupabase(db)

  const aplicados = { historico: [], pendentes: [] }

  async function aplicar(origem, dir, arquivo) {
    const sql = lerSql(dir, arquivo)
    try {
      await db.exec(sql)
    } catch (e) {
      let onde = ''
      for (const p of instrucoes(sql)) {
        try {
          await db.exec(p)
        } catch (e2) {
          if (e2.message === e.message) {
            onde = `\n  na instrução: ${resumo(p, 240)}`
            break
          }
        }
      }
      throw new Error(`${origem} ${arquivo}: ${e.message}${onde}`)
    }
    aoAplicar?.(origem, arquivo)
  }

  for (const a of listarSql('supabase/historico-producao')) {
    await aplicar('histórico', 'supabase/historico-producao', a)
    aplicados.historico.push(a)
  }

  if (comPendentes) {
    for (const a of listarSql('supabase/migrations', (n) => !naoAplicar().has(n))) {
      await aplicar('migração', 'supabase/migrations', a)
      aplicados.pendentes.push(a)
    }
  }

  // O Supabase concede acesso de TABELA aos papéis anon/authenticated; quem
  // filtra linha é a RLS. Sem reproduzir isso, um teste no papel
  // `authenticated` morre em "permission denied for table" e nunca chega a
  // exercitar a política — passaria por engano a impressão de isolamento.
  //
  // Vem depois das migrações porque é o histórico que cria as tabelas.
  await db.exec(`
    grant usage on schema public to anon, authenticated, service_role;
    grant select, insert, update, delete on all tables in schema public to authenticated;
    grant select on all tables in schema public to anon;
    grant usage, select on all sequences in schema public to anon, authenticated;
  `)

  return { db, aplicados }
}

/* ── execução como um usuário ────────────────────────────────────────────── */

/** Roda o SQL como `uid` (null = sem sessão, para ver a RLS fechar). */
export function fazerComo(db) {
  return async function como(uid, sql, params = []) {
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? ''])
    return (await db.query(sql, params)).rows
  }
}

/**
 * Roda o SQL como o papel `authenticated`, que é quem a API do Supabase usa.
 *
 * Sem isto a consulta roda como dono das tabelas, e o Postgres IGNORA a RLS
 * para o dono (as tabelas não têm `force row level security`). Um teste de RLS
 * que não troque de papel passa lendo tudo e não prova nada.
 */
export function fazerComoPapel(db, como) {
  return async function comoPapel(uid, sql, params = []) {
    await db.exec('set role authenticated')
    try {
      return await como(uid, sql, params)
    } finally {
      await db.exec('reset role')
    }
  }
}

/** Primeiro valor da primeira linha — o retorno típico de uma RPC. */
export function fazerUm(como) {
  return async function um(uid, sql, params) {
    const linhas = await como(uid, sql, params)
    const v = linhas[0]
    return v ? Object.values(v)[0] : undefined
  }
}
