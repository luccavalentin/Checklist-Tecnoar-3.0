import { useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronLeft, MessageCircle, PhoneCall } from 'lucide-react'
import { WHATSAPP_SOS_PADRAO, linkTelefone, linkWhatsApp } from '@/sos/rotulos'
import { useSessao } from '../sessao'
import { BotaoApp } from '../comum/ui'
import { useInfoPublica } from './dados'

/**
 * Excluir a conta sem ter o app instalado. Rota pública, é o endereço que a
 * Play Store pede e mostra na página do app. A exclusão é a mesma do Perfil:
 * entra, confirma e apaga na hora, sem depender de atendimento. Quem não
 * consegue entrar recupera a senha ou fala com a Tecnoar.
 */
export function ExcluirConta() {
  const navegar = useNavigate()
  const { papel } = useSessao()
  const info = useInfoPublica().data
  const empresa = info?.empresa?.trim() || 'Tecnoar'
  const tel = linkTelefone(info?.telefone)
  const whats = linkWhatsApp(info?.whatsapp ?? WHATSAPP_SOS_PADRAO, 'Olá! Quero excluir minha conta do app SOS Tecnoar e não consigo entrar nela.')
  const equipe = !!papel && ['mecanico', 'equipe', 'equipe_pendente'].includes(papel.papel)

  useEffect(() => {
    const antes = document.title
    document.title = 'Excluir minha conta · SOS Tecnoar'
    return () => {
      document.title = antes
    }
  }, [])

  function voltar() {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
    if (idx > 0) navegar(-1)
    else navegar('/', { replace: true })
  }

  return (
    <div className="sos-app-bg min-h-dvh">
      <header className="mx-auto flex min-h-[3.75rem] max-w-2xl items-center gap-2 px-2 pt-[env(safe-area-inset-top)]">
        <button type="button" aria-label="Voltar" onClick={voltar} className="flex size-11 shrink-0 items-center justify-center rounded-full text-ink hover:bg-surface-2 active:bg-surface-2">
          <ChevronLeft className="size-6" />
        </button>
        <span className="font-display text-[15px] font-semibold text-ink-2">SOS Tecnoar</span>
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-col gap-7 px-5 pt-2 pb-[calc(2.5rem+env(safe-area-inset-bottom))]">
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-[28px] leading-tight font-bold text-ink">Excluir minha conta</h1>
          <p className="max-w-lg text-[15.5px] leading-relaxed text-ink-2">
            Você pode excluir a conta do app SOS Tecnoar, da {empresa}, por esta página, mesmo sem o app instalado. A exclusão é imediata e não pode ser desfeita.
          </p>
        </div>

        {equipe ? (
          <p className="rounded-2xl border border-line bg-surface p-4 text-[14.5px] leading-relaxed text-ink-2">
            Você entrou com uma conta da equipe. Ela é criada e encerrada pela administração da {empresa}; peça a exclusão ao responsável.
          </p>
        ) : (
          <section className="flex flex-col gap-4 rounded-[1.25rem] border border-line bg-surface p-5" aria-labelledby="como-excluir">
            <h2 id="como-excluir" className="font-display text-[18px] font-bold text-ink">
              Como fazer
            </h2>
            <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-[15px] leading-relaxed text-ink-2 marker:font-semibold marker:text-ink">
              <li>Entre com o e-mail e a senha da conta.</li>
              <li>Confira o que será apagado.</li>
              <li>Digite EXCLUIR e confirme.</li>
            </ol>
            <BotaoApp variante="perigo" tamanho="lg" largo onClick={() => navegar('/perfil?excluir=1')}>
              {papel?.papel === 'cliente' ? 'Continuar para a exclusão' : 'Entrar e excluir a conta'}
            </BotaoApp>
            <p className="text-[14px] leading-relaxed text-ink-2">
              Não lembra a senha?{' '}
              <Link to="/esqueci-senha" className="font-semibold text-accent-ink underline underline-offset-2">
                Receba um link para criar outra
              </Link>
              . Com um socorro em andamento, conclua ou cancele antes de excluir.
            </p>
          </section>
        )}

        <section className="flex flex-col gap-2" aria-labelledby="apagado">
          <h2 id="apagado" className="font-display text-[18px] font-bold text-ink">
            O que é apagado na hora
          </h2>
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-[15px] leading-relaxed text-ink-2">
            <li>Seu acesso (e-mail e senha) e o vínculo da conta</li>
            <li>Todo o trajeto de localização dos socorros</li>
            <li>As conversas com a Tecno IA e as denúncias enviadas</li>
            <li>Os contatos de emergência e os links de acompanhamento ativos</li>
            <li>O registro dos aparelhos que recebiam avisos</li>
          </ul>
        </section>

        <section className="flex flex-col gap-2" aria-labelledby="continua">
          <h2 id="continua" className="font-display text-[18px] font-bold text-ink">
            O que continua guardado
          </h2>
          <p className="text-[15px] leading-relaxed text-ink-2">
            Os registros dos serviços prestados (chamados, ordens de serviço, laudos e o cadastro usado neles) ficam com a {empresa} pelo prazo que a lei exige para fins
            fiscais e de garantia, sem ligação com a conta do app. Detalhes na{' '}
            <Link to="/privacidade" className="font-semibold text-accent-ink underline underline-offset-2">
              política de privacidade
            </Link>
            .
          </p>
        </section>

        <section className="flex flex-col gap-3 border-t border-line pt-6" aria-labelledby="sem-acesso">
          <h2 id="sem-acesso" className="font-display text-[18px] font-bold text-ink">
            Perdeu o acesso ao e-mail?
          </h2>
          <p className="text-[15px] leading-relaxed text-ink-2">Peça a exclusão à {empresa}. Vamos confirmar que a conta é sua antes de apagar.</p>
          <div className="flex flex-wrap gap-2">
            {whats && (
              <a href={whats} target="_blank" rel="noreferrer" className="flex min-h-12 items-center gap-2 rounded-2xl border border-line-strong bg-surface px-4 text-[15px] font-semibold text-ink active:scale-[0.98]">
                <MessageCircle className="size-5" /> WhatsApp
              </a>
            )}
            {tel && (
              <a href={tel} className="flex min-h-12 items-center gap-2 rounded-2xl border border-line-strong bg-surface px-4 text-[15px] font-semibold text-ink active:scale-[0.98]">
                <PhoneCall className="size-5" /> {info?.telefone}
              </a>
            )}
          </div>
        </section>
      </main>
    </div>
  )
}
