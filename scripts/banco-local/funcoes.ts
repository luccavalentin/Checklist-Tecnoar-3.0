// Roda as funções do atendimento do jeito que o Supabase roda (Deno), num
// processo só, para o ambiente local. O código é o mesmo que vai para produção;
// só mudam três coisas em volta dele:
//   · `Deno.serve` é interceptado, para as quatro dividirem uma porta;
//   · chamadas aos provedores de IA vão para o de mentira (falsos.mjs);
//   · as esperas longas (rajada, digitação) passam dez vezes mais rápido.
const [PORTA, API] = Deno.args
type Tratador = (req: Request) => Response | Promise<Response>

const buscar = globalThis.fetch
const EXTERNOS = /^https:\/\/(api\.anthropic\.com|api\.openai\.com|generativelanguage\.googleapis\.com|graph\.facebook\.com)/
globalThis.fetch = ((alvo: RequestInfo | URL, opcoes?: RequestInit) => {
  const url = alvo instanceof Request ? alvo.url : String(alvo)
  const externo = url.match(EXTERNOS)
  if (externo) return buscar(`${API}/_falso/ia/${externo[1]}`, opcoes)
  // Nada daqui pode sair do computador.
  if (!/^(http:\/\/(localhost|127\.0\.0\.1)|data:)/.test(url)) return Promise.reject(new Error(`bloqueado no ambiente local: ${url}`))
  return buscar(alvo, opcoes)
}) as typeof fetch

const esperar = globalThis.setTimeout
// deno-lint-ignore no-explicit-any
globalThis.setTimeout = ((f: any, ms = 0, ...a: any[]) => esperar(f, ms >= 500 && ms < 15_000 ? ms / 10 : ms, ...a)) as typeof setTimeout

// O ambiente local fechou (mesmo que à força): o Deno vai junto.
;(async () => {
  for await (const _ of Deno.stdin.readable);
  Deno.exit()
})()

const tratadores: Record<string, Tratador> = {}
const servir = Deno.serve
for (const nome of ['atendimento-canal', 'atendimento-ia', 'atendimento-mensagens', 'atendimento-webhook']) {
  Object.defineProperty(Deno, 'serve', { value: (t: Tratador) => (tratadores[nome] = t), configurable: true, writable: true })
  await import(`../../supabase/functions/${nome}/index.ts`)
}
servir({ port: Number(PORTA), hostname: '127.0.0.1', onListen: () => console.log('funções prontas') }, (req) => {
  const nome = new URL(req.url).pathname.split('/').filter(Boolean)[0]
  return tratadores[nome]?.(req) ?? new Response('{"erro":"Função não existe no ambiente local."}', { status: 404 })
})
