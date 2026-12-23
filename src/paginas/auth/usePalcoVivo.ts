import { useEffect, type RefObject } from 'react'

/**
 * Palco vivo das telas de acesso: os planos se deslocam em profundidade
 * seguindo o ponteiro. Sem ponteiro fino (celular, tablet) ou com o mouse
 * parado há alguns segundos, o palco passeia sozinho, devagar.
 *
 * Escreve só variáveis CSS — nenhum re-render do React:
 *   --px, --py  posição normalizada (-1 a 1), para a paralaxe
 *   --mx, --my  posição em pixels, para a luz e a malha
 *   --pc        1 com mouse, 0 no toque: o conteúdo só anda com mouse,
 *               porque dedo mirando campo que se mexe é ruim
 *   --cx, --cy  posição relativa ao cartão, para o aro de luz
 *
 * Para quando a aba fica oculta e nem começa se o sistema pede menos
 * movimento: o `theme.css` derruba as animações CSS, mas não alcança um laço
 * de JavaScript. Sem o laço, as variáveis ficam nos valores de reserva do CSS
 * e a tela fica parada e inteira.
 */
export function usePalcoVivo(raiz: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = raiz.current
    if (!el) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const ponteiroFino = window.matchMedia('(hover: hover) and (pointer: fine)').matches
    el.style.setProperty('--pc', ponteiroFino ? '1' : '0')

    let alvoX = 0
    let alvoY = 0
    let x = 0
    let y = 0
    let mx = window.innerWidth * 0.5
    let my = window.innerHeight * 0.42
    let alvoMx = mx
    let alvoMy = my
    let ultimoMovimento = -Infinity
    let quadro = 0

    function mover(e: PointerEvent) {
      if (e.pointerType !== 'mouse') return
      alvoX = (e.clientX / window.innerWidth) * 2 - 1
      alvoY = (e.clientY / window.innerHeight) * 2 - 1
      alvoMx = e.clientX
      alvoMy = e.clientY
      ultimoMovimento = performance.now()
    }

    function passo(t: number) {
      if (!ponteiroFino || t - ultimoMovimento > 4000) {
        alvoX = Math.sin(t / 6800) * 0.55
        alvoY = Math.cos(t / 9100) * 0.45
        alvoMx = window.innerWidth * (0.5 + alvoX * 0.32)
        alvoMy = window.innerHeight * (0.42 + alvoY * 0.28)
      }
      x += (alvoX - x) * 0.06
      y += (alvoY - y) * 0.06
      mx += (alvoMx - mx) * 0.12
      my += (alvoMy - my) * 0.12

      el!.style.setProperty('--px', x.toFixed(4))
      el!.style.setProperty('--py', y.toFixed(4))
      el!.style.setProperty('--mx', `${mx.toFixed(1)}px`)
      el!.style.setProperty('--my', `${my.toFixed(1)}px`)

      const cartao = el!.querySelector<HTMLElement>('.acesso-cartao')
      if (cartao) {
        const r = cartao.getBoundingClientRect()
        cartao.style.setProperty('--cx', `${(mx - r.left).toFixed(1)}px`)
        cartao.style.setProperty('--cy', `${(my - r.top).toFixed(1)}px`)
      }
      quadro = requestAnimationFrame(passo)
    }

    function visibilidade() {
      cancelAnimationFrame(quadro)
      if (!document.hidden) quadro = requestAnimationFrame(passo)
    }

    window.addEventListener('pointermove', mover, { passive: true })
    document.addEventListener('visibilitychange', visibilidade)
    quadro = requestAnimationFrame(passo)

    return () => {
      cancelAnimationFrame(quadro)
      window.removeEventListener('pointermove', mover)
      document.removeEventListener('visibilitychange', visibilidade)
      for (const v of ['--px', '--py', '--mx', '--my', '--pc']) el.style.removeProperty(v)
    }
  }, [raiz])
}
