// Tipos do Kanban de tarefas da equipe (20261221_tarefas_da_equipe.sql).

export type Status = 'a_fazer' | 'fazendo' | 'aguardando' | 'entregue' | 'concluida'
export type Prioridade = 'baixa' | 'normal' | 'alta' | 'urgente'
export type Origem = 'demanda' | 'propria' | 'rotina'
export type Frequencia = 'diaria' | 'semanal' | 'mensal' | 'anual'

export interface Setor {
  id: string
  nome: string
  cor: string
  ordem: number
  ativo: boolean
}

export interface Pessoa {
  id: string
  nome: string
  funcao: string | null
  setor_id: string | null
  /** Setores em que a pessoa tem poderes de gestão. */
  lidera: string[]
  /** Tem a permissão `aprovar`: gere todos os setores. */
  gestao: boolean
  /** Ainda tem acesso ao módulo. */
  ativa: boolean
}

export interface Visto {
  usuario_id: string
  visto_em: string
}

export interface Prorrogacao {
  id: string
  tarefa_id: string
  solicitante_id: string | null
  prazo_atual: string | null
  prazo_novo: string
  motivo: string
  status: 'pendente' | 'aprovada' | 'recusada'
  created_at: string
}

export interface Tarefa {
  id: string
  numero: number
  titulo: string
  descricao: string | null
  setor_id: string | null
  responsavel_id: string | null
  criado_por: string | null
  origem: Origem
  rotina_id: string | null
  status: Status
  prioridade: Prioridade
  prazo: string | null
  prazo_original: string | null
  concluida_em: string | null
  created_at: string
  updated_at: string
  vistos: Visto[]
  prorrogacoes: Prorrogacao[]
}

export interface EventoTarefa {
  id: string
  autor_id: string | null
  tipo: string
  texto: string | null
  dados: { de?: string | null; para?: string | null; rotina?: boolean } | null
  created_at: string
}

export interface Rotina {
  id: string
  titulo: string
  descricao: string | null
  setor_id: string | null
  responsavel_id: string
  criado_por: string | null
  frequencia: Frequencia
  dias_semana: number[]
  dia_mes: number | null
  mes: number | null
  prioridade: Prioridade
  ativa: boolean
  inicio: string
}

export const STATUS: Array<{ id: Status; nome: string; dica: string }> = [
  { id: 'a_fazer', nome: 'A fazer', dica: 'Ainda não começou' },
  { id: 'fazendo', nome: 'Fazendo', dica: 'Em andamento' },
  { id: 'aguardando', nome: 'Aguardando', dica: 'Parado esperando alguém ou algo' },
  { id: 'entregue', nome: 'Entregue', dica: 'Feito, esperando o ok de quem pediu' },
  { id: 'concluida', nome: 'Concluído', dica: 'Encerradas nos últimos 7 dias' },
]

export const NOME_STATUS = Object.fromEntries(STATUS.map((s) => [s.id, s.nome])) as Record<string, string>

export const PRIORIDADES: Array<{ valor: Prioridade; rotulo: string }> = [
  { valor: 'baixa', rotulo: 'Baixa' },
  { valor: 'normal', rotulo: 'Normal' },
  { valor: 'alta', rotulo: 'Alta' },
  { valor: 'urgente', rotulo: 'Urgente' },
]
