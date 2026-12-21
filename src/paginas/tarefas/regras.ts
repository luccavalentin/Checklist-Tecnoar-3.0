// Quem pode o quê e contas de prazo. A tela usa isto para mostrar ou esconder
// ações; quem decide de verdade são as funções `tarefas_*` do banco, que
// repetem as mesmas regras.
import type { Pessoa, Prioridade, Prorrogacao, Rotina, Tarefa } from './tipos'

/* ──────────────────────────────────────────────────────────── permissão */

export const gere = (p: Pessoa | undefined, setorId: string | null) =>
  Boolean(p?.ativa && (p.gestao || (setorId && p.lidera.includes(setorId))))

const aberta = (t: Tarefa) => t.status !== 'concluida'

/** Conclui sem precisar do ok de outra pessoa. */
export const semOk = (t: Tarefa) => t.origem !== 'demanda'

export const podeMover = (t: Tarefa, eu: Pessoa) => aberta(t) && (eu.id === t.responsavel_id || gere(eu, t.setor_id))
export const podeEntregar = (t: Tarefa, eu: Pessoa) =>
  aberta(t) && t.status !== 'entregue' && eu.id === t.responsavel_id && !semOk(t)
export const podeConcluir = (t: Tarefa, eu: Pessoa) =>
  aberta(t) && (gere(eu, t.setor_id) || (semOk(t) ? eu.id === t.responsavel_id : eu.id === t.criado_por))
export const podeConfirmar = (t: Tarefa, eu: Pessoa) =>
  t.status === 'entregue' && (eu.id === t.criado_por || gere(eu, t.setor_id))
export const podeCobrar = (t: Tarefa, eu: Pessoa) =>
  aberta(t) && eu.id !== t.responsavel_id && (eu.id === t.criado_por || gere(eu, t.setor_id))
export const podeEditar = (t: Tarefa, eu: Pessoa) => aberta(t) && (eu.id === t.criado_por || gere(eu, t.setor_id))
/** Quem incluiu ajusta o prazo sozinho; quem recebeu precisa pedir prorrogação. */
export const podeAlterarPrazo = podeEditar
export const podePedirProrrogacao = (t: Tarefa, eu: Pessoa) =>
  aberta(t) && !pendente(t) && eu.id === t.responsavel_id && !podeAlterarPrazo(t, eu)
export const podeDecidir = (t: Tarefa, p: Prorrogacao, eu: Pessoa) =>
  eu.id !== p.solicitante_id && (gere(eu, t.setor_id) || eu.id === t.criado_por)

export const pendente = (t: Tarefa) => t.prorrogacoes.find((p) => p.status === 'pendente')

/** O visto vale enquanto a atividade não mexer depois dele. */
export const vistoAtual = (t: Tarefa, usuarioId?: string) =>
  t.vistos.some((v) => (!usuarioId || v.usuario_id === usuarioId) && Date.parse(v.visto_em) >= Date.parse(t.updated_at))

/* ───────────────────────────────────────────────────────────────── datas */

const DIA = 864e5
/** AAAA-MM-DD vira meia-noite local: `new Date(iso)` leria como UTC e voltaria um dia. */
const paraData = (iso: string) => {
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Date(a, m - 1, d)
}
const paraIso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const hoje = () => paraIso(new Date())
export function somarDias(iso: string, dias: number) {
  const d = paraData(iso)
  d.setDate(d.getDate() + dias)
  return paraIso(d)
}
/** Dia local em que um instante aconteceu. */
export const diaDe = (instante: string) => paraIso(new Date(instante))
// Arredonda porque um dia de mudança de horário tem 23 ou 25 horas.
const diasAte = (iso: string) => Math.round((paraData(iso).getTime() - paraData(hoje()).getTime()) / DIA)

const fmtCurta = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' })
const fmtLonga = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })
export const dataCurta = (iso: string) => fmtCurta.format(paraData(iso)).replace('.', '')
export const dataLonga = (iso: string) => fmtLonga.format(paraData(iso))

export type SituacaoPrazo = 'sem' | 'vencida' | 'hoje' | 'semana' | 'depois'
export function situacaoPrazo(t: Pick<Tarefa, 'prazo' | 'status'>): SituacaoPrazo {
  if (!t.prazo) return 'sem'
  const d = diasAte(t.prazo)
  if (d < 0) return t.status === 'concluida' ? 'depois' : 'vencida'
  return d === 0 ? 'hoje' : d <= 7 ? 'semana' : 'depois'
}

export function rotuloPrazo(t: Pick<Tarefa, 'prazo' | 'status'>) {
  if (!t.prazo) return 'Sem prazo'
  const d = diasAte(t.prazo)
  if (t.status === 'concluida' || d > 7) return dataCurta(t.prazo)
  if (d < 0) return d === -1 ? 'Venceu ontem' : `Venceu há ${-d} dias`
  return d === 0 ? 'Vence hoje' : d === 1 ? 'Vence amanhã' : `Vence em ${d} dias`
}

export const diasParada = (t: Tarefa) => -diasAte(diaDe(t.updated_at))
/** Entregue espera quem pediu, então não conta como parada do responsável. */
export const estaParada = (t: Tarefa) => !['concluida', 'entregue'].includes(t.status) && diasParada(t) >= 3

const PESO: Record<Prioridade, number> = { urgente: 0, alta: 1, normal: 2, baixa: 3 }
export const porUrgencia = (a: Tarefa, b: Tarefa) =>
  PESO[a.prioridade] - PESO[b.prioridade] || (a.prazo ?? '9999').localeCompare(b.prazo ?? '9999') || a.numero - b.numero
export const porPrazo = (a: Tarefa, b: Tarefa) =>
  (a.prazo ?? '9999').localeCompare(b.prazo ?? '9999') || porUrgencia(a, b)

/** Percentual entregue dentro do prazo ORIGINAL. `null` quando não há o que medir. */
export function noPrazo(lista: Tarefa[]) {
  const comPrazo = lista.filter((t) => t.prazo_original && t.concluida_em)
  if (!comPrazo.length) return null
  return Math.round((comPrazo.filter((t) => diaDe(t.concluida_em!) <= t.prazo_original!).length / comPrazo.length) * 100)
}

/* ──────────────────────────────────────────────────────── atividade fixa */

export const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
export const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

export function descreverFrequencia(r: Pick<Rotina, 'frequencia' | 'dias_semana' | 'dia_mes' | 'mes'>) {
  const dia = r.dia_mes === 31 ? 'no último dia' : `no dia ${r.dia_mes ?? 1}`
  if (r.frequencia === 'diaria') return 'Todo dia útil'
  if (r.frequencia === 'mensal') return `Todo mês, ${dia}`
  if (r.frequencia === 'anual') return `Todo ano, ${dia} de ${MESES[(r.mes ?? 1) - 1]}`
  return `Toda semana: ${[...r.dias_semana].sort().map((d) => DIAS[d]).join(', ')}`
}

const ultimoDia = (ano: number, mes: number) => new Date(ano, mes, 0).getDate()

/** Quantas vezes a atividade fixa cai em cada mês do ano (janeiro a dezembro). */
export function vezesPorMes(r: Pick<Rotina, 'frequencia' | 'dias_semana' | 'dia_mes' | 'mes'>, ano: number) {
  return Array.from({ length: 12 }, (_, i) => {
    if (r.frequencia === 'mensal') return 1
    if (r.frequencia === 'anual') return i + 1 === (r.mes ?? 1) ? 1 : 0
    let vezes = 0
    for (let dia = 1; dia <= ultimoDia(ano, i + 1); dia++) {
      const semana = new Date(ano, i, dia).getDay()
      if (r.frequencia === 'diaria' ? semana > 0 && semana < 6 : r.dias_semana.includes(semana)) vezes++
    }
    return vezes
  })
}
