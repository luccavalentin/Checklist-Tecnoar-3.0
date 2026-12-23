import { useId } from 'react'

/**
 * Planta do sistema de freio a ar de um caminhão, vista de cima — o palco das
 * telas de acesso.
 *
 * Por que isto existe: a tela precisava dizer de que ramo é a casa. A marca
 * diz o nome, não o ofício. Um circuito genérico de "tecnologia" serviria a
 * qualquer empresa; este é o que a Tecnoar conserta: compressor, secador de
 * ar, reservatórios, as linhas até a câmara de freio de cada roda e o engate
 * do reboque. Quem trabalha com pesado reconhece de longe.
 *
 * Decisões que seguram isto longe do enfeite:
 *
 *  · É SVG inline, não imagem: não há arquivo para faltar.
 *  · Não há número, medidor nem leitura. Um manômetro desenhado teria de
 *    marcar alguma pressão, e pressão nenhuma existe aqui: seria dado
 *    inventado na tela de entrada do sistema. As legendas só dão nome às
 *    peças.
 *  · É `aria-hidden` e não captura toque.
 *
 * Duas montagens do mesmo desenho: deitada (cabine à direita) em tela larga,
 * onde o cartão cobre o miolo e sobram os eixos e a cabine dos dois lados; em
 * pé (cabine no alto) em tela de retrato, onde o eixo dianteiro e a cabine
 * emolduram o logo. Em pé, as legendas saem — ficariam de lado.
 */

/* Coordenadas da montagem deitada, em um quadro de 1440 × 900. */

const CHASSI = [
  'M 120 380 H 1230',
  'M 120 520 H 1230',
  // Travessas.
  'M 170 380 V 520',
  'M 600 380 V 520',
  'M 880 380 V 520',
]

/** Eixos: a viga e as rodas. Rodado duplo atrás, simples na frente. */
const EIXOS: Array<{ x: number; duplo: boolean }> = [
  { x: 250, duplo: true },
  { x: 370, duplo: true },
  { x: 1150, duplo: false },
]

/** Câmaras de freio: uma por roda, do lado de dentro. */
const CAMARAS: Array<[number, number]> = EIXOS.flatMap(({ x }) => [
  [x, 304] as [number, number],
  [x, 596] as [number, number],
])

/** Linhas de ar. `carga` dá a cor, a duração e o atraso do pulso. */
const LINHAS: Array<{ d: string; carga?: { cor: 'ciano' | 'laranja'; s: number; atraso: number } }> = [
  // Compressor → secador → reservatórios.
  { d: 'M 1062 450 H 1044', carga: { cor: 'ciano', s: 2.4, atraso: 1.2 } },
  { d: 'M 998 450 H 826', carga: { cor: 'ciano', s: 4, atraso: 1.6 } },
  // Circuito dianteiro, de cima e de baixo.
  { d: 'M 826 410 H 1106 Q 1150 410 1150 366 V 318', carga: { cor: 'ciano', s: 6, atraso: 3 } },
  { d: 'M 826 490 H 1106 Q 1150 490 1150 534 V 582', carga: { cor: 'ciano', s: 6.6, atraso: 5.5 } },
  // Circuito traseiro: sai dos reservatórios, deriva no segundo eixo.
  { d: 'M 594 410 H 294 Q 250 410 250 366 V 318', carga: { cor: 'laranja', s: 7, atraso: 2.4 } },
  { d: 'M 594 490 H 294 Q 250 490 250 534 V 582', carga: { cor: 'laranja', s: 7.6, atraso: 6.2 } },
  { d: 'M 370 410 V 318' },
  { d: 'M 370 490 V 582' },
  // Linha do reboque até os engates.
  { d: 'M 594 450 H 128', carga: { cor: 'ciano', s: 8, atraso: 8.5 } },
]

const NOS: Array<[number, number]> = [
  [370, 410],
  [370, 490],
  [826, 410],
  [826, 490],
  [594, 410],
  [594, 490],
]

/** Legendas da montagem deitada: nome da peça, nunca valor. */
const LEGENDAS: Array<{ de: [number, number]; ate: [number, number]; texto: string; ancora: 'start' | 'end' }> = [
  // Abre para fora: para dentro, o texto passava por trás do logo.
  { de: [1080, 432], ate: [1080, 168], texto: 'Compressor e secador de ar', ancora: 'start' },
  { de: [1150, 690], ate: [1150, 744], texto: 'Eixo dianteiro', ancora: 'end' },
  { de: [310, 212], ate: [310, 168], texto: 'Eixo traseiro em tandem', ancora: 'start' },
  { de: [250, 610], ate: [250, 744], texto: 'Câmara de freio', ancora: 'start' },
]

function Planta({ filtro, legendas }: { filtro: string; legendas: boolean }) {
  return (
    <>
      <g className="planta-estrutura">
        {CHASSI.map((d) => (
          <path key={d} d={d} pathLength={1} />
        ))}
        {/* Cabine, com a linha do para-brisa. */}
        <rect x={1230} y={300} width={150} height={300} rx={26} pathLength={1} />
        <path d="M 1346 318 V 582" pathLength={1} />
        {EIXOS.map(({ x, duplo }) => (
          <g key={x}>
            <path d={`M ${x} 262 V 638`} pathLength={1} />
            {[212, 638].map((y) => (
              <g key={y}>
                <rect x={x - 38} y={y} width={76} height={50} rx={9} pathLength={1} />
                {duplo && <path d={`M ${x - 38} ${y + 25} H ${x + 38}`} pathLength={1} />}
              </g>
            ))}
          </g>
        ))}
      </g>

      {LINHAS.map((l) => (
        <path key={l.d} className="circuito-linha" pathLength={1} d={l.d} />
      ))}

      {LINHAS.filter((l) => l.carga).map((l) => (
        <path
          key={`carga-${l.d}`}
          className={`circuito-carga circuito-carga-${l.carga!.cor}`}
          pathLength={1}
          d={l.d}
          filter={`url(#${filtro})`}
          style={{ animationDuration: `${l.carga!.s}s`, animationDelay: `${l.carga!.atraso}s` }}
        />
      ))}

      <g className="circuito-componente">
        {/* Compressor, com a polia. */}
        <rect x={1062} y={422} width={56} height={56} rx={10} />
        <circle cx={1090} cy={450} r={12} />
        {/* Secador de ar: o cilindro do próprio logo, visto de cima. */}
        <circle cx={1021} cy={450} r={23} />
        <circle cx={1021} cy={450} r={9} />
        {/* Reservatórios. */}
        {[396, 436, 476].map((y) => (
          <rect key={y} x={610} y={y} width={216} height={28} rx={14} />
        ))}
        {/* Engates do reboque. */}
        <circle cx={116} cy={438} r={8} />
        <circle cx={116} cy={462} r={8} />
        {CAMARAS.map(([cx, cy]) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={14} />
        ))}
      </g>

      {NOS.map(([cx, cy]) => (
        <circle key={`${cx}-${cy}`} className="circuito-no" cx={cx} cy={cy} r={4} />
      ))}

      {legendas && (
        <g className="planta-legenda">
          {LEGENDAS.map((l) => (
            <g key={l.texto}>
              <path d={`M ${l.de[0]} ${l.de[1]} V ${l.ate[1]} H ${l.ate[0] + (l.ancora === 'end' ? -24 : 24)}`} />
              <circle cx={l.de[0]} cy={l.de[1]} r={2.5} />
              <text x={l.ate[0] + (l.ancora === 'end' ? -32 : 32)} y={l.ate[1] + 4} textAnchor={l.ancora}>
                {l.texto}
              </text>
            </g>
          ))}
        </g>
      )}
    </>
  )
}

export function CircuitoPneumatico() {
  const base = useId().replace(/:/g, '')
  const filtro = `planta-brilho-${base}`

  return (
    <>
      <svg
        aria-hidden
        focusable="false"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid meet"
        className="acesso-circuito acesso-planta-deitada pointer-events-none absolute inset-0 size-full"
      >
        <defs>
          <FiltroBrilho id={filtro} />
        </defs>
        <Planta filtro={filtro} legendas />
      </svg>

      <svg
        aria-hidden
        focusable="false"
        viewBox="0 0 900 1440"
        preserveAspectRatio="xMidYMin slice"
        className="acesso-circuito acesso-planta-em-pe pointer-events-none absolute inset-0 size-full"
      >
        <defs>
          <FiltroBrilho id={`${filtro}-v`} />
        </defs>
        {/* Gira o desenho deitado: a cabine (x alto) vai para o topo. */}
        <g transform="translate(0 1440) rotate(-90)">
          <Planta filtro={`${filtro}-v`} legendas={false} />
        </g>
      </svg>
    </>
  )
}

/** O pulso tem núcleo nítido e halo: é o que faz dele luz, e não traço. */
function FiltroBrilho({ id }: { id: string }) {
  return (
    <filter id={id} x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="3.2" result="halo" />
      <feMerge>
        <feMergeNode in="halo" />
        <feMergeNode in="SourceGraphic" />
      </feMerge>
    </filter>
  )
}
