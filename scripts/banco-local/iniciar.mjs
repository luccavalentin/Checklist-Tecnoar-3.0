// Checklist com banco local: `npm run dev:local`.
//
// A URL do Supabase é trocada por variável de ambiente, que o Vite respeita
// acima do arquivo .env. O .env não é alterado por este script.
import { fileURLToPath } from 'node:url'
import { build, createServer, preview } from 'vite'
import { criarServidor } from './servidor.mjs'
import { SENHA, semear } from './sementes.mjs'

const PORTA = Number(process.env.PORTA_LOCAL ?? 5180)
const API = PORTA + 49_210
const { usuarios } = await criarServidor({ porta: API, semear, funcoes: !process.env.APP_LOCAL })
process.env.VITE_SUPABASE_URL = `http://localhost:${API}`
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'local'

// `APP_LOCAL=1` sobe o app SOS (cliente e mecânico) em vez do Checklist.
// `COMPILADO=1` serve a versão compilada: as telas abrem na hora e editar um
// arquivo no meio de um percurso não recarrega a página.
const raiz = fileURLToPath(new URL('../..', import.meta.url))
const base = process.env.APP_LOCAL ? { configFile: `${raiz}/vite.app.config.ts` } : { root: raiz }
const lugar = { port: PORTA, strictPort: true }
let vite
if (process.env.COMPILADO) {
  const pasta = { outDir: `${raiz}/output/banco-local/site-${PORTA}`, emptyOutDir: true }
  await build({ ...base, build: { ...pasta, minify: false, reportCompressedSize: false }, logLevel: 'warn' })
  vite = await preview({ ...base, build: pasta, preview: lugar })
} else {
  vite = await createServer({ ...base, server: lugar })
  await vite.listen()
}
vite.printUrls()
console.log(`Banco local pronto. Entre com qualquer conta, senha ${SENHA}:`)
for (const u of usuarios) console.log(`  ${u.email}`)
