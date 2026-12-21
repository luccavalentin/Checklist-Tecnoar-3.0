export type StatusConversa = 'novo' | 'ia' | 'aguardando_humano' | 'em_atendimento' | 'concluido'
export type Prioridade = 'baixa' | 'normal' | 'alta' | 'emergencia'
export type TipoCanal = 'equipe' | 'setor' | 'particular'
export type TipoMensagem = 'texto' | 'imagem' | 'audio' | 'video' | 'documento' | 'figurinha' | 'localizacao' | 'contato'
export type Provedor = 'anthropic' | 'openai' | 'gemini'

export interface Acesso {
  setor: string | null
  usuario: string | null
  nivel: 'ver' | 'atender'
}

export interface Canal {
  id: string
  nome: string
  tipo: TipoCanal
  provedor: 'evolution' | 'meta'
  cor: string
  status: 'desconectado' | 'conectando' | 'conectado' | 'erro'
  meu: boolean
  dono: string | null
  vejo: boolean
  atendo: boolean
  arquivado: boolean
  ia_ativa: boolean
  telefone?: string | null
  nome_perfil?: string | null
  ultimo_erro?: string | null
  orientacao?: string | null
  ajustes?: Record<string, string>
  webhook_token?: string
  segredos_salvos?: string[]
  acessos?: Acesso[]
}

export interface Situacao {
  canais: Canal[]
  servidor: { pronto: boolean; url?: string | null; tem_chave?: boolean } | null
  permite_particular: boolean
  provedores: Array<{ provedor: Provedor; modelo: string | null; tem_chave: boolean }>
  tokens_hoje: number
}

export interface Pessoa {
  id: string
  nome: string
  atende: boolean
}

export interface Setor {
  id: string
  nome: string
  cor: string
  atendentes: number
}

export interface Etiqueta {
  id: string
  nome: string
  cor: string
  descricao: string | null
  ia_usa: boolean
}

export interface Conversa {
  id: string
  numero: number
  canal_id: string
  contato_id: string
  status: StatusConversa
  prioridade: Prioridade
  responsavel_id: string | null
  ia_ligada: boolean
  etapa: string
  resumo: string | null
  nao_lidas: number
  ultima_mensagem_em: string | null
  ultima_mensagem: string | null
  ultimo_autor: string | null
  created_at: string
  contato: {
    id: string
    telefone: string
    nome: string | null
    nome_whatsapp: string | null
    foto_url: string | null
    cliente_id: string | null
  }
  etiquetas: Array<{ etiqueta_id: string }>
}

export interface Mensagem {
  id: string
  direcao: 'entrada' | 'saida'
  autor: 'cliente' | 'ia' | 'equipe'
  usuario_id: string | null
  tipo: TipoMensagem
  texto: string | null
  transcricao: string | null
  arquivo: string | null
  arquivo_nome: string | null
  local: { latitude?: number; longitude?: number; nome?: string; endereco?: string } | null
  responde_a: string | null
  status: 'enviando' | 'enviada' | 'entregue' | 'lida' | 'falhou'
  erro: string | null
  provedor_id: string | null
  reacao_cliente: string | null
  reacao_equipe: string | null
  editada_em: string | null
  apagada_em: string | null
  created_at: string
}

export interface Evento {
  id: string
  tipo: string
  texto: string
  autor_id: string | null
  created_at: string
}

export const ETAPAS: Array<{ valor: string; rotulo: string }> = [
  { valor: 'novo_contato', rotulo: 'Novo contato' },
  { valor: 'qualificando', rotulo: 'Entendendo o caso' },
  { valor: 'precisa_socorro', rotulo: 'Precisa de socorro' },
  { valor: 'quer_orcamento', rotulo: 'Quer orçamento' },
  { valor: 'aguardando_dados', rotulo: 'Aguardando dados' },
  { valor: 'aguardando_humano', rotulo: 'Aguardando equipe' },
  { valor: 'agendamento_pendente', rotulo: 'Falta agendar' },
  { valor: 'os_em_andamento', rotulo: 'OS em andamento' },
  { valor: 'pos_venda', rotulo: 'Pós-venda' },
  { valor: 'perdido', rotulo: 'Perdido' },
  { valor: 'fora_do_perfil', rotulo: 'Fora do perfil' },
]

export const PRIORIDADES: Array<{ valor: Prioridade; rotulo: string }> = [
  { valor: 'baixa', rotulo: 'Baixa' },
  { valor: 'normal', rotulo: 'Normal' },
  { valor: 'alta', rotulo: 'Alta' },
  { valor: 'emergencia', rotulo: 'Emergência' },
]

export const SITUACAO_CANAL: Record<Canal['status'], { rotulo: string; tom: 'neutro' | 'ok' | 'critico' | 'info' }> = {
  conectado: { rotulo: 'Conectado', tom: 'ok' },
  conectando: { rotulo: 'Aguardando leitura', tom: 'info' },
  desconectado: { rotulo: 'Desconectado', tom: 'neutro' },
  erro: { rotulo: 'Com problema', tom: 'critico' },
}

/** 5511987654321 → (11) 98765-4321. Número de fora do Brasil fica com o +. */
export function telefoneBonito(t?: string | null): string {
  if (!t) return '—'
  const m = t.replace(/\D/g, '').match(/^(?:55)?(\d{2})(\d{4,5})(\d{4})$/)
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : `+${t}`
}

export const nomeContato = (c: Conversa['contato']) => c.nome || c.nome_whatsapp || telefoneBonito(c.telefone)

export const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

/** 16:30 hoje, "ontem" ou 18/12. */
export function horaCurta(iso: string): string {
  const d = new Date(iso)
  const dia = d.toDateString()
  if (dia === new Date().toDateString()) return hora(iso)
  if (dia === new Date(Date.now() - 864e5).toDateString()) return 'ontem'
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
}
