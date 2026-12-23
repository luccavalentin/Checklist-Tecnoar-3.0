import { useCallback } from 'react'
import { emSegundoPlano } from '@/lib/utils'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/auth/AuthProvider'
import type { TemaInterface } from '@/tipos/db'
import { useTema } from './TemaProvider'

/** Troca o tema na tela e guarda na conta: a escolha vale em qualquer aparelho. */
export function useTrocarTema() {
  const { usuario } = useAuth()
  const { tema, escuro, definirTema } = useTema()
  const trocar = useCallback(
    (t: TemaInterface) => {
      definirTema(t)
      if (usuario) emSegundoPlano(supabase.from('usuarios').update({ tema: t }).eq('id', usuario.id), 'preferência de tema')
    },
    [definirTema, usuario],
  )
  return { tema, escuro, trocar }
}
