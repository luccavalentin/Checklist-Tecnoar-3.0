import type { Layer, Map as MapaLeaflet } from 'leaflet'
import type { LayerSpecification, StyleSpecification } from 'maplibre-gl'

/**
 * A base do mapa: ruas de verdade, nas cores que todo mundo conhece do Google
 * Maps (chão claro, água azul, rodovia amarela, rua branca, texto cinza).
 *
 * É VETOR, não imagem: o desenho fica nítido em qualquer zoom e tela, e as
 * cores são nossas. Os dados são do OpenStreetMap, servidos pelo OpenFreeMap
 * (gratuito, sem chave, uso comercial permitido). As imagens do próprio Google
 * só podem ser usadas pela API paga dele.
 *
 * O arquivo é pesado (~1 MB) e só baixa quando um mapa abre.
 */
const ESTILO = import.meta.env.VITE_MAPA_ESTILO ?? 'https://tiles.openfreemap.org/styles/bright'
const CREDITO = '&copy; <a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>'

export type TemaMapa = 'claro' | 'escuro'

interface Paleta {
  chao: string
  cidade: string
  verde: string
  areia: string
  agua: string
  predio: string
  predioBorda: string
  rua: string
  ruaBorda: string
  avenida: string
  avenidaBorda: string
  rodovia: string
  rodoviaBorda: string
  trilho: string
  divisa: string
  texto: string
  textoForte: string
  textoRua: string
  textoAgua: string
  contorno: string
}

const PALETAS: Record<TemaMapa, Paleta> = {
  claro: {
    chao: '#f5f4f1', cidade: '#eeeeeb', verde: '#cfe8cb', areia: '#f3ecd2', agua: '#a6d8f2', predio: '#e6e5e1', predioBorda: '#d9d8d3',
    rua: '#ffffff', ruaBorda: '#d5d9de', avenida: '#fff0bd', avenidaBorda: '#ecd289', rodovia: '#fbd56f', rodoviaBorda: '#e3a63a',
    trilho: '#cfd2d6', divisa: '#b3b8c0',
    texto: '#5b6470', textoForte: '#1f2937', textoRua: '#59626e', textoAgua: '#3c7fa8', contorno: 'rgba(255,255,255,0.92)',
  },
  // O escuro fica para o app do mecânico rodando à noite, com o aparelho no
  // tema escuro. A central é sempre clara.
  escuro: {
    chao: '#17243a', cidade: '#1a2942', verde: '#1b3a3a', areia: '#2a3247', agua: '#0c1829', predio: '#203150', predioBorda: '#2a3d60',
    rua: '#33466a', ruaBorda: '#111c30', avenida: '#475d86', avenidaBorda: '#111c30', rodovia: '#8a7444', rodoviaBorda: '#3b3423',
    trilho: '#2b3b5a', divisa: '#4a5c80',
    texto: '#9fb1cf', textoForte: '#e6edf8', textoRua: '#b4c3dc', textoAgua: '#5b86b0', contorno: 'rgba(14,24,42,0.9)',
  },
}

/** Nome em português quando existe ("Londres"); o padrão do estilo é o inglês. */
const NOME = ['coalesce', ['get', 'name:pt'], ['get', 'name:latin'], ['get', 'name']]

function pintar(l: LayerSpecification, c: Paleta): LayerSpecification | null {
  const id = l.id
  // Comércio e ponto de ônibus competem com o socorro: aqui só interessa a rua.
  if (id.startsWith('poi') || id.includes('hatching') || id.startsWith('cablecar')) return null

  const p = { ...(l.paint as Record<string, unknown> | undefined) }
  const layout = { ...(l.layout as Record<string, unknown> | undefined) }

  if (l.type === 'background') p['background-color'] = c.chao
  else if (id.startsWith('building')) {
    p['fill-color'] = c.predio
    if (id === 'building-top') p['fill-outline-color'] = c.predioBorda
  } else if (l.type === 'fill' && /^water/.test(id)) p['fill-color'] = c.agua
  else if (l.type === 'line' && /^waterway/.test(id)) p['line-color'] = c.agua
  else if (id === 'landcover-wood' || id.startsWith('landcover-grass') || id === 'landuse-cemetery') {
    p['fill-color'] = c.verde
    p['fill-opacity'] = id === 'landcover-wood' ? 0.55 : 0.85
    delete p['fill-outline-color']
  } else if (id === 'landcover-sand') p['fill-color'] = c.areia
  else if (id === 'park') p['fill-color'] = c.verde
  else if (/^aeroway|pier|^highway-area/.test(id)) {
    if (l.type === 'fill') p['fill-color'] = c.cidade
    else p['line-color'] = id.endsWith('casing') ? c.ruaBorda : c.cidade
    delete p['fill-outline-color']
  }
  else if (id.startsWith('landuse')) p['fill-color'] = c.cidade
  else if (l.type === 'line' && /railway/.test(id)) p['line-color'] = c.trilho
  else if (l.type === 'line' && /^boundary/.test(id)) p['line-color'] = c.divisa
  else if (l.type === 'line' && /^(tunnel|highway|bridge)-/.test(id)) {
    const borda = id.endsWith('casing')
    const classe = /motorway|trunk/.test(id) ? 'rodovia' : /primary/.test(id) ? 'avenida' : 'rua'
    p['line-color'] = c[borda ? (`${classe}Borda` as 'ruaBorda') : classe]
  } else if (l.type === 'symbol') {
    const agua = /^water/.test(id)
    const cidade = /^label_(city|town|state|country)/.test(id)
    if (p['text-color'] && !id.includes('shield')) {
      p['text-color'] = agua ? c.textoAgua : cidade ? c.textoForte : id.startsWith('highway') ? c.textoRua : c.texto
      p['text-halo-color'] = c.contorno
      p['text-halo-width'] = 1.6
      delete p['text-halo-blur']
    }
    if (layout['text-field'] && !id.includes('shield')) layout['text-field'] = NOME
  }
  return { ...l, paint: p, layout } as LayerSpecification
}

const estilos = new Map<TemaMapa, Promise<StyleSpecification>>()

function estiloDoTema(tema: TemaMapa): Promise<StyleSpecification> {
  let guardado = estilos.get(tema)
  if (!guardado) {
    guardado = fetch(ESTILO, { signal: AbortSignal.timeout(8_000) }).then(async (r) => {
      if (!r.ok) throw new Error(`Estilo do mapa: HTTP ${r.status}`)
      const estilo = (await r.json()) as StyleSpecification
      return { ...estilo, layers: estilo.layers.flatMap((l) => pintar(l, PALETAS[tema]) ?? []) }
    })
    // Falhou agora (sem sinal)? O próximo mapa tenta de novo.
    guardado.catch(() => estilos.delete(tema))
    estilos.set(tema, guardado)
  }
  return guardado
}

/** Cria a base vetorial. Rejeita quando o aparelho não tem WebGL ou o estilo não chega. */
export async function criarBaseVetorial(tema: TemaMapa): Promise<Layer> {
  const teste = document.createElement('canvas')
  if (!(teste.getContext('webgl2') ?? teste.getContext('webgl'))) throw new Error('Aparelho sem WebGL')
  const [estilo, L] = await Promise.all([
    estiloDoTema(tema),
    import('leaflet').then((m) => m.default),
    import('maplibre-gl/dist/maplibre-gl.css'),
  ])
  await import('@maplibre/maplibre-gl-leaflet')
  return (L as unknown as { maplibreGL: (o: unknown) => Layer }).maplibreGL({ style: estilo, attribution: CREDITO, interactive: false })
}

/**
 * Reserva em imagem para quando o vetor não abre: cinza e sem requinte, mas o
 * chamado continua no lugar certo.
 */
const RESERVA: Record<TemaMapa, string> = {
  claro: import.meta.env.VITE_MAPA_CLARO ??
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
  escuro: import.meta.env.VITE_MAPA_ESCURO ??
    'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
}

/** Espera curta antes da reserva: com o vetor em cache ela nem aparece. */
const ESPERA_RESERVA = 600

/**
 * Põe a base no mapa e devolve como tirar.
 *
 * O vetor pesa e, na primeira abertura ou em rede ruim, leva segundos. Sem nada
 * no lugar ficavam só os pinos num fundo vazio, como se o mapa não existisse.
 * Por isso a reserva em imagem entra primeiro e só sai com o vetor desenhado;
 * se ele nunca chegar, ela fica.
 */
export function montarBase(mapa: MapaLeaflet, tema: TemaMapa): () => void {
  let vivo = true
  let vetor: Layer | null = null
  let reserva: Layer | null = null
  let pronto = false

  const porReserva = async () => {
    const L = (await import('leaflet')).default
    if (!vivo || pronto || reserva) return
    reserva = L.tileLayer(RESERVA[tema], { attribution: '&copy; Esri, OpenStreetMap', maxNativeZoom: tema === 'claro' ? 18 : 16, maxZoom: 19 }).addTo(mapa)
  }
  const espera = setTimeout(() => void porReserva(), ESPERA_RESERVA)

  criarBaseVetorial(tema)
    .then((nova) => {
      if (!vivo) return
      vetor = nova.addTo(mapa)
      const gl = nova as unknown as { getContainer: () => HTMLElement; getMaplibreMap: () => { once: (e: string, f: () => void) => void } }
      // Escondido até desenhar: o fundo liso do vetor cobriria a reserva.
      gl.getContainer().style.opacity = '0'
      gl.getMaplibreMap().once('load', () => {
        if (!vivo) return
        pronto = true
        clearTimeout(espera)
        gl.getContainer().style.opacity = ''
        reserva?.remove()
        reserva = null
      })
    })
    .catch((erro) => {
      console.warn('[mapa] base vetorial indisponível, usando a reserva', erro)
      void porReserva()
    })

  return () => {
    vivo = false
    clearTimeout(espera)
    // O mapa pode já ter sido desmontado junto com a tela.
    for (const camada of [vetor, reserva]) {
      try {
        camada?.remove()
      } catch {
        /* nada a limpar */
      }
    }
  }
}
