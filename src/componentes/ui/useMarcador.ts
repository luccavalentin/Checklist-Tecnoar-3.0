import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react'

/* A partir daqui o caminho é longo demais: o marcador troca de lugar direto. */
const DISTANCIA_MAXIMA = 420

/**
 * Marca o item escolhido com uma peça só, que anda até ele.
 *
 * Trocar de tela ou de aba move a mesma marca do lugar antigo para o novo, e
 * o olho acompanha para onde foi. Se o que mudou foi só o desenho em volta
 * (grupo aberto, letra carregada, janela menor), ela acerta a posição sem
 * animação.
 */
export function useMarcador({
  trilho,
  seletor,
  eixo,
  chave,
}: {
  trilho: RefObject<HTMLElement | null>
  /** Acha o item escolhido dentro do trilho. */
  seletor: string
  eixo: 'x' | 'y'
  /** Muda quando a escolha muda; só então o marcador anda. */
  chave: string
}): RefObject<HTMLSpanElement> {
  const marcador = useRef<HTMLSpanElement>(null)
  const anterior = useRef<{ chave: string; posicao: number } | null>(null)

  const posicionar = useCallback(() => {
    const caixa = trilho.current
    const marca = marcador.current
    if (!caixa || !marca) return
    const item = caixa.querySelector<HTMLElement>(seletor)
    const r = item?.getBoundingClientRect()
    if (!item || !r || r.width === 0) {
      marca.style.opacity = '0'
      anterior.current = null
      return
    }
    const c = caixa.getBoundingClientRect()
    /* O item encolhe ao ser pressionado; offset* ignora isso, o retângulo não. */
    const tamanho = eixo === 'y' ? item.offsetHeight : item.offsetWidth
    const centro =
      eixo === 'y' ? r.top + r.height / 2 - c.top + caixa.scrollTop : r.left + r.width / 2 - c.left + caixa.scrollLeft
    const posicao = Math.round(centro - tamanho / 2)

    const antes = anterior.current
    const anda = antes !== null && antes.chave !== chave && Math.abs(antes.posicao - posicao) <= DISTANCIA_MAXIMA
    /* Mesma escolha, mesmo lugar: deixa terminar o movimento em curso. */
    if (antes && antes.chave === chave && antes.posicao === posicao) return

    marca.style.transitionDuration = anda ? '' : '0ms'
    marca.style.opacity = '1'
    if (eixo === 'y') {
      marca.style.height = `${tamanho}px`
      marca.style.transform = `translateY(${posicao}px)`
    } else {
      /* A marca tem 100px de largura e estica: largura animada trava o celular. */
      marca.style.transform = `translateX(${posicao}px) scaleX(${tamanho / 100})`
    }
    anterior.current = { chave, posicao }
  }, [trilho, seletor, eixo, chave])

  useLayoutEffect(posicionar)

  useEffect(() => {
    const caixa = trilho.current
    if (!caixa) return
    const observador = new ResizeObserver(posicionar)
    observador.observe(caixa)
    for (const filho of caixa.children) if (filho !== marcador.current) observador.observe(filho)
    return () => observador.disconnect()
  }, [trilho, posicionar])

  return marcador
}
