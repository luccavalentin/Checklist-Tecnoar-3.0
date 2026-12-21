import { chromium } from 'playwright'
import { BASE, configurar } from './mock-sos.mjs'

const b = await chromium.launch()
const c = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', deviceScaleFactor: Number(process.env.DSF || 1), isMobile: process.env.MOVEL === '1', hasTouch: process.env.MOVEL === '1' })
await configurar(c, process.env.PERSONA || 'cliente', 'escuro')
const p = await c.newPage()
p.on('pageerror', (e) => console.log('ERRO JS:', e.message))
p.on('console', (m) => {
  if (m.type() === 'error') console.log('CONSOLE:', m.text().slice(0, 300))
})
await p.goto(BASE + (process.env.ROTA || '/veiculos'), { waitUntil: 'networkidle' }).catch((e) => console.log('NAV:', e.message))
await p.waitForTimeout(1500)
const medidas = await p.evaluate(() => {
  const r = (sel) => {
    const e = document.querySelector(sel)
    if (!e) return sel + ': ausente'
    const b = e.getBoundingClientRect()
    const s = getComputedStyle(e)
    return sel + ' x' + Math.round(b.x) + ' y' + Math.round(b.y) + ' ' + Math.round(b.width) + 'x' + Math.round(b.height) + ' op:' + s.opacity + ' vis:' + s.visibility + ' disp:' + s.display
  }
  return [r('.vei'), r('.vei-topo'), r('.vei-titulo'), r('.vei-conteudo'), r('.cli-coluna'), r('.cli-palco')].join(' | ')
})
console.log(medidas)
await p.screenshot({ path: process.env.SAIDA + '/erro-veic.png' })
await b.close()
