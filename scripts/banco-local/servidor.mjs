// Supabase de mentira, com banco de verdade.
//
// Sobe o banco da Tecnoar em memória (histórico de produção + migrações
// pendentes, o mesmo de scripts/testes-checklist) e responde nos endereços que
// o supabase-js chama: login, /rest/v1 e /rest/v1/rpc. A RLS vale: cada pedido
// roda no papel `authenticated` com o usuário da sessão.
//
// Serve para ver as telas funcionando, inclusive com migração que ainda não foi
// para produção, sem encostar no banco do cliente. NADA aqui sai do computador.
//
// O Storage guarda os arquivos na memória, com as políticas de verdade. As
// funções do atendimento rodam de fato, no Deno, contra um WhatsApp e uma IA de
// mentira (falsos.mjs). Não imita: tempo real e as funções de Omie, placa e
// push, que respondem 404.
import { spawn } from 'node:child_process'
import http from 'node:http'
import { fileURLToPath } from 'node:url'
import { criarFalsos } from './falsos.mjs'
import { montarBanco } from '../testes-checklist/_banco.mjs'

const lit = (v) => (v === null || v === undefined ? 'null' : `'${String(v).replaceAll("'", "''")}'`)
const nome = (v) => {
  if (!/^[a-zA-Z_][\w]*$/.test(v)) throw Object.assign(new Error(`nome inválido: ${v}`), { status: 400 })
  return `"${v}"`
}
const listaPg = (v) => `{${v.map((x) => (x === null ? 'null' : `"${String(x).replace(/(["\\])/g, '\\$1')}"`)).join(',')}}`
const comoTexto = (v, tipo) =>
  v === null || v === undefined ? null : /^jsonb?$/.test(tipo) ? JSON.stringify(v) : Array.isArray(v) ? listaPg(v) : v

/** Separa por vírgula fora de parênteses e aspas. */
function separar(s) {
  const partes = []
  let nivel = 0
  let aspas = false
  let atual = ''
  for (const c of s) {
    if (c === '"') aspas = !aspas
    if (!aspas && c === '(') nivel++
    if (!aspas && c === ')') nivel--
    if (c === ',' && !nivel && !aspas) {
      partes.push(atual)
      atual = ''
    } else atual += c
  }
  return atual.trim() ? [...partes, atual] : partes
}

/* ─────────────────────────────────────────────── tradução PostgREST → SQL */

const coluna = (alias, c) => {
  const [base, ...resto] = c.split(/(->>?)/)
  let sql = `${alias}.${nome(base)}`
  for (let i = 0; i < resto.length; i += 2) sql += `${resto[i]}${lit(resto[i + 1])}`
  return sql
}

function condicao(alias, col, expr) {
  if (expr.startsWith('not.')) return `not (${condicao(alias, col, expr.slice(4))})`
  const [, op, valor] = expr.match(/^(\w+)(?:\(\w+\))?\.([\s\S]*)$/) ?? []
  const c = coluna(alias, col)
  const simples = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', cs: '@>', cd: '<@', ov: '&&' }
  if (simples[op]) return `${c} ${simples[op]} ${lit(valor)}`
  if (op === 'like' || op === 'ilike') return `${c}::text ${op} ${lit(valor.replaceAll('*', '%'))}`
  if (op === 'is') return `${c} is ${/^(null|true|false|unknown)$/.exec(valor)[0]}`
  if (op === 'in') {
    const itens = separar(valor.slice(1, -1)).map((x) => lit(x.trim().replace(/^"|"$/g, '')))
    return itens.length ? `${c} in (${itens.join(',')})` : 'false'
  }
  throw Object.assign(new Error(`filtro não coberto pelo banco local: ${col}=${expr}`), { status: 400 })
}

function logica(alias, tipo, corpo) {
  const partes = separar(corpo.replace(/^\(|\)$/g, '')).map((p) => {
    const g = p.trim().match(/^(not\.)?(or|and)(\(.*\))$/s)
    if (g) return `${g[1] ? 'not ' : ''}${logica(alias, g[2], g[3])}`
    const i = p.indexOf('.')
    return condicao(alias, p.slice(0, i).trim(), p.slice(i + 1))
  })
  return `(${partes.join(` ${tipo} `)})`
}

const ordenar = (alias, v) =>
  separar(v)
    .map((p) => {
      const [c, ...mod] = p.split('.')
      return `${coluna(alias, c)} ${mod.includes('desc') ? 'desc' : 'asc'}${mod.includes('nullsfirst') ? ' nulls first' : mod.includes('nullslast') ? ' nulls last' : ''}`
    })
    .join(', ')

/** Chave de serviço do ambiente local: só existe neste processo. */
const SERVICO = 'servico-local'

export async function criarServidor({ porta, semear, funcoes = false }) {
  const { db } = await montarBanco()
  // No Supabase a chave de serviço passa por cima da RLS e alcança tudo.
  await db.exec(`alter role service_role bypassrls; grant usage on schema public, storage to service_role;
    grant all on all tables in schema public, storage to service_role; grant all on all sequences in schema public to service_role;
    grant execute on all functions in schema public to service_role;
    grant select, insert, update, delete on storage.objects to authenticated; alter table storage.objects enable row level security`)
  const usuarios = await semear(db)
  const fks = (
    await db.query(`select c.conname, c.conrelid::regclass::text de, c.confrelid::regclass::text para, a.attname col, f.attname alvo,
      exists (select 1 from pg_constraint u where u.conrelid = c.conrelid and u.contype in ('p', 'u') and u.conkey = array[a.attnum]) unica
      from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      join pg_attribute f on f.attrelid = c.confrelid and f.attnum = c.confkey[1]
      where c.contype = 'f' and c.connamespace = 'public'::regnamespace and array_length(c.conkey, 1) = 1`)
  ).rows

  let apelido = 0
  /** Monta o `select` de uma tabela com as relações embutidas em JSON. */
  function montar(tabela, select, filtros, extra = '') {
    const a = `t${apelido++}`
    const onde = []
    const saida = separar(select || '*').map((bruto) => {
      const p = bruto.trim()
      const m = p.match(/^(?:(\w+):)?(\w+)((?:!\w+)*)\s*\(([\s\S]*)\)$/)
      if (!m) {
        if (p === '*') return `${a}.*`
        const [, rotulo, col] = p.match(/^(?:(\w+):(?!:))?([^:]+)(?:::\w+)?$/)
        return `${coluna(a, col.trim())} as ${nome(rotulo ?? col.trim().split(/->>?/).pop())}`
      }
      const [, rotulo, alvo, marcas, dentro] = m
      const dicas = marcas.split('!').filter(Boolean)
      const dica = dicas.find((d) => d !== 'inner' && d !== 'left')
      const bate = (f) => !dica || f.conname === dica || f.col === dica
      const ida = fks.find((f) => f.de === tabela && f.para === alvo && bate(f))
      const volta = !ida && fks.find((f) => f.de === alvo && f.para === tabela && bate(f))
      const chave = rotulo ?? alvo
      if (!ida && !volta) return `null::json as ${nome(chave)}`
      const seus = filtros.filter(([k]) => k.startsWith(`${chave}.`)).map(([k, v]) => [k.slice(chave.length + 1), v])
      const sub = montar(alvo, dentro, seus, (b) => (ida ? `${b}.${nome(ida.alvo)} = ${a}.${nome(ida.col)}` : `${b}.${nome(volta.col)} = ${a}.${nome(volta.alvo)}`))
      if (dicas.includes('inner')) onde.push(`exists (${sub.sql})`)
      return ida || volta.unica
        ? `(select row_to_json(x) from (${sub.sql}) x limit 1) as ${nome(chave)}`
        : `(select coalesce(json_agg(x), '[]') from (${sub.sql}) x) as ${nome(chave)}`
    })
    if (extra) onde.push(extra(a))
    let fim = ''
    for (const [k, v] of filtros) {
      if (['select', 'on_conflict', 'columns'].includes(k) || (k.includes('.') && !/^(not\.)?(or|and)$/.test(k))) continue
      if (k === 'order') fim = ` order by ${ordenar(a, v)}${fim}`
      else if (k === 'limit' || k === 'offset') fim += ` ${k} ${Number(v)}`
      else if (/^(not\.)?(or|and)$/.test(k)) onde.push(`${k.startsWith('not.') ? 'not ' : ''}${logica(a, k.replace('not.', ''), v)}`)
      else onde.push(condicao(a, k, v))
    }
    const w = onde.length ? ` where ${onde.join(' and ')}` : ''
    return { a, w, sql: `select ${saida.join(', ')} from public.${nome(tabela)} ${a}${w}${fim}`, contagem: `select count(*)::int n from public.${nome(tabela)} ${a}${w}` }
  }

  async function rest(tx, metodo, tabela, url, corpo, cab) {
    const filtros = [...url.searchParams]
    const select = url.searchParams.get('select') ?? '*'
    const um = /vnd\.pgrst\.object/.test(cab.accept ?? '')
    const prefere = cab.prefer ?? ''
    let linhas
    let total
    if (metodo === 'GET' || metodo === 'HEAD') {
      const q = montar(tabela, select, filtros)
      if (/count=/.test(prefere)) total = (await tx.query(q.contagem)).rows[0].n
      linhas = metodo === 'HEAD' ? [] : (await tx.query(`select coalesce(json_agg(x), '[]') j from (${q.sql}) x`)).rows[0].j
    } else {
      const tipos = Object.fromEntries((await tx.query(`select attname, format_type(atttypid, atttypmod) t from pg_attribute where attrelid = 'public.${nome(tabela)}'::regclass and attnum > 0`)).rows.map((r) => [r.attname, r.t]))
      const valor = (c, v) => (v === undefined ? 'default' : `${lit(comoTexto(v, tipos[c]))}::${tipos[c] ?? 'text'}`)
      let sql
      if (metodo === 'POST') {
        const itens = Array.isArray(corpo) ? corpo : [corpo]
        const cols = [...new Set(itens.flatMap(Object.keys))]
        sql = `insert into public.${nome(tabela)} ${cols.length ? `(${cols.map(nome).join(',')}) values ${itens.map((i) => `(${cols.map((c) => valor(c, i[c])).join(',')})`).join(',')}` : 'default values'}`
        const conflito = url.searchParams.get('on_conflict')
        if (/resolution=/.test(prefere)) {
          const alvo = conflito ? `(${conflito.split(',').map(nome).join(',')})` : '(id)'
          sql += /merge/.test(prefere) ? ` on conflict ${alvo} do update set ${cols.map((c) => `${nome(c)} = excluded.${nome(c)}`).join(',')}` : ' on conflict do nothing'
        }
      } else {
        const { a, w } = montar(tabela, '*', filtros.filter(([k]) => !['order', 'limit'].includes(k)))
        sql = metodo === 'PATCH'
          ? `update public.${nome(tabela)} ${a} set ${Object.entries(corpo).map(([c, v]) => `${nome(c)} = ${valor(c, v)}`).join(', ')}${w}`
          : `delete from public.${nome(tabela)} ${a}${w}`
      }
      if (!/return=representation/.test(prefere)) {
        await tx.query(sql)
        return { status: metodo === 'POST' ? 201 : 204 }
      }
      const voltaram = (await tx.query(`${sql} returning *`)).rows
      // Relê pelo id para devolver as relações pedidas no `select`.
      const ids = voltaram.map((l) => l.id).filter(Boolean)
      linhas = metodo === 'DELETE' || !ids.length ? voltaram : (await tx.query(`select coalesce(json_agg(x), '[]') j from (${montar(tabela, select, [['id', `in.(${ids.join(',')})`]]).sql}) x`)).rows[0].j
    }
    if (um) {
      if (linhas.length !== 1) throw Object.assign(new Error('JSON object requested, multiple (or no) rows returned'), { status: 406, code: 'PGRST116', details: `The result contains ${linhas.length} rows` })
      return { status: 200, json: linhas[0] }
    }
    return { status: 200, json: linhas, cab: { 'content-range': `${linhas.length ? `0-${linhas.length - 1}` : '*'}/${total ?? '*'}` } }
  }

  async function rpc(tx, funcao, args) {
    const f = (
      await tx.query(`select p.proretset, t.typtype, t.typname, p.proargnames nomes, p.proallargtypes is not null tem_saida,
          (select json_agg(format_type(x, null)) from unnest(p.proargtypes) x) tipos
        from pg_proc p join pg_type t on t.oid = p.prorettype where p.pronamespace = 'public'::regnamespace and p.proname = ${lit(funcao)}`)
    ).rows.find((x) => Object.keys(args).every((k) => (x.nomes ?? []).slice(0, x.tipos?.length ?? 0).includes(k)))
    if (!f) throw Object.assign(new Error(`Could not find the function public.${funcao}`), { status: 404, code: 'PGRST202' })
    const lista = Object.entries(args).map(([k, v]) => {
      const tipo = f.tipos[f.nomes.indexOf(k)]
      return `${nome(k)} => ${lit(comoTexto(v, tipo))}::${tipo}`
    })
    const chamada = `public.${nome(funcao)}(${lista.join(', ')})`
    if (f.typname === 'void') {
      await tx.query(`select ${chamada}`)
      return { status: 204 }
    }
    const tabela = f.typtype === 'c' || f.typname === 'record'
    if (!tabela && !f.proretset) return { status: 200, json: (await tx.query(`select to_json(${chamada}) j`)).rows[0].j }
    const linhas = (await tx.query(`select coalesce(json_agg(${tabela ? 'x' : 'x.v'}), '[]') j from ${chamada} ${tabela ? 'x' : 'x(v)'}`)).rows[0].j
    return { status: 200, json: f.proretset ? linhas : (linhas[0] ?? null) }
  }

  /* ──────────────────────────────────────────────────────────── sessão */

  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
  function sessao(u) {
    const exp = Math.floor(Date.now() / 1000) + 86_400
    const user = { id: u.id, email: u.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() }
    return {
      access_token: `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: u.id, role: 'authenticated', email: u.email, exp })}.local`,
      refresh_token: u.id, token_type: 'bearer', expires_in: 86_400, expires_at: exp, user,
    }
  }
  const quem = (cab) => {
    try {
      return JSON.parse(Buffer.from((cab.authorization ?? '').split('.')[1], 'base64url')).sub ?? null
    } catch {
      return null
    }
  }

  /* ────────────────────────────────────────────────── arquivos e funções */

  const arquivos = new Map()
  const naSessao = (req, fazer) =>
    db.transaction(async (tx) => {
      const uid = quem(req.headers)
      const servico = req.headers.authorization === `Bearer ${SERVICO}`
      await tx.query(`select set_config('request.jwt.claim.sub', ${lit(uid ?? '')}, true)`)
      await tx.exec(`set local role ${servico ? 'service_role' : uid ? 'authenticated' : 'anon'}`)
      return fazer(tx, uid)
    })
  const naoAchou = { status: 400, json: { statusCode: '404', error: 'not_found', message: 'Object not found' } }

  async function storage(req, url, bruto) {
    const partes = decodeURIComponent(url.pathname.replace('/storage/v1/object/', '')).split('/')
    if (partes[0] === 'sign' && req.method === 'GET') {
      const a = arquivos.get(partes.slice(1).join('/'))
      return a && url.searchParams.get('token') === 'local' ? { status: 200, bytes: a.bytes, cab: { 'content-type': a.mime } } : naoAchou
    }
    const assinar = partes[0] === 'sign'
    const [balde, ...resto] = assinar || partes[0] === 'authenticated' ? partes.slice(1) : partes
    const caminho = resto.join('/')
    const existe = (tx, c) => tx.query(`select 1 from storage.objects where bucket_id = ${lit(balde)} and name = ${lit(c)}`).then((r) => r.rows.length > 0)
    const endereco = (c) => `/object/sign/${balde}/${encodeURI(c)}?token=local`
    if (assinar) {
      const { paths } = JSON.parse(bruto.toString() || '{}')
      return naSessao(req, async (tx) => {
        if (!paths) return (await existe(tx, caminho)) ? { status: 200, json: { signedURL: endereco(caminho) } } : naoAchou
        const saida = []
        for (const c of paths) saida.push((await existe(tx, c)) ? { path: c, signedURL: endereco(c), error: null } : { path: c, signedURL: null, error: 'Either the object does not exist or you do not have access to it' })
        return { status: 200, json: saida }
      })
    }
    if (req.method === 'GET')
      return naSessao(req, async (tx) => {
        const a = (await existe(tx, caminho)) && arquivos.get(`${balde}/${caminho}`)
        return a ? { status: 200, bytes: a.bytes, cab: { 'content-type': a.mime } } : naoAchou
      })
    if (req.method === 'DELETE') {
      const { prefixes } = JSON.parse(bruto.toString())
      return naSessao(req, async (tx) => {
        const r = await tx.query(`delete from storage.objects where bucket_id = ${lit(balde)} and name = any(${lit(listaPg(prefixes))}::text[]) returning name`)
        for (const { name } of r.rows) arquivos.delete(`${balde}/${name}`)
        return { status: 200, json: r.rows }
      })
    }
    let bytes = bruto
    let mime = req.headers['content-type'] ?? 'application/octet-stream'
    if (/multipart/.test(mime)) {
      const arquivo = [...(await new Response(bruto, { headers: { 'content-type': mime } }).formData()).values()].find((v) => typeof v !== 'string')
      bytes = Buffer.from(await arquivo.arrayBuffer())
      mime = arquivo.type
    }
    const limite = (await db.query(`select file_size_limit l, allowed_mime_types m from storage.buckets where id = ${lit(balde)}`)).rows[0]
    if (limite?.l && bytes.length > Number(limite.l)) return { status: 400, json: { statusCode: '413', message: 'The object exceeded the maximum allowed size' } }
    if (limite?.m && !limite.m.includes(mime.split(';')[0])) return { status: 400, json: { statusCode: '415', message: `mime type ${mime} is not supported` } }
    return naSessao(req, async (tx) => {
      await tx.query(`insert into storage.objects (bucket_id, name, owner) values (${lit(balde)}, ${lit(caminho)}, ${lit(quem(req.headers))})`)
      arquivos.set(`${balde}/${caminho}`, { bytes, mime })
      return { status: 200, json: { Id: caminho, path: caminho, Key: `${balde}/${caminho}` } }
    })
  }

  const falso = criarFalsos()
  const PORTA_FUNCOES = porta + 1
  if (funcoes) {
    // Deno por fora do projeto: `DENO` aponta o executável; sem ele, o npx baixa.
    const args = ['run', '-A', '--no-lock', '--node-modules-dir=none', fileURLToPath(new URL('./funcoes.ts', import.meta.url)), String(PORTA_FUNCOES), `http://127.0.0.1:${porta}`]
    const [cmd, antes] = process.env.DENO ? [process.env.DENO, []] : ['npx', ['--yes', 'deno']]
    const deno = spawn(cmd, [...antes, ...args.map((a) => (process.env.DENO ? a : `"${a}"`))], {
      shell: !process.env.DENO, stdio: ['pipe', 'pipe', 'inherit'],
      env: { ...process.env, SUPABASE_URL: `http://127.0.0.1:${porta}`, SUPABASE_ANON_KEY: 'local', SUPABASE_SERVICE_ROLE_KEY: SERVICO },
    })
    process.on('exit', () => deno.kill())
    await new Promise((ok, erro) => {
      deno.stdout.on('data', (d) => (String(d).includes('funções prontas') ? ok() : process.stdout.write(d)))
      deno.on('exit', (c) => erro(new Error(`As funções não subiram (código ${c}).`)))
    })
  }
  async function chamarFuncao(req, url, bruto) {
    const r = await fetch(`http://127.0.0.1:${PORTA_FUNCOES}${url.pathname.replace('/functions/v1', '')}${url.search}`, {
      method: req.method,
      headers: Object.fromEntries(['authorization', 'apikey', 'content-type'].filter((h) => req.headers[h]).map((h) => [h, req.headers[h]])),
      body: ['GET', 'HEAD'].includes(req.method) ? undefined : bruto,
    })
    return { status: r.status, bytes: Buffer.from(await r.arrayBuffer()), cab: { 'content-type': r.headers.get('content-type') ?? 'text/plain' } }
  }

  async function atender(req, url, corpo, bruto) {
    if (url.pathname.startsWith('/_falso/')) return falso(req.method, url, corpo, req.headers)
    if (url.pathname.startsWith('/storage/v1/object/')) return storage(req, url, bruto)
    if (funcoes && url.pathname.startsWith('/functions/v1/atendimento-')) return chamarFuncao(req, url, bruto)
    const uid = quem(req.headers)
    if (url.pathname === '/auth/v1/token') {
      const u = usuarios.find((x) => (url.searchParams.get('grant_type') === 'password' ? x.email === corpo.email && x.senha === corpo.password : x.id === corpo.refresh_token))
      return u ? { status: 200, json: sessao(u) } : { status: 400, json: { code: 'invalid_credentials', message: 'Invalid login credentials' } }
    }
    if (url.pathname === '/auth/v1/user') {
      const u = usuarios.find((x) => x.id === uid)
      return u ? { status: 200, json: sessao(u).user } : { status: 401, json: { message: 'sem sessão' } }
    }
    if (url.pathname === '/auth/v1/logout') return { status: 204 }
    const alvo = url.pathname.match(/^\/rest\/v1\/(rpc\/)?(\w+)$/)
    if (!alvo) return { status: 404, json: { message: 'Este recurso não existe no banco local.' } }
    return naSessao(req, (tx) =>
      alvo[1] ? rpc(tx, alvo[2], corpo ?? Object.fromEntries(url.searchParams)) : rest(tx, req.method, alvo[2], url, corpo, req.headers),
    )
  }

  const servidor = http.createServer((req, res) => {
    const cors = {
      'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization',
      'access-control-allow-methods': '*', 'access-control-expose-headers': '*',
    }
    if (req.method === 'OPTIONS') return res.writeHead(204, cors).end()
    const pedacos = []
    req.on('data', (d) => pedacos.push(d))
    req.on('end', async () => {
      const url = new URL(req.url, 'http://local')
      try {
        const bytes = Buffer.concat(pedacos)
        const bruto = /json/.test(req.headers['content-type'] ?? '') ? bytes.toString() : ''
        const r = await atender(req, url, bruto ? JSON.parse(bruto) : bytes.length ? {} : undefined, bytes)
        res.writeHead(r.status, { ...cors, 'content-type': 'application/json', ...r.cab })
        res.end(r.bytes ? r.bytes : r.json === undefined || req.method === 'HEAD' ? undefined : JSON.stringify(r.json))
      } catch (e) {
        const status = e.status ?? (e.code === '42501' ? 403 : 400)
        if (status !== 406) console.error(`${req.method} ${decodeURIComponent(req.url)}\n   → ${e.message}`)
        res.writeHead(status, { ...cors, 'content-type': 'application/json' })
        res.end(JSON.stringify({ code: e.code ?? '', message: e.message, details: e.details ?? null, hint: e.hint ?? null }))
      }
    })
  })
  await new Promise((ok, erro) => servidor.once('error', erro).listen(porta, '127.0.0.1', ok))
  return { db, usuarios, servidor }
}
