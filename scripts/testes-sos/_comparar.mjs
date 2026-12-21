import { chromium } from 'playwright'
import { BASE, configurar } from './mock-sos.mjs'
const [larg, alt] = (process.env.TAM || '390x844').split('x').map(Number)
const persona = process.env.PERSONA || 'cliente'
const b = await chromium.launch()
for (const tema of ['claro', 'escuro']) {
  const c = await b.newContext({ viewport: { width: larg, height: alt }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'pt-BR', colorScheme: tema === 'escuro' ? 'dark' : 'light' })
  await configurar(c, persona, tema)
  const p = await c.newPage()
  const erros = []
  p.on('pageerror', (e) => erros.push(e.message))
  p.on('console', (m) => { if (m.type() === 'error' && !/tile\.openstreetmap|favicon/.test(m.text())) erros.push(m.text()) })
  await p.goto(BASE + (process.env.ROTA || '/'), { waitUntil: 'networkidle' }).catch(() => {})
  await p.waitForTimeout(1500)
  await p.screenshot({ path: process.env.SAIDA + '/' + persona + (process.env.NOME || '') + '-' + tema + '-' + larg + '.png', fullPage: !!process.env.CHEIA })
  if (erros.length) console.log(tema, erros.slice(0, 5))
  await c.close()
}
await b.close()
