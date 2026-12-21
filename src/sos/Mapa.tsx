import { useEffect, useMemo, useRef, type MutableRefObject, type ReactNode } from 'react'
import { Minus, Plus, Scan } from 'lucide-react'
import { Circle, MapContainer, Marker, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import './mapa.css'
import { montarBase } from './baseMapa'
import type { Ponto } from './geo'
import { RotaMapa } from './RotaMapa'

/**
 * Mapa do SOS Tecnoar — o mesmo no app do cliente, no do mecânico e na central.
 *
 * Base clara com as ruas, no estilo do Google Maps (ver `baseMapa.ts`). Os
 * pinos são HTML (DivIcon) com as cores da marca — nada de pino azul genérico:
 * quem olha precisa distinguir num relance "eu", "o mecânico" e "o chamado". Todo
 * ponto de SOS (o chamado na central, o veículo no app) é o pino com o logo
 * oficial da Tecnoar; a cor do anel diz a etapa.
 */

export type TipoMarcador = 'cliente' | 'mecanico' | 'eu' | 'chamado' | 'mecanico_livre' | 'mecanico_ocupado' | 'mecanico_off'

/**
 * Etapa do SOS, na cor do anel do pino (a mesma da legenda da central):
 * vermelho esperando mecânico, laranja em campo, verde finalizado, cinza
 * encerrado. Sem etapa, o anel fica no laranja da marca.
 */
export type TomPinoSOS = 'espera' | 'campo' | 'fim' | 'encerrado'

export interface MarcadorMapa {
  /**
   * Pino desenhado em vetor, com este ícone (SVG) dentro. É o da central: a cor
   * diz a etapa e o ícone diz o problema, os mesmos do cartão da fila.
   */
  desenho?: string
  /** Mecânico sem a arte 3D dos apps: círculo com as iniciais. */
  vetor?: boolean
  id: string
  ponto: Ponto
  tipo: TipoMarcador
  /** Texto curto no balão (nome, placa, protocolo). */
  rotulo?: string
  /** Emergência: selo "!" vermelho no pino (e anel vermelho, se não houver etapa). */
  critico?: boolean
  /** Etapa do SOS (só nos pinos de chamado/veículo). */
  tom?: TomPinoSOS
  /** Anel pulsando — posição ao vivo ou chamado aguardando. */
  pulsar?: boolean
  /** Precisão do GPS em metros (desenha o círculo de incerteza para "eu"). */
  precisao?: number | null
  /** Letra/ícone dentro do pino do mecânico (iniciais). */
  sigla?: string
  selecionado?: boolean
  /** Marcador ampliado do resumo de localização no app do cliente. */
  premium?: boolean
  aoClicar?: () => void
}

export interface MapaSOSProps {
  marcadores?: MarcadorMapa[]
  rota?: Ponto[] | null
  /** Rota estimada (linha reta) desenhada pontilhada. */
  rotaEstimada?: boolean
  /** Etiqueta sobre a rota: tempo e distância já formatados. */
  rotaTempo?: string
  rotaDistancia?: string
  /** Onde abrir quando não há marcador (a base da oficina, por exemplo). */
  inicio?: { ponto: Ponto; zoom: number } | null
  centro?: Ponto | null
  zoom?: number
  /** Enquadra todos os marcadores sempre que a lista mudar de composição. */
  enquadrar?: boolean
  /** Mantém este ponto no centro (mecânico dirigindo). */
  seguir?: Ponto | null
  tema?: 'claro' | 'escuro'
  /** Modo mira: pino fixo no centro; devolve o centro quando o mapa para. */
  mira?: boolean
  aoMoverMira?: (p: Ponto) => void
  aoClicarMapa?: (p: Ponto) => void
  className?: string
  /** Margem (px) do enquadramento — sobe o conteúdo acima de um painel inferior. */
  margemInferior?: number
  interativo?: boolean
  children?: ReactNode
}

const BRASIL: Ponto = { lat: -15.78, lng: -47.93 }

export function MapaSOS({
  marcadores = [],
  rota,
  rotaEstimada,
  rotaTempo,
  rotaDistancia,
  inicio,
  centro,
  zoom = 13,
  enquadrar = true,
  seguir,
  tema = 'claro',
  mira,
  aoMoverMira,
  aoClicarMapa,
  className,
  margemInferior = 0,
  interativo = true,
  children,
}: MapaSOSProps) {
  const inicial = centro ?? marcadores[0]?.ponto ?? inicio?.ponto ?? BRASIL
  const zoomInicial = centro || marcadores.length ? zoom : (inicio?.zoom ?? 4)

  return (
    <div className={['mapa-sos relative isolate overflow-hidden', tema === 'escuro' && 'mapa-sos-escuro', className].filter(Boolean).join(' ')}>
      <MapContainer
        center={[inicial.lat, inicial.lng]}
        zoom={zoomInicial}
        maxZoom={19}
        zoomControl={false}
        attributionControl
        scrollWheelZoom={interativo}
        dragging={interativo}
        touchZoom={interativo}
        doubleClickZoom={interativo}
        className="size-full"
        preferCanvas
      >
        <Base tema={tema} />
        {rota && <RotaMapa pontos={rota} estimada={rotaEstimada} tempo={rotaTempo} distancia={rotaDistancia} />}
        {marcadores.map((m) => (
          <Marcador key={m.id} m={m} />
        ))}
        <Controlador
          marcadores={marcadores}
          centro={centro}
          zoom={zoom}
          enquadrar={enquadrar}
          seguir={seguir}
          margemInferior={margemInferior}
          mira={mira}
          aoMoverMira={aoMoverMira}
          aoClicarMapa={aoClicarMapa}
        />
        {children}
      </MapContainer>

      {/* Mira do "arraste o mapa até o ponto": o mesmo pino da Tecnoar dos
          chamados, com a ponta exatamente no centro do mapa. */}
      {mira && (
        <div aria-hidden className="mapa-mira pointer-events-none absolute inset-0 z-[500] flex items-center justify-center">
          <div className="mapa-mira-pino">
            <div className="pino-marca">
              <span className="pino-marca-ponta" />
              <span className="pino-marca-cabeca">
                <img className="pino-marca-logo" src={LOGO_TECNOAR} alt="" draggable={false} />
              </span>
            </div>
          </div>
          <span className="mapa-mira-sombra" />
        </div>
      )}
    </div>
  )
}

/** Trocar de tema troca só a base: pinos, rota e câmera ficam. */
function Base({ tema }: { tema: 'claro' | 'escuro' }) {
  const mapa = useMap()
  useEffect(() => montarBase(mapa, tema), [mapa, tema])
  return null
}

/* ── pinos ──────────────────────────────────────────────────────────────── */

/**
 * Logo oficial (versão positiva, para fundo branco), servido pelos dois
 * aplicativos: `public/brand` no Checklist e `app/public/brand` no app SOS.
 * Um `<img>` só por pino: o navegador baixa e decodifica o arquivo uma vez.
 */
const LOGO_TECNOAR = '/brand/tecnoar-positivo.svg'

/**
 * Qual arte serve a este marcador.
 *
 * Os pinos são renderizados (ver `design/prompts-elementos-ui.md`), e cada um
 * já carrega o SIGNIFICADO desenhado: caminhão, chave, guincho, alerta,
 * concluído, apagado. Antes, todo pino era a mesma logo numa bolha branca e o
 * estado vinha só da cor de um anel — o que obrigava a decorar a legenda. Com
 * a arte, o pino se explica sozinho a dois metros de distância.
 *
 * Se o arquivo não existir, o `onerror` devolve o pino em CSS: a arte entra
 * sem virar dependência de carregamento.
 */
function arteDoPino(m: MarcadorMapa): string | null {
  if (m.tipo === 'mecanico' || m.tipo === 'mecanico_livre' || m.tipo === 'mecanico_ocupado') return 'mecanico'
  if (m.tipo === 'mecanico_off') return 'inativo'
  if (m.tipo !== 'cliente' && m.tipo !== 'chamado') return null
  if (m.critico) return 'alerta'
  if (m.tom === 'fim') return 'concluido'
  if (m.tom === 'encerrado') return 'inativo'
  return 'veiculo'
}

function htmlPinoVetor(m: MarcadorMapa, pulso: string, sel: string): string {
  return (
    `<div class="pino-gota tom-${m.tom ?? (m.critico ? 'espera' : 'campo')}${sel}">${pulso}` +
    '<svg class="pino-gota-corpo" viewBox="0 0 40 50" aria-hidden="true"><path d="M20 48.2C17.6 43.4 3 32.6 3 19.4a17 17 0 0 1 34 0C37 32.6 22.4 43.4 20 48.2Z"/></svg>' +
    `<svg class="pino-gota-icone" viewBox="0 0 24 24" aria-hidden="true">${m.desenho}</svg>` +
    `${m.critico ? '<span class="pino-marca-alerta">!</span>' : ''}</div>`
  )
}

function htmlPinoMarca(m: MarcadorMapa, pulso: string, sel: string): string {
  const tom = m.tom ? ` tom-${m.tom}` : m.critico ? ' tom-espera' : ''
  const alerta = m.critico ? '<span class="pino-marca-alerta">!</span>' : ''
  const arte = arteDoPino(m)
  const premium = m.premium && m.tipo === 'cliente'
  const src = premium ? '/sos/mobile-3d/pino-veiculo-premium.webp' : `/sos/pinos/${arte}.png`
  const miolo = arte
    ? `<img class="pino-arte${premium ? ' pino-arte-premium' : ''}" src="${src}" alt="" draggable="false" ` +
      `onerror="this.closest('.pino-marca').classList.add('pino-sem-arte');this.remove()">`
    : ''
  return (
    `<div class="pino-marca${tom}${sel}${arte ? '' : ' pino-sem-arte'}">${pulso}${miolo}` +
    `<span class="pino-marca-ponta"></span>` +
    `<span class="pino-marca-cabeca"><img class="pino-marca-logo" src="${LOGO_TECNOAR}" alt="" draggable="false"></span>${alerta}</div>`
  )
}

function htmlPino(m: MarcadorMapa): string {
  const pulso = m.pulsar ? '<span class="pino-pulso"></span>' : ''
  const sel = m.selecionado ? ' pino-selecionado' : ''
  switch (m.tipo) {
    case 'eu':
      return `<div class="pino-eu${sel}">${pulso}<span class="pino-eu-ponto"></span></div>`
    case 'cliente':
    case 'chamado':
      return m.desenho ? htmlPinoVetor(m, pulso, sel) : htmlPinoMarca(m, pulso, sel)
    case 'mecanico':
    case 'mecanico_livre':
    case 'mecanico_ocupado':
    case 'mecanico_off': {
      const classe =
        m.tipo === 'mecanico_livre' ? ' mec-livre' : m.tipo === 'mecanico_ocupado' ? ' mec-ocupado' : m.tipo === 'mecanico_off' ? ' mec-off' : ''
      const conteudo = m.sigla
        ? `<span class="pino-mec-sigla">${escaparHtml(m.sigla)}</span>`
        : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
      const arteMec = m.vetor ? null : arteDoPino(m)
      const img = arteMec
        ? `<img class="pino-arte" src="/sos/pinos/${arteMec}.png" alt="" draggable="false" ` +
          `onerror="this.closest('.pino-mec').classList.add('pino-sem-arte');this.remove()">`
        : ''
      return `<div class="pino-mec${classe}${sel}${arteMec ? '' : ' pino-sem-arte'}">${pulso}${img}${conteudo}</div>`
    }
  }
}

function escaparHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
}

/* Pino da marca: cabeça 44×36 com o logo e a ponta embaixo (ver `mapa.css`).
   A âncora é a ponta — é ela que marca o lugar do veículo. */
const TAMANHO: Record<TipoMarcador, [number, number]> = {
  // "eu" é um ponto em CSS, não um pino: fica redondo.
  eu: [22, 22],
  // Os demais usam a arte renderizada, que é 192×256 — proporção 3:4. Fugir
  // dela esticaria o pino, e metal esticado denuncia na hora.
  cliente: [42, 56],
  chamado: [42, 56],
  mecanico: [40, 53],
  mecanico_livre: [36, 48],
  mecanico_ocupado: [36, 48],
  mecanico_off: [32, 43],
}

function Marcador({ m }: { m: MarcadorMapa }) {
  const icone = useMemo(() => {
    const [w, h] = m.desenho ? [40, 50] : m.vetor ? [38, 38] : m.premium && m.tipo === 'cliente' ? [52, 68] : TAMANHO[m.tipo]
    // Todo pino com arte aponta pela PONTA, que está encostada na base da
    // imagem (normalizado na exportação). O ponto "eu" e o círculo do mecânico
    // ancoram no centro, porque não apontam — eles SÃO o lugar.
    const ancoraBase = m.tipo !== 'eu' && !m.vetor
    return L.divIcon({
      html: htmlPino(m),
      className: 'pino-sos',
      iconSize: [w, h],
      iconAnchor: ancoraBase ? [w / 2, h] : [w / 2, h / 2],
      // Acima da cabeça mesmo com o pino ampliado (em foco ele cresce 15%).
      tooltipAnchor: ancoraBase ? [0, -h - 4] : [0, -h / 2],
    })
  }, [m])

  return (
    <>
      {m.tipo === 'eu' && m.precisao != null && m.precisao > 8 && (
        <Circle
          center={[m.ponto.lat, m.ponto.lng]}
          radius={Math.min(m.precisao, 3000)}
          interactive={false}
          pathOptions={{ color: '#1a73e8', weight: 1, opacity: 0.45, fillColor: '#1a73e8', fillOpacity: 0.1 }}
        />
      )}
      <Marker
        position={[m.ponto.lat, m.ponto.lng]}
        icon={icone}
        zIndexOffset={m.tipo === 'eu' ? 900 : m.tipo === 'mecanico' ? 800 : m.selecionado ? 1000 : 0}
        eventHandlers={m.aoClicar ? { click: m.aoClicar } : undefined}
        keyboard={!!m.aoClicar}
      >
        {/* O react-leaflet só lê `permanent` ao criar o balão: a chave recria o
            balão quando o pino entra ou sai de foco — sem ela, o chamado
            escolhido na fila nunca mostrava o protocolo fixo no mapa. */}
        {m.rotulo && (
          <Tooltip
            key={m.selecionado ? 'fixo' : 'passar'}
            direction="top"
            offset={[0, 0]}
            opacity={1}
            permanent={!!m.selecionado}
            className="tooltip-sos"
          >
            {m.rotulo}
          </Tooltip>
        )}
      </Marker>
    </>
  )
}

/* ── câmera ─────────────────────────────────────────────────────────────── */

function Controlador({
  marcadores,
  centro,
  zoom,
  enquadrar,
  seguir,
  margemInferior,
  mira,
  aoMoverMira,
  aoClicarMapa,
}: {
  marcadores: MarcadorMapa[]
  centro?: Ponto | null
  zoom: number
  enquadrar: boolean
  seguir?: Ponto | null
  margemInferior: number
  mira?: boolean
  aoMoverMira?: (p: Ponto) => void
  aoClicarMapa?: (p: Ponto) => void
}) {
  const mapa = useMap()
  const tocouNoMapa = useRef(false)

  useMapEvents({
    dragstart: () => {
      tocouNoMapa.current = true
    },
    moveend: () => {
      if (mira && aoMoverMira) {
        const c = mapa.getCenter()
        aoMoverMira({ lat: c.lat, lng: c.lng })
      }
    },
    click: (e) => aoClicarMapa?.({ lat: e.latlng.lat, lng: e.latlng.lng }),
  })

  // O container muda de tamanho (painel abrindo, rotação do celular): o
  // Leaflet precisa recalcular, senão sobram faixas cinzas.
  useEffect(() => {
    const el = mapa.getContainer()
    const obs = new ResizeObserver(() => mapa.invalidateSize())
    obs.observe(el)
    return () => obs.disconnect()
  }, [mapa])

  // Centro explícito (ex.: posição do GPS chegou).
  const chaveCentro = centro ? `${centro.lat.toFixed(5)},${centro.lng.toFixed(5)}` : ''
  useEffect(() => {
    if (!centro) return
    return quandoParado(mapa, () => mapa.setView([centro.lat, centro.lng], Math.max(Math.round(mapa.getZoom()), zoom), { animate: true }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveCentro])

  // Enquadrar: só quando a COMPOSIÇÃO muda (entra/sai marcador) ou antes de
  // a pessoa mexer no mapa — enquadrar a cada posição nova tiraria o mapa da
  // mão de quem está olhando.
  const composicao = marcadores.map((m) => m.id).sort().join('|')
  useEffect(() => {
    if (!enquadrar || centro || mira) return
    const pontos = marcadores.map((m) => m.ponto)
    if (!pontos.length) return
    if (pontos.length === 1) {
      return quandoParado(mapa, () => mapa.setView([pontos[0].lat, pontos[0].lng], Math.max(zoom, 14), { animate: true }))
    }
    const limites = L.latLngBounds(pontos.map((p) => [p.lat, p.lng] as [number, number]))
    return quandoParado(mapa, () =>
      mapa.fitBounds(limites, {
        paddingTopLeft: [48, 48],
        paddingBottomRight: [48, 48 + margemInferior],
        maxZoom: 16,
        animate: true,
      }),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [composicao, enquadrar, margemInferior])

  // Seguir: mecânico em movimento continua no centro, a menos que a pessoa
  // tenha arrastado o mapa para olhar outra coisa.
  const chaveSeguir = seguir ? `${seguir.lat.toFixed(5)},${seguir.lng.toFixed(5)}` : ''
  useEffect(() => {
    if (!seguir || tocouNoMapa.current) return
    mapa.panTo([seguir.lat, seguir.lng], { animate: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveSeguir])

  return null
}

/** Botão flutuante padrão sobre o mapa (recentralizar, camadas…). */
export function BotaoMapa({
  rotulo,
  onClick,
  children,
  className,
}: {
  rotulo: string
  onClick: () => void
  children: ReactNode
  className?: string
}) {
  return (
    <button
      type="button"
      aria-label={rotulo}
      title={rotulo}
      onClick={onClick}
      className={[
        'mapa-botao-premium flex size-11 items-center justify-center rounded-full text-[#081830] transition-transform active:scale-95 [&>svg]:size-5',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </button>
  )
}

/** Aproximar, afastar e enquadrar, num bloco só no canto do mapa. */
export function ControlesMapa({ mapa, aoEnquadrar, className }: { mapa: MutableRefObject<L.Map | null>; aoEnquadrar?: () => void; className?: string }) {
  const botao = 'flex size-10 items-center justify-center text-[#3c4654] transition-colors hover:bg-[#f1f4f8] active:bg-[#e6ebf1] [&>svg]:size-[18px]'
  return (
    <div className={['flex flex-col gap-2', className].filter(Boolean).join(' ')}>
      {aoEnquadrar && (
        <button type="button" aria-label="Enquadrar tudo" title="Enquadrar tudo" onClick={aoEnquadrar} className={`mapa-cartao rounded-[10px] ${botao}`}>
          <Scan />
        </button>
      )}
      <div className="mapa-cartao flex flex-col divide-y divide-[#e4e8ee] overflow-hidden rounded-[10px]">
        <button type="button" aria-label="Aproximar" title="Aproximar" onClick={() => mapa.current?.zoomIn()} className={botao}>
          <Plus />
        </button>
        <button type="button" aria-label="Afastar" title="Afastar" onClick={() => mapa.current?.zoomOut()} className={botao}>
          <Minus />
        </button>
      </div>
    </div>
  )
}

/**
 * Dá acesso à instância do Leaflet para botões que ficam fora do mapa
 * (recentralizar, enquadrar). Coloque `<CapturaMapa destino={ref} />` como
 * filho de `<MapaSOS>` e use `centralizarMapa`/`enquadrarMapa` com o ref.
 */
export function CapturaMapa({ destino }: { destino: MutableRefObject<L.Map | null> }) {
  destino.current = useMap()
  return null
}

/**
 * O Leaflet descarta em silêncio um `setView`/`fitBounds` animado pedido
 * enquanto ainda anima o zoom anterior (enquadramento automático, pinça,
 * roda do mouse), e um voo começado nessa hora é puxado de volta quando a
 * animação antiga termina — o toque no chamado parecia não levar a lugar
 * nenhum. Espera o zoom em curso acabar e só então move a câmera. Devolve o
 * cancelamento, para efeitos que desmontam antes disso.
 */
function quandoParado(mapa: L.Map, mover: () => void): () => void {
  if (!(mapa as unknown as { _animatingZoom?: boolean })._animatingZoom) {
    mover()
    return () => {}
  }
  mapa.once('zoomend', mover)
  return () => void mapa.off('zoomend', mover)
}

/** Mapa sem tamanho (escondido, ainda montando): o voo do Leaflet divide por zero e deixa o centro em NaN. */
function temTamanho(mapa: L.Map): boolean {
  const t = mapa.getSize()
  return t.x > 0 && t.y > 0
}

export function centralizarMapa(mapa: L.Map | null, p: Ponto, zoom?: number) {
  if (!mapa) return
  quandoParado(mapa, () => mapa.setView([p.lat, p.lng], zoom ?? Math.max(Math.round(mapa.getZoom()), 15), { animate: true }))
}

export function enquadrarMapa(mapa: L.Map | null, pontos: Ponto[], margemInferior = 0) {
  if (!mapa || !pontos.length) return
  quandoParado(mapa, () => {
    if (pontos.length === 1) {
      mapa.setView([pontos[0].lat, pontos[0].lng], 15, { animate: true })
      return
    }
    mapa.fitBounds(L.latLngBounds(pontos.map((p) => [p.lat, p.lng] as [number, number])), {
      paddingTopLeft: [48, 48],
      paddingBottomRight: [48, 48 + margemInferior],
      maxZoom: 16,
      animate: true,
    })
  })
}

export interface OpcoesFoco {
  /** Zoom mínimo ao focar um ponto só (quem já está mais perto não é afastado). */
  zoom?: number
  /** Faixa coberta por peças sobre o mapa (legenda em cima, cartão embaixo), em px. */
  margemTopo?: number
  margemInferior?: number
}

/**
 * Leva a câmera até um ou mais pontos com voo animado — o olho acompanha o
 * trajeto e entende para onde o mapa foi. Um ponto fica no meio da área
 * livre (entre a legenda e o cartão de baixo), não escondido atrás deles;
 * vários são enquadrados juntos. Com "reduzir movimento" ligado, corta direto.
 *
 * Não chama `mapa.stop()` antes: com o zoom fracionado de um voo interrompido
 * (dois toques seguidos na fila), o `stop()` dispara uma animação de zoom que
 * brigava com o voo novo. O próprio voo já cancela o anterior.
 */
export function focarMapa(mapa: L.Map | null, pontos: Ponto[], opcoes: OpcoesFoco = {}) {
  if (!mapa || !pontos.length) return
  quandoParado(mapa, () => voar(mapa, pontos, opcoes))
}

function voar(mapa: L.Map, pontos: Ponto[], { zoom = 15, margemTopo = 0, margemInferior = 0 }: OpcoesFoco) {
  const visivel = temTamanho(mapa)
  const animar = visivel && !(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  // Zoom inteiro: depois de um voo interrompido o mapa pode estar em 12,77, e
  // os ladrilhos ficariam borrados no zoom quebrado.
  const zoomAtual = Math.round(mapa.getZoom())

  if (pontos.length === 1) {
    const z = Math.max(zoomAtual, zoom)
    // Escondido não há área livre para descontar: centraliza no ponto.
    const deslocamento = visivel ? (margemInferior - margemTopo) / 2 : 0
    const centro = mapa.unproject(mapa.project([pontos[0].lat, pontos[0].lng], z).add([0, deslocamento]), z)
    if (animar) mapa.flyTo(centro, z, { duration: 0.75 })
    else mapa.setView(centro, z, { animate: false })
    return
  }

  const limites = L.latLngBounds(pontos.map((p) => [p.lat, p.lng] as [number, number]))
  if (!visivel) {
    mapa.setView(limites.getCenter(), Math.max(zoomAtual, 12), { animate: false })
    return
  }
  const folga = {
    paddingTopLeft: L.point(40, 28 + margemTopo),
    paddingBottomRight: L.point(40, 28 + margemInferior),
    maxZoom: 16,
  }
  if (animar) mapa.flyToBounds(limites, { ...folga, duration: 0.75 })
  else mapa.fitBounds(limites, { ...folga, animate: false })
}

export type { Map as MapaLeaflet } from 'leaflet'
