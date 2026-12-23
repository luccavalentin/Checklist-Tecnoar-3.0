import { cn } from '@/lib/utils'

/**
 * Placa do veículo no desenho Mercosul: faixa azul em cima, letra mono.
 *
 * Na oficina o caminhão é reconhecido pela placa antes do nome do cliente —
 * por isso ela aparece desenhada, e não como mais um texto da linha.
 * Placa antiga (cinza, com hífen) também cabe: o desenho é o mesmo, só o
 * texto muda.
 */
export function Placa({
  placa,
  tamanho = 'md',
  className,
}: {
  placa: string | null | undefined
  tamanho?: 'sm' | 'md' | 'lg'
  className?: string
}) {
  if (!placa) return null
  const p = placa.toUpperCase().replace(/[^A-Z0-9]/g, '')
  /* Mercosul tem letra na 5ª posição; a antiga, número — e leva hífen. */
  const antiga = p.length === 7 && /\d/.test(p[4] ?? '')
  const texto = antiga ? `${p.slice(0, 3)}-${p.slice(3)}` : p

  return (
    <span
      aria-label={`Placa ${texto}`}
      className={cn(
        'inline-flex shrink-0 flex-col overflow-hidden rounded-[4px] border-[1.5px] border-[#0d1c33] bg-white align-middle dark:border-[#c9d2de]',
        className,
      )}
    >
      <span
        aria-hidden
        className={cn('bg-[#1f45a8]', tamanho === 'lg' ? 'h-2' : tamanho === 'sm' ? 'h-[3px]' : 'h-[5px]')}
      />
      <span
        aria-hidden
        className={cn(
          'num font-mono leading-[1.35] font-semibold tracking-[0.06em] whitespace-nowrap text-[#0d1c33]',
          tamanho === 'lg' ? 'px-3 pt-0.5 pb-[3px] text-[22px]' : tamanho === 'sm' ? 'px-[5px] pb-px text-[11.5px]' : 'px-[7px] pt-px pb-[2px] text-[13px]',
        )}
      >
        {texto}
      </span>
    </span>
  )
}
