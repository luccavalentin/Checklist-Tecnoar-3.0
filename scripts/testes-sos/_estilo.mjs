import { chromium } from 'playwright'
import { BASE, configurar } from './mock-sos.mjs'
const b = await chromium.launch()
for (const tema of ['claro', 'escuro']) {
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: tema === 'escuro' ? 'dark' : 'light' })
  await configurar(c, 'cliente', tema)
  const p = await c.newPage()
  await p.goto(BASE + '/', { waitUntil: 'networkidle' }).catch(() => {})
  await p.waitForTimeout(1200)
  console.log(tema, await p.evaluate(() => {
    const raiz = document.querySelector(document.documentElement.classList.contains('dark') ? '.ini-escuro' : '.ini-claro')
    const n = raiz.querySelector('.ini-orbe-nucleo')
    const o = raiz.querySelector('.ini-orbe')
    const fab = document.querySelector('.cli-nav .sos-center-fab')
    return { nucleo: getComputedStyle(n).animationName, onda: getComputedStyle(o, '::after').animationName, fab: getComputedStyle(fab).animationName }
  }))
  // alterna o tema pelo botão novo
  await p.locator(tema === 'claro' ? '.ini-claro [aria-label="Usar o modo escuro"]' : '.ini-escuro [aria-label="Usar o modo claro"]').click()
  console.log('  depois do toque, escuro =', await p.evaluate(() => document.documentElement.classList.contains('dark')), await p.evaluate(() => localStorage.getItem('sos.tema')))
  await c.close()
}
await b.close()
