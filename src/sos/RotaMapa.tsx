import { useEffect, useMemo, useState } from 'react'
import { useQueries } from '@tanstack/react-query'
import L from 'leaflet'
import { Marker, Polyline, useMap, useMapEvents } from 'react-leaflet'
import { calcularRota, type Ponto, type Rota } from './geo'
import { formatarDistancia, formatarEta } from './rotulos'

/* ── caminhos de quem está indo ─────────────────────────────────────────── */

export interface Trajeto {
  id: string
  de: Ponto
  para: Ponto
}

/**
 * O caminho pelas ruas de cada mecânico até o chamado. Posição arredondada
 * (~100 m) na chave: o mecânico andando não pede rota nova a cada leitura do
 * GPS, e enquanto a nova não chega vale a anterior.
 */
export function useRotas(trajetos: Trajeto[]): Array<Trajeto & { rota: Rota }> {
  return useQueries({
    // `combine` guarda o resultado: a lista só muda quando uma rota muda.
    combine: (consultas) => trajetos.flatMap((t, i) => (consultas[i]?.data ? [{ ...t, rota: consultas[i].data }] : [])),
    queries: trajetos.map((t) => ({
      queryKey: ['sos', 'rota', t.id, t.de.lat.toFixed(3), t.de.lng.toFixed(3), t.para.lat.toFixed(4), t.para.lng.toFixed(4)],
      queryFn: () => calcularRota(t.de, t.para),
      staleTime: 60_000,
      placeholderData: (anterior: Rota | undefined) => anterior,
    })),
  })
}

/* ── desenho ────────────────────────────────────────────────────────────── */

const AZUL = '#2b7de9'
const AZUL_BORDA = '#1455ad'
const PASSO_SETA = 96
const MAX_SETAS = 24

export interface RotaMapaProps {
  pontos: Ponto[]
  /** Linha reta de quando o serviço de rotas não respondeu: pontilhada e cinza, para não parecer caminho. */
  estimada?: boolean
  /** Outra rota está em foco: esta recua. */
  apagada?: boolean
  /** Etiqueta sobre o caminho ("12 min", "8,4 km"). */
  tempo?: string
  distancia?: string
}

/**
 * Rota no jeito do Google Maps: azul contínuo com borda, contorno branco que a
 * separa das ruas, setas no sentido da viagem e a etiqueta de tempo no meio.
 */
export function RotaMapa({ pontos, estimada, apagada, tempo, distancia }: RotaMapaProps) {
  const linha = useMemo(() => pontos.map((p) => [p.lat, p.lng] as [number, number]), [pontos])
  if (linha.length < 2) return null
  const comum = { lineCap: 'round', lineJoin: 'round', interactive: false } as const
  return (
    <>
      {estimada ? (
        <Polyline positions={linha} {...comum} pathOptions={{ color: '#5b6b82', weight: 4, opacity: apagada ? 0.35 : 0.85, dashArray: '1 10', ...comum }} />
      ) : (
        <>
          <Polyline positions={linha} pathOptions={{ color: '#ffffff', weight: 12, opacity: apagada ? 0.5 : 0.95, ...comum }} />
          <Polyline positions={linha} pathOptions={{ color: apagada ? '#8fb0db' : AZUL_BORDA, weight: 9, opacity: 1, ...comum }} />
          <Polyline positions={linha} pathOptions={{ color: apagada ? '#b9d0ee' : AZUL, weight: 6.5, opacity: 1, ...comum }} />
          {!apagada && <Setas linha={linha} />}
        </>
      )}
      {tempo && !apagada && <Etiqueta linha={linha} tempo={tempo} distancia={distancia} estimada={estimada} />}
    </>
  )
}

/** Atalho: a rota calculada, já com a etiqueta. */
export function RotaCalculada({ rota, apagada }: { rota: Rota; apagada?: boolean }) {
  return (
    <RotaMapa
      pontos={rota.pontos}
      estimada={!rota.real}
      apagada={apagada}
      tempo={formatarEta(rota.duracaoMin)}
      distancia={formatarDistancia(rota.distanciaKm)}
    />
  )
}

/** Setas no sentido da viagem, a cada ~100 px de tela, só no trecho à vista. */
function Setas({ linha }: { linha: Array<[number, number]> }) {
  const mapa = useMap()
  const [vez, setVez] = useState(0)
  useMapEvents({ moveend: () => setVez((v) => v + 1), zoomend: () => setVez((v) => v + 1) })
  const setas = useMemo(() => {
    const z = mapa.getZoom()
    const visivel = mapa.getPixelBounds()
    const px = linha.map((p) => mapa.project(p, z))
    const achadas: Array<{ em: L.LatLng; graus: number }> = []
    let ate = PASSO_SETA / 2
    for (let i = 1; i < px.length && achadas.length < MAX_SETAS; i++) {
      const a = px[i - 1]
      const b = px[i]
      const trecho = a.distanceTo(b)
      if (!trecho) continue
      while (ate <= trecho && achadas.length < MAX_SETAS) {
        const p = L.point(a.x + ((b.x - a.x) * ate) / trecho, a.y + ((b.y - a.y) * ate) / trecho)
        if (visivel?.min && visivel.contains(p)) achadas.push({ em: mapa.unproject(p, z), graus: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI })
        ate += PASSO_SETA
      }
      ate -= trecho
    }
    return achadas
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linha, mapa, vez])
  return (
    <>
      {setas.map((s, i) => (
        <Marker key={i} position={s.em} icon={iconeSeta(Math.round(s.graus / 5) * 5)} interactive={false} keyboard={false} zIndexOffset={-900} />
      ))}
    </>
  )
}

const icones = new Map<number, L.DivIcon>()
function iconeSeta(graus: number): L.DivIcon {
  let icone = icones.get(graus)
  if (!icone) {
    icone = L.divIcon({
      className: 'rota-seta',
      iconSize: [10, 10],
      html: `<svg viewBox="0 0 10 10" style="transform:rotate(${graus}deg)"><path d="M3 1.6 6.6 5 3 8.4" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    })
    icones.set(graus, icone)
  }
  return icone
}

/** Tempo e distância no meio do caminho. */
function Etiqueta({ linha, tempo, distancia, estimada }: { linha: Array<[number, number]>; tempo: string; distancia?: string; estimada?: boolean }) {
  const meio = useMemo(() => {
    const p = linha.map((x) => L.CRS.EPSG3857.project(L.latLng(x)))
    const total = p.reduce((s, x, i) => (i ? s + x.distanceTo(p[i - 1]) : 0), 0)
    let resta = total / 2
    for (let i = 1; i < p.length; i++) {
      const d = p[i].distanceTo(p[i - 1])
      if (d >= resta && d > 0) {
        const f = resta / d
        return L.CRS.EPSG3857.unproject(L.point(p[i - 1].x + (p[i].x - p[i - 1].x) * f, p[i - 1].y + (p[i].y - p[i - 1].y) * f))
      }
      resta -= d
    }
    return L.latLng(linha[0])
  }, [linha])
  // Em pé ou deitado, na tela? Decide o lado; curto demais, só o tempo.
  const mapa = useMap()
  const [zoom, setZoom] = useState(mapa.getZoom())
  useMapEvents({ zoomend: () => setZoom(mapa.getZoom()) })
  const { emPe, curto } = useMemo(() => {
    const a = mapa.project(linha[0], zoom)
    const b = mapa.project(linha[linha.length - 1], zoom)
    return { emPe: Math.abs(b.y - a.y) > Math.abs(b.x - a.x) * 0.8, curto: a.distanceTo(b) < 110 }
  }, [linha, mapa, zoom])
  const icone = useMemo(
    () =>
      L.divIcon({
        className: 'rota-etiqueta-casa',
        iconSize: [0, 0],
        html:
          `<div class="rota-etiqueta${emPe ? ' ao-lado' : ''}"><strong>${estimada ? '~' : ''}${tempo}</strong>` +
          `${distancia && !curto ? `<span>${distancia}${estimada ? ' em linha reta' : ''}</span>` : ''}</div>`,
      }),
    [tempo, distancia, estimada, emPe, curto],
  )
  return <Marker position={meio} icon={icone} interactive={false} keyboard={false} zIndexOffset={600} />
}

/* ── a base da oficina ──────────────────────────────────────────────────── */

const ICONE_BASE = L.divIcon({
  className: 'pino-base-casa',
  iconSize: [34, 34],
  iconAnchor: [17, 17],
  html:
    '<div class="pino-base"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21V9l9-5 9 5v12M8 21v-8h8v8M8 17h8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></div>',
})

/** Onde fica a oficina: a referência fixa de quem olha o mapa. */
export function PinoBase({ ponto, nome }: { ponto: Ponto; nome: string }) {
  const mapa = useMap()
  const [perto, setPerto] = useState(mapa.getZoom() >= 9)
  useMapEvents({ zoomend: () => setPerto(mapa.getZoom() >= 9) })
  useEffect(() => setPerto(mapa.getZoom() >= 9), [mapa])
  return (
    <Marker position={[ponto.lat, ponto.lng]} icon={ICONE_BASE} title={nome} alt={nome} keyboard={false} zIndexOffset={-500} opacity={perto ? 1 : 0.85} />
  )
}
