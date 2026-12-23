import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'

/**
 * Filtro "sem dado fiscal" das listas de cadastro. Vive na URL
 * (`?fiscal=pendente`) para o atalho do painel "O que falta preencher" abrir a
 * lista já filtrada.
 */
export function useFiltroFiscalPendente(): [boolean, () => void] {
  const [params, setParams] = useSearchParams()
  const ativo = params.get('fiscal') === 'pendente'
  const remover = useCallback(() => {
    setParams(
      (p) => {
        const n = new URLSearchParams(p)
        n.delete('fiscal')
        return n
      },
      { replace: true },
    )
  }, [setParams])
  return [ativo, remover]
}

/** Rótulo do chip do filtro, igual nas três listas. */
export const ROTULO_FILTRO_FISCAL = 'Sem dado fiscal'
