import { useEffect, useState } from 'react'
import { ArrowLeft, UserRound } from 'lucide-react'
import { cn, mensagemErro } from '@/lib/utils'
import { useAuth } from '@/auth/AuthProvider'
import { usePermissoes } from '@/permissoes/PermissoesProvider'
import { IconeWhatsApp } from '@/componentes/marca/IconeWhatsApp'
import { Botao, BotaoIcone } from '@/componentes/ui/Botao'
import { EstadoCarregando, EstadoErro } from '@/componentes/ui/Estados'
import { Compositor } from './Compositor'
import { Foto } from './Conversas'
import { rpc, useAcao, useHistorico, usePessoas } from './dados'
import { Ficha } from './Ficha'
import { LinhaDoTempo } from './LinhaDoTempo'
import { nomeContato, type Conversa, type Mensagem, type Situacao } from './tipos'

const PAGINA = 60

export function PainelConversa({ conversa: c, situacao, aoVoltar }: { conversa: Conversa; situacao: Situacao; aoVoltar: () => void }) {
  const { usuario } = useAuth()
  const { pode } = usePermissoes()
  const acao = useAcao()
  const pessoas = usePessoas()
  const [quantas, setQuantas] = useState(PAGINA)
  const [ficha, setFicha] = useState(false)
  const [respondendo, setRespondendo] = useState<Mensagem | null>(null)
  const historico = useHistorico(c.id, quantas)

  const canal = situacao.canais.find((k) => k.id === c.canal_id)
  const responsavel = pessoas.data?.find((p) => p.id === c.responsavel_id)?.nome
  const minha = c.responsavel_id === usuario?.id
  const podeAtender = Boolean(canal?.atendo) && pode('atendimento', 'criar')
  const escreve = podeAtender && (!c.responsavel_id || minha || pode('atendimento', 'aprovar'))

  // Abrir (ou receber mensagem com ela aberta) zera o contador de não lidas.
  useEffect(() => {
    if (c.nao_lidas > 0 && podeAtender && document.visibilityState === 'visible') rpc('marcar_lida', { p_id: c.id }).catch(() => {})
  }, [c.id, c.nao_lidas, podeAtender])

  const andamento =
    c.status === 'concluido' ? 'concluída'
    : c.status === 'ia' ? 'a IA está respondendo'
    : responsavel ? `com ${minha ? 'você' : responsavel}`
    : 'aguardando alguém da equipe'
  const fazer = (nome: string, feito?: string) => acao.mutate({ fazer: () => rpc(nome, { p_id: c.id }), feito })

  return (
    <div className="relative flex h-full min-h-0">
      <section aria-label={`Conversa com ${nomeContato(c.contato)}`} className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex min-h-16 shrink-0 items-center gap-2 border-b border-line px-2 py-2 sm:gap-3 sm:px-4">
          <BotaoIcone rotulo="Voltar para as conversas" onClick={aoVoltar} className="max-lg:size-11 lg:hidden">
            <ArrowLeft />
          </BotaoIcone>
          <Foto contato={c.contato} className="max-sm:hidden" />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[15px] font-semibold text-ink">{nomeContato(c.contato)}</h2>
            <p className="flex items-center gap-1.5 text-[13px] text-ink-3">
              <IconeWhatsApp oficial aria-hidden className="size-3.5 shrink-0" />
              <span className="truncate">{canal?.nome ?? 'WhatsApp'}, {andamento}</span>
            </p>
          </div>
          {podeAtender &&
            (c.status === 'concluido' ? (
              <Botao variante="neutro" carregando={acao.isPending} onClick={() => fazer('reabrir')}>Reabrir</Botao>
            ) : minha ? (
              <Botao variante="neutro" carregando={acao.isPending} onClick={() => fazer('concluir', 'Conversa concluída')}>Concluir</Botao>
            ) : (
              <Botao variante="primario" carregando={acao.isPending} onClick={() => fazer('assumir', 'Conversa assumida')}>Assumir</Botao>
            ))}
          <BotaoIcone rotulo="Dados do contato" aria-expanded={ficha} onClick={() => setFicha((v) => !v)} className="max-lg:size-11 min-[1240px]:hidden">
            <UserRound />
          </BotaoIcone>
        </header>

        {historico.isLoading ? (
          <div className="flex-1 bg-canvas"><EstadoCarregando /></div>
        ) : !historico.data ? (
          <div className="flex-1 bg-canvas">
            <EstadoErro descricao={mensagemErro(historico.error)} aoTentarNovamente={() => void historico.refetch()} />
          </div>
        ) : (
          <LinhaDoTempo
            mensagens={historico.data.mensagens}
            eventos={historico.data.eventos}
            temMais={historico.data.mensagens.length >= quantas}
            aoCarregarMais={() => setQuantas((n) => n + PAGINA)}
            escreve={escreve}
            nomeDe={(id) => pessoas.data?.find((p) => p.id === id)?.nome}
            aoResponder={setRespondendo}
          />
        )}

        {canal && canal.status !== 'conectado' && (
          <p className="shrink-0 border-t border-line bg-accent-soft px-4 py-2 text-[13.5px] text-accent-ink">
            {canal.nome} está fora do ar. As mensagens só saem depois de reconectar o número.
          </p>
        )}
        {escreve ? (
          <Compositor conversa={c} respondendo={respondendo} aoCancelarResposta={() => setRespondendo(null)} />
        ) : (
          <p className="shrink-0 border-t border-line px-4 py-4 text-center text-sm text-ink-3">
            {podeAtender ? `Esta conversa está com ${responsavel ?? 'outra pessoa'}. Assuma para responder.` : 'Você acompanha este número, mas não responde por ele.'}
          </p>
        )}
      </section>

      <aside
        aria-label="Dados do contato"
        className={cn(
          'w-[310px] shrink-0 overflow-y-auto border-l border-line bg-surface min-[1240px]:block 2xl:w-[350px]',
          ficha ? 'max-[1239px]:absolute max-[1239px]:inset-y-0 max-[1239px]:right-0 max-[1239px]:z-10 max-[1239px]:w-full max-[1239px]:shadow-e3 sm:max-[1239px]:w-[360px]' : 'hidden',
        )}
      >
        <Ficha conversa={c} situacao={situacao} podeAtender={podeAtender} aoFechar={() => setFicha(false)} />
      </aside>
    </div>
  )
}
