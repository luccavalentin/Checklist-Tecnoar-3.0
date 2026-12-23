import { useCallback, useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Brain, CheckCircle2, ChevronRight, Flag, ListChecks, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { sosIaDenunciar, sosIaPermissao, sosIaPermitir, type MotivoDenunciaIa } from '@/sos/api'
import type { PermissaoIa } from '@/sos/tipos'
import { useSessao } from '../sessao'
import { Arte } from './Arte'
import { ARTE_MOBILE } from './kit3d'
import { BotaoApp, Esqueleto, Faixa, Folha } from './ui'

/**
 * Permissão e denúncia da Tecno IA.
 *
 * Antes da primeira pergunta a pessoa vê o que sai do aparelho e para qual
 * empresa, e decide. O servidor confere de novo (`sos-ia`): sem permissão, a
 * mensagem do cliente não é enviada. Trocou o provedor na central, pergunta
 * outra vez. Dá para voltar atrás no Perfil.
 *
 * Toda resposta da IA pode ser denunciada ali mesmo; a central recebe.
 */

/** Também usada pelo chat, quando o servidor recusa por falta de permissão. */
export const CHAVE_PERMISSAO = ['sos', 'ia-permissao'] as const

const EMPRESA: Record<PermissaoIa['provedor'], string> = {
  gemini: 'Google (Gemini)',
  openai: 'OpenAI (GPT)',
  anthropic: 'Anthropic (Claude)',
}

export function usePermissaoIa() {
  const { usuarioId } = useSessao()
  return useQuery({
    queryKey: [...CHAVE_PERMISSAO, usuarioId],
    queryFn: sosIaPermissao,
    enabled: !!usuarioId,
    staleTime: 60_000,
    retry: 1,
  })
}

function useMudarPermissao() {
  const { usuarioId } = useSessao()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (permitir: boolean) => sosIaPermitir(permitir),
    onSuccess: (p) => qc.setQueryData([...CHAVE_PERMISSAO, usuarioId], p),
  })
}

type Publico = 'cliente' | 'mecanico'

function OQueVai({ provedor, publico }: { provedor: PermissaoIa['provedor']; publico: Publico }) {
  const empresa = EMPRESA[provedor] ?? 'o provedor de IA'
  const itens =
    publico === 'cliente'
      ? ['O que você escreve e as fotos que anexa', 'Seu primeiro nome e os dados do veículo principal', 'Um resumo dos seus últimos serviços na Tecnoar']
      : ['O que você escreve e as fotos que escolhe analisar', 'O veículo, o problema e o histórico do serviço', 'No texto do atendimento, as mensagens do chamado']
  return (
    <div className="flex flex-col gap-3 text-[14.5px] leading-snug text-ink-2">
      <p>
        Para responder, a Tecno IA envia estes dados para <strong className="text-ink">{empresa}</strong>:
      </p>
      <ul className="flex list-disc flex-col gap-1.5 pl-5 marker:text-accent">
        {itens.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
      <p>
        {publico === 'cliente' ? 'Telefone, e-mail, documento e localização não vão.' : 'Nome, telefone, placa e endereço do cliente não são incluídos pelo app.'} Você pode
        mudar de ideia {publico === 'cliente' ? 'na aba Conta' : 'no Perfil'}.{' '}
        <Link to="/privacidade" className="font-semibold text-accent-ink underline underline-offset-2">
          Política de privacidade
        </Link>
      </p>
    </div>
  )
}

/** Fica no lugar da conversa até a pessoa permitir. */
export function PortaoIA({ publico, aoRecusar, children }: { publico: Publico; aoRecusar: () => void; children: ReactNode }) {
  const permissao = usePermissaoIa()
  const mudar = useMudarPermissao()

  if (permissao.data?.permitida) return <>{children}</>
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-4 px-4 pt-5 pb-[calc(2rem+env(safe-area-inset-bottom))]">
      {permissao.isLoading ? (
        <Esqueleto className="h-64" />
      ) : permissao.data ? (
        <section className="sos-native-card flex flex-col gap-4 rounded-[1.55rem] p-5" aria-labelledby="permissao-ia">
          <div className="flex items-center gap-3">
            <Arte src={ARTE_MOBILE.robo} alt="" recuo={<Brain className="size-7 text-accent" />} classeImagem="size-12 shrink-0 object-contain" />
            <h1 id="permissao-ia" className="font-display text-[20px] leading-tight font-bold text-ink">
              Antes de conversar com a Tecno IA
            </h1>
          </div>
          <OQueVai provedor={permissao.data.provedor} publico={publico} />
          {mudar.isError && <Faixa tom="critico">Não foi possível salvar. Confira a internet e tente de novo.</Faixa>}
          <div className="flex flex-col gap-2">
            <BotaoApp tamanho="lg" largo carregando={mudar.isPending} onClick={() => mudar.mutate(true)}>
              Permitir e conversar
            </BotaoApp>
            <BotaoApp variante="fantasma" largo icone={publico === 'cliente' ? ListChecks : undefined} disabled={mudar.isPending} onClick={aoRecusar}>
              {publico === 'cliente' ? 'Não permitir e usar o guia rápido' : 'Agora não'}
            </BotaoApp>
          </div>
        </section>
      ) : (
        <section className="sos-native-card flex flex-col gap-3 rounded-[1.55rem] p-5">
          <p className="text-[14.5px] leading-snug text-ink-2">Não foi possível abrir a Tecno IA agora.</p>
          <BotaoApp variante="neutro" carregando={permissao.isFetching} onClick={() => void permissao.refetch()}>
            Tentar de novo
          </BotaoApp>
          <BotaoApp variante="fantasma" onClick={aoRecusar}>
            {publico === 'cliente' ? 'Usar o guia rápido' : 'Voltar'}
          </BotaoApp>
        </section>
      )}
    </main>
  )
}

/**
 * Para os botões do mecânico (kit, texto, fotos): já permitiu, faz na hora;
 * senão pergunta e, com o sim, continua o que ele pediu.
 */
export function useGarantirPermissaoIa(): { garantir: (acao: () => void) => void; folha: ReactNode } {
  const permissao = usePermissaoIa()
  const mudar = useMudarPermissao()
  const [acao, setAcao] = useState<(() => void) | null>(null)
  const permitida = !!permissao.data?.permitida

  const garantir = useCallback(
    (a: () => void) => {
      if (permitida) return a()
      if (!permissao.data) void permissao.refetch()
      setAcao(() => a)
    },
    [permitida, permissao],
  )

  const folha = (
    <Folha
      porCima
      aberta={!!acao}
      aoFechar={() => setAcao(null)}
      titulo="Usar a Tecno IA neste chamado?"
      rodape={
        <>
          <BotaoApp
            tamanho="lg"
            largo
            disabled={!permissao.data}
            carregando={mudar.isPending || permissao.isFetching}
            onClick={() =>
              mudar.mutate(true, {
                onSuccess: () => {
                  acao?.()
                  setAcao(null)
                },
              })
            }
          >
            Permitir e continuar
          </BotaoApp>
          <BotaoApp variante="fantasma" largo disabled={mudar.isPending} onClick={() => setAcao(null)}>
            Agora não
          </BotaoApp>
        </>
      }
    >
      <div className="flex flex-col gap-3 pb-2">
        {permissao.data && <OQueVai provedor={permissao.data.provedor} publico="mecanico" />}
        {(mudar.isError || permissao.isError) && <Faixa tom="critico">Sem resposta do servidor. Confira a internet e tente de novo.</Faixa>}
      </div>
    </Folha>
  )
  return { garantir, folha }
}

/** Linha do Perfil: mostra a escolha e deixa voltar atrás. */
export function LinhaPermissaoIa({ publico }: { publico: Publico }) {
  const permissao = usePermissaoIa()
  const mudar = useMudarPermissao()
  const [aberta, setAberta] = useState(false)
  if (!permissao.data) return null
  const { permitida, provedor } = permissao.data
  return (
    <>
      <button type="button" onClick={() => setAberta(true)} className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left active:bg-surface-2">
        <Arte src={ARTE_MOBILE.robo} alt="" recuo={<Brain className="size-6 text-accent" />} classeImagem="size-10 shrink-0 object-contain" />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-ink">Dados enviados à Tecno IA</span>
          <span className="block text-[13px] leading-snug text-ink-3">{permitida ? `Permitido para ${EMPRESA[provedor]}` : 'Não permitido'}</span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-ink-3" />
      </button>
      <Folha
        aberta={aberta}
        aoFechar={() => setAberta(false)}
        titulo="Dados enviados à Tecno IA"
        rodape={
          <>
            <BotaoApp
              variante={permitida ? 'perigo' : 'primario'}
              tamanho="lg"
              largo
              carregando={mudar.isPending}
              onClick={() => mudar.mutate(!permitida, { onSuccess: () => setAberta(false) })}
            >
              {permitida ? 'Retirar a permissão' : 'Permitir'}
            </BotaoApp>
            <BotaoApp variante="fantasma" largo onClick={() => setAberta(false)}>
              Fechar
            </BotaoApp>
          </>
        }
      >
        <div className="flex flex-col gap-3 pb-2">
          <OQueVai provedor={provedor} publico={publico} />
          {permitida && (
            <p className="flex items-start gap-2 text-[13.5px] leading-snug text-ink-2">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-ok-ink" />
              {publico === 'cliente' ? 'Sem a permissão, o guia rápido continua funcionando.' : 'Sem a permissão, o atendimento segue normal, só sem as sugestões da IA.'}
            </p>
          )}
          {mudar.isError && <Faixa tom="critico">Não foi possível salvar. Confira a internet e tente de novo.</Faixa>}
        </div>
      </Folha>
    </>
  )
}

/* ── denúncia ───────────────────────────────────────────────────────────── */

const MOTIVOS: Array<[MotivoDenunciaIa, string]> = [
  ['errada', 'Informação errada'],
  ['perigosa', 'Orientação perigosa'],
  ['ofensiva', 'Conteúdo ofensivo'],
  ['outro', 'Outro motivo'],
]

export function DenunciarResposta({ resposta, className }: { resposta: string; className?: string }) {
  const [aberta, setAberta] = useState(false)
  const [motivo, setMotivo] = useState<MotivoDenunciaIa | null>(null)
  const [detalhe, setDetalhe] = useState('')
  const enviar = useMutation({
    mutationFn: () => sosIaDenunciar(resposta, motivo!, detalhe),
    onSuccess: () => setAberta(false),
  })

  if (enviar.isSuccess) {
    return (
      <p role="status" className={cn('flex min-h-9 items-center gap-1.5 text-[12.5px] font-medium text-ok-ink', className)}>
        <CheckCircle2 className="size-4" /> Denúncia enviada à Tecnoar
      </p>
    )
  }
  return (
    <>
      <button type="button" onClick={() => setAberta(true)} className={cn('flex min-h-9 items-center gap-1.5 self-start text-[12.5px] font-medium text-ink-3 active:text-ink', className)}>
        <Flag className="size-3.5" /> Denunciar resposta
      </button>
      <Folha
        porCima
        aberta={aberta}
        aoFechar={() => !enviar.isPending && setAberta(false)}
        titulo="Denunciar esta resposta"
        descricao="A central da Tecnoar recebe a resposta e o motivo."
        rodape={
          <BotaoApp tamanho="lg" largo disabled={!motivo} carregando={enviar.isPending} onClick={() => enviar.mutate()}>
            Enviar denúncia
          </BotaoApp>
        }
      >
        <div className="flex flex-col gap-3 pb-2">
          <div role="radiogroup" aria-label="Motivo" className="flex flex-col gap-2">
            {MOTIVOS.map(([id, rotulo]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={motivo === id}
                onClick={() => setMotivo(id)}
                className={cn(
                  'flex min-h-12 items-center gap-3 rounded-2xl border px-4 text-left text-[15px] font-medium transition-colors',
                  motivo === id ? 'border-accent bg-accent-soft text-ink' : 'border-line bg-surface text-ink-2',
                )}
              >
                <span className={cn('size-4 shrink-0 rounded-full border-2', motivo === id ? 'border-accent bg-accent ring-2 ring-surface ring-inset' : 'border-line-strong')} aria-hidden />
                {rotulo}
              </button>
            ))}
          </div>
          <label className="flex flex-col gap-1.5 text-[13.5px] font-medium text-ink-2">
            Quer explicar? (opcional)
            <textarea
              value={detalhe}
              onChange={(e) => setDetalhe(e.target.value)}
              rows={3}
              maxLength={500}
              className="sos-field w-full resize-none rounded-2xl px-4 py-3 text-[16px] leading-snug text-ink outline-none focus:border-accent focus:ring-4 focus:ring-accent/15"
            />
          </label>
          {enviar.isError && <Faixa tom="critico">{(enviar.error as Error).message || 'Não foi possível enviar. Tente de novo.'}</Faixa>}
        </div>
      </Folha>
    </>
  )
}
