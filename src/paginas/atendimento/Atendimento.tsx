import { useLocation, useNavigate } from 'react-router-dom'
import { mensagemErro } from '@/lib/utils'
import { usePermissoes } from '@/permissoes/PermissoesProvider'
import { IconeWhatsApp } from '@/componentes/marca/IconeWhatsApp'
import { Abas } from '@/componentes/ui/Abas'
import { Aviso } from '@/componentes/ui/Aviso'
import { EstadoCarregando, EstadoErro, EstadoSemPermissao } from '@/componentes/ui/Estados'
import { ModuloNaoAtivado, useAoVivo, useSituacao } from './dados'
import { Assistente } from './Assistente'
import { Conversas } from './Conversas'
import { Funil } from './Funil'
import { Numeros } from './Numeros'
import { Resultados } from './Resultados'

const TITULOS = {
  '/atendimento': 'Conversas',
  '/atendimento/funil': 'Funil',
  '/atendimento/numeros': 'Números',
  '/atendimento/assistente': 'Assistente de IA',
  '/atendimento/resultados': 'Resultados',
} as const
type Rota = keyof typeof TITULOS

/**
 * Atendimento pelo WhatsApp. Uma tela para os cinco endereços; `?conversa=<id>`
 * abre a conversa, e é para lá que apontam os avisos do sino.
 */
export function Atendimento() {
  const { pathname } = useLocation()
  const navegar = useNavigate()
  const { pode, carregando } = usePermissoes()
  const situacao = useSituacao()
  useAoVivo(Boolean(situacao.data))

  const rota = (pathname in TITULOS ? pathname : '/atendimento') as Rota
  const abas: Rota[] = ['/atendimento', '/atendimento/funil', '/atendimento/numeros']
  if (pode('atendimento', 'aprovar')) abas.push('/atendimento/assistente', '/atendimento/resultados')

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        <h1 className="flex items-center gap-2.5 font-display text-[22px] leading-tight font-semibold text-ink">
          <IconeWhatsApp oficial aria-hidden className="size-6" />
          Atendimento
        </h1>
        <Abas className="max-w-full" ativa={rota} aoMudar={(r) => navegar(r)} abas={abas.map((r) => ({ valor: r, rotulo: TITULOS[r] }))} />
      </div>

      {situacao.isLoading || carregando ? (
        <EstadoCarregando rotulo="Abrindo o atendimento…" />
      ) : situacao.error instanceof ModuloNaoAtivado ? (
        <Aviso tom="atencao" titulo="Falta ativar no banco de dados">
          O atendimento está pronto no sistema, mas a atualização 20261222_atendimento_whatsapp.sql ainda não foi
          aplicada no banco. Depois dela, esta tela funciona sem outra mudança.
        </Aviso>
      ) : !situacao.data ? (
        <EstadoErro descricao={mensagemErro(situacao.error)} aoTentarNovamente={() => void situacao.refetch()} />
      ) : !abas.includes(rota) ? (
        <EstadoSemPermissao />
      ) : rota === '/atendimento/funil' ? (
        <Funil situacao={situacao.data} />
      ) : rota === '/atendimento/numeros' ? (
        <Numeros situacao={situacao.data} />
      ) : rota === '/atendimento/assistente' ? (
        <Assistente situacao={situacao.data} />
      ) : rota === '/atendimento/resultados' ? (
        <Resultados situacao={situacao.data} />
      ) : (
        <Conversas situacao={situacao.data} />
      )}
    </div>
  )
}
