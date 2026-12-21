import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Mic, Paperclip, SendHorizontal, Square, X } from 'lucide-react'
import { cn, mensagemErro } from '@/lib/utils'
import { Botao, BotaoIcone } from '@/componentes/ui/Botao'
import { useToast } from '@/componentes/ui/Toast'
import { CHAVE, conferir, db, funcao, useAcao } from './dados'
import { ROTULO_TIPO } from './LinhaDoTempo'
import type { Conversa, Mensagem } from './tipos'

const LIMITE_MB = 60

const tipoDoArquivo = (mime: string) =>
  mime.startsWith('image/') ? 'imagem' : mime.startsWith('audio/') ? 'audio' : mime.startsWith('video/') ? 'video' : 'documento'

export function Compositor({
  conversa: c, respondendo, aoCancelarResposta,
}: {
  conversa: Conversa
  respondendo: Mensagem | null
  aoCancelarResposta: () => void
}) {
  const rascunho = `tecnoar.atendimento.rascunho.${c.id}`
  const [texto, setTexto] = useState(() => sessionStorage.getItem(rascunho) ?? '')
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [gravador, setGravador] = useState<MediaRecorder | null>(null)
  const seletor = useRef<HTMLInputElement>(null)
  const campo = useRef<HTMLTextAreaElement>(null)
  // A mesma chave numa nova tentativa impede a mensagem de sair duas vezes.
  const chave = useRef(crypto.randomUUID())
  const toast = useToast()
  const acao = useAcao()

  useEffect(() => sessionStorage.setItem(rascunho, texto), [rascunho, texto])
  useEffect(() => {
    if (respondendo) campo.current?.focus()
  }, [respondendo])
  useEffect(() => () => gravador?.stream.getTracks().forEach((t) => t.stop()), [gravador])
  useLayoutEffect(() => {
    const el = campo.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight + 2, 160)}px`
  }, [texto])

  /* Com "responder sozinha" desligado, a IA só escreve o rascunho: a última
     execução guarda o texto, e a equipe decide se usa. */
  const sugestao = useQuery({
    queryKey: [CHAVE, 'sugestao', c.id, c.ultima_mensagem_em],
    enabled: c.ultimo_autor === 'cliente' && c.status !== 'concluido',
    queryFn: async () => {
      const [cfg, ex] = await Promise.all([
        db.from('atendimento_config').select('responde_sozinha').maybeSingle(),
        db.from('atendimento_execucoes').select('resposta, created_at').eq('conversa_id', c.id).eq('ok', true)
          .order('created_at', { ascending: false }).limit(1).maybeSingle(),
      ])
      if (conferir(cfg)?.responde_sozinha !== false) return null
      const e = conferir(ex) as { resposta: string | null; created_at: string } | null
      return e && e.created_at >= (c.ultima_mensagem_em ?? '') ? e.resposta : null
    },
  })

  function escolher(f: File | undefined) {
    if (!f) return
    if (f.size > LIMITE_MB * 1024 * 1024) toast.erro('Arquivo grande demais', `O limite é ${LIMITE_MB} MB.`)
    else setArquivo(f)
  }

  async function gravar() {
    if (gravador) return gravador.stop()
    try {
      const som = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mime = ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported(t))
      const g = new MediaRecorder(som, mime ? { mimeType: mime } : undefined)
      const partes: Blob[] = []
      g.ondataavailable = (e) => {
        if (e.data.size) partes.push(e.data)
      }
      g.onstop = () => {
        setGravador(null)
        const tipo = (g.mimeType || 'audio/webm').split(';')[0]
        if (partes.length) setArquivo(new File(partes, `audio.${tipo.split('/')[1]}`, { type: tipo }))
      }
      g.start()
      setGravador(g)
    } catch {
      toast.erro('Microfone indisponível', 'Libere o microfone para este site e tente de novo.')
    }
  }

  async function enviar() {
    if (enviando || (!texto.trim() && !arquivo)) return
    setEnviando(true)
    try {
      let anexo = null
      if (arquivo) {
        const ext = (arquivo.name.split('.').pop() ?? 'bin').replace(/[^\w]/g, '').slice(0, 8)
        const caminho = `${c.id}/${crypto.randomUUID()}.${ext}`
        const mime = arquivo.type || 'application/octet-stream'
        const { error } = await db.storage.from('atendimento').upload(caminho, arquivo, { contentType: mime })
        if (error) return toast.erro('O arquivo não subiu', mensagemErro(error))
        anexo = { tipo: tipoDoArquivo(mime), caminho, mime, nome: arquivo.name }
      }
      await acao.mutateAsync({
        fazer: () =>
          funcao('mensagens', { acao: 'enviar', conversaId: c.id, texto: texto.trim(), chaveEnvio: chave.current, respondeA: respondendo?.id ?? null, anexo }),
      })
      setTexto('')
      setArquivo(null)
      aoCancelarResposta()
      chave.current = crypto.randomUUID()
    } catch {
      // `useAcao` já mostrou o motivo; o texto fica no campo para tentar de novo.
    } finally {
      setEnviando(false)
      campo.current?.focus()
    }
  }

  return (
    <div
      className="shrink-0 border-t border-line bg-surface p-2.5 sm:p-3"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        escolher(e.dataTransfer.files[0])
      }}
    >
      {sugestao.data && !texto && (
        <div className="mb-2.5 flex items-start gap-3 rounded-md border border-line bg-surface-2 px-3 py-2.5">
          <div className="min-w-0 flex-1">
            <span className="block text-[13px] font-medium text-ink-2">Resposta sugerida</span>
            <p className="line-clamp-3 text-sm text-ink">{sugestao.data}</p>
          </div>
          <Botao
            tamanho="sm"
            variante="neutro"
            onClick={() => {
              setTexto(sugestao.data!)
              campo.current?.focus()
            }}
          >
            Usar
          </Botao>
        </div>
      )}
      {respondendo && <Faixa rotulo="Respondendo" texto={respondendo.texto?.slice(0, 90) || ROTULO_TIPO[respondendo.tipo]} aoTirar={aoCancelarResposta} />}
      {arquivo && <Faixa rotulo="Anexo" texto={arquivo.name} aoTirar={() => setArquivo(null)} />}
      <div className="flex items-end gap-1.5">
        <input
          ref={seletor}
          type="file"
          hidden
          onChange={(e) => {
            escolher(e.target.files?.[0])
            e.target.value = ''
          }}
        />
        <BotaoIcone rotulo="Anexar arquivo" className="max-lg:size-11" onClick={() => seletor.current?.click()}><Paperclip /></BotaoIcone>
        <textarea
          ref={campo}
          rows={1}
          aria-label="Mensagem"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onPaste={(e) => {
            const f = e.clipboardData.files[0]
            if (!f) return
            e.preventDefault()
            escolher(f)
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
            e.preventDefault()
            void enviar()
          }}
          placeholder={gravador ? 'Gravando…' : 'Escreva uma mensagem'}
          className="min-h-10 min-w-0 flex-1 resize-none rounded-md border border-line-strong bg-inset px-3 py-2 text-[15px] leading-relaxed text-ink placeholder:text-ink-3 focus:border-cyan focus:ring-1 focus:ring-cyan focus:outline-none max-lg:min-h-11 max-lg:text-base"
        />
        {texto.trim() || arquivo ? (
          <Botao variante="primario" aria-label="Enviar" className="h-10 px-3.5" carregando={enviando} onClick={() => void enviar()}>
            {!enviando && <SendHorizontal aria-hidden className="size-[18px]" />}
          </Botao>
        ) : (
          <BotaoIcone rotulo={gravador ? 'Parar gravação' : 'Gravar áudio'} className={cn('max-lg:size-11', gravador && 'text-crit')} onClick={() => void gravar()}>
            {gravador ? <Square /> : <Mic />}
          </BotaoIcone>
        )}
      </div>
    </div>
  )
}

function Faixa({ rotulo, texto, aoTirar }: { rotulo: string; texto: string; aoTirar: () => void }) {
  return (
    <div className="mb-2 flex items-center gap-2 border-l-2 border-cyan pl-2.5 text-[13.5px]">
      <span className="font-medium text-ink-2">{rotulo}</span>
      <span className="min-w-0 flex-1 truncate text-ink-3">{texto}</span>
      <BotaoIcone rotulo="Tirar" tamanho="sm" onClick={aoTirar}><X /></BotaoIcone>
    </div>
  )
}
