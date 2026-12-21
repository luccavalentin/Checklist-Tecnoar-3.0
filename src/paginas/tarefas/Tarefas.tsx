import { useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { mensagemErro } from '@/lib/utils'
import { usePermissoes } from '@/permissoes/PermissoesProvider'
import { Abas } from '@/componentes/ui/Abas'
import { Aviso } from '@/componentes/ui/Aviso'
import { Botao } from '@/componentes/ui/Botao'
import { EstadoCarregando, EstadoErro, EstadoSemPermissao } from '@/componentes/ui/Estados'
import { CabecalhoPagina } from '@/componentes/ui/Painel'
import { ModuloNaoAtivado, useTarefas } from './dados'
import { DetalheTarefa } from './DetalheTarefa'
import { FormTarefa } from './FormTarefa'
import { VisaoFixas } from './VisaoFixas'
import { VisaoGestao } from './VisaoGestao'
import { VisaoMinhas } from './VisaoMinhas'
import { VisaoQuadro } from './VisaoQuadro'
import { VisaoSetores } from './VisaoSetores'

const TITULOS = {
  '/tarefas': 'Quadro de tarefas',
  '/tarefas/minhas': 'Minhas atividades',
  '/tarefas/fixas': 'Atividades fixas',
  '/tarefas/gestao': 'Painel da gestão',
  '/tarefas/setores': 'Setores e equipe',
} as const
type Rota = keyof typeof TITULOS

/**
 * Kanban da equipe. Uma tela só para os cinco endereços, como a central do SOS:
 * trocar de aba não relê o quadro. `?tarefa=<id>` abre a atividade, e é para lá
 * que apontam os avisos do sino.
 */
export function Tarefas() {
  const { pathname } = useLocation()
  const navegar = useNavigate()
  const [busca, setBusca] = useSearchParams()
  const { pode } = usePermissoes()
  const quadro = useTarefas()
  const [criando, setCriando] = useState(false)

  const rota = (pathname in TITULOS ? pathname : '/tarefas') as Rota
  const { consulta, eu } = quadro
  const aberta = busca.get('tarefa')
  const abrir = (id: string) => setBusca({ tarefa: id })
  const ehGestao = Boolean(eu && (eu.gestao || eu.lidera.length))
  const podeCriar = pode('tarefas', 'criar')
  const podeConfigurar = pode('tarefas', 'configurar')
  const abas: Rota[] = ['/tarefas', '/tarefas/minhas', '/tarefas/fixas']
  if (ehGestao) abas.push('/tarefas/gestao')
  if (podeConfigurar) abas.push('/tarefas/setores')

  return (
    <div className="flex flex-col gap-5">
      <CabecalhoPagina
        titulo={TITULOS[rota]}
        acoes={
          podeCriar &&
          eu && (
            <Botao variante="primario" iconeInicio={<Plus />} onClick={() => setCriando(true)}>
              Nova atividade
            </Botao>
          )
        }
      />

      {eu && (
        <Abas
          className="max-w-full self-start"
          ativa={rota}
          aoMudar={(r) => navegar(r)}
          abas={abas.map((r) => ({ valor: r, rotulo: TITULOS[r] }))}
        />
      )}

      {consulta.isLoading ? (
        <EstadoCarregando rotulo="Carregando o quadro…" />
      ) : consulta.error instanceof ModuloNaoAtivado ? (
        <Aviso tom="atencao" titulo="Falta ativar no banco de dados">
          O quadro está pronto no sistema, mas a atualização 20261221_tarefas_da_equipe.sql ainda não foi aplicada no
          banco. Depois dela, esta tela funciona sem outra mudança.
        </Aviso>
      ) : !consulta.data ? (
        <EstadoErro descricao={mensagemErro(consulta.error)} aoTentarNovamente={() => void consulta.refetch()} />
      ) : !eu || !abas.includes(rota) ? (
        <EstadoSemPermissao />
      ) : rota === '/tarefas/minhas' ? (
        <VisaoMinhas quadro={quadro} abrir={abrir} />
      ) : rota === '/tarefas/fixas' ? (
        <VisaoFixas quadro={quadro} podeCriar={podeCriar} />
      ) : rota === '/tarefas/gestao' ? (
        <VisaoGestao quadro={quadro} abrir={abrir} />
      ) : rota === '/tarefas/setores' ? (
        <VisaoSetores quadro={quadro} />
      ) : (
        <VisaoQuadro quadro={quadro} abrir={abrir} />
      )}

      {eu && aberta && <DetalheTarefa key={aberta} id={aberta} quadro={quadro} aoFechar={() => setBusca({}, { replace: true })} />}
      {eu && criando && <FormTarefa quadro={quadro} aoFechar={() => setCriando(false)} aoCriar={abrir} />}
    </div>
  )
}
