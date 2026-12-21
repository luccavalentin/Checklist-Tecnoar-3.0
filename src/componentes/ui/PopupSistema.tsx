import { useEffect, useState } from 'react'
import { Copy, ExternalLink, Mail, MessageCircle, Phone } from 'lucide-react'
import { createPortal } from 'react-dom'
import './popup-sistema.css'

type Pedido = { titulo: string; descricao: string; valor: string; href?: string; rotulo?: string; tipo?: 'telefone' | 'whatsapp' | 'email'; finalizar: (valor: boolean) => void }
const ouvintes = new Set<(pedido: Pedido) => void>()

/** Serviço compartilhado pelos dois aplicativos e pelo Checklist. */
export function exibirLinkParaCopiar(valor: string): Promise<boolean> {
  return pedir({ titulo: 'Compartilhar acompanhamento', descricao: 'Copie o link abaixo para enviar a quem vai acompanhar o atendimento.', valor })
}

function pedir(opcoes: Omit<Pedido, 'finalizar'>): Promise<boolean> {
  return new Promise(resolve => {
    const receber = [...ouvintes][0]
    if (!receber) { resolve(false); return }
    receber({ ...opcoes, finalizar: resolve })
  })
}

function contato(href: string): Omit<Pedido, 'finalizar'> | null {
  const url = new URL(href, window.location.href)
  if (url.protocol === 'tel:') return { titulo: 'Ligar para este número?', descricao: 'No celular, a chamada abre no discador. No computador, você pode copiar o número ou abrir um aplicativo de chamadas.', valor: decodeURIComponent(url.pathname), href: url.href, rotulo: 'Abrir chamada', tipo: 'telefone' }
  if (url.protocol === 'mailto:') return { titulo: 'Enviar um e-mail', descricao: 'Copie o endereço ou abra seu aplicativo de e-mail.', valor: decodeURIComponent(url.pathname), href: url.href, rotulo: 'Abrir e-mail', tipo: 'email' }
  if (url.protocol === 'sms:') return { titulo: 'Enviar mensagem SMS', descricao: 'A mensagem será aberta no aplicativo do seu aparelho para você revisar e enviar.', valor: url.pathname, href: url.href, rotulo: 'Abrir mensagem', tipo: 'telefone' }
  if (url.protocol === 'https:' && ['wa.me', 'api.whatsapp.com', 'web.whatsapp.com'].includes(url.hostname)) return { titulo: 'Conversar no WhatsApp', descricao: 'Abra a conversa no WhatsApp ou copie o número para usar depois.', valor: url.hostname === 'wa.me' ? url.pathname.slice(1) : url.searchParams.get('phone') || 'WhatsApp', href: url.href, rotulo: 'Abrir WhatsApp', tipo: 'whatsapp' }
  return null
}

/** Para botões que não são links, preserva o mesmo fluxo de confirmação. */
export function abrirContato(href: string) {
  const opcoes = contato(href)
  if (opcoes) void pedir(opcoes)
}

function Janela({ pedido, fechar }: { pedido: Pedido; fechar: (confirmou: boolean) => void }) {
  const [copiado, setCopiado] = useState(false)
  const [erro, setErro] = useState(false)
  const [dialogo, setDialogo] = useState<HTMLDialogElement | null>(null)
  useEffect(() => {
    if (!dialogo) return
    const anterior = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialogo.showModal()
    return () => { dialogo.close(); document.body.style.overflow = overflow; if (anterior?.isConnected) anterior.focus() }
  }, [dialogo])
  const Icone = pedido.tipo === 'telefone' ? Phone : pedido.tipo === 'email' ? Mail : pedido.tipo === 'whatsapp' ? MessageCircle : ExternalLink
  async function copiar() {
    try { await navigator.clipboard.writeText(pedido.valor); setCopiado(true); setErro(false) }
    catch { setErro(true) }
  }
  return createPortal(
    <dialog ref={setDialogo} className="tec-popup" aria-labelledby="tec-popup-titulo" aria-describedby="tec-popup-descricao" onCancel={e => { e.preventDefault(); e.stopPropagation(); fechar(false) }} onKeyDown={e => {
      e.stopPropagation()
      if (e.key !== 'Tab') return
      const alvos = [...e.currentTarget.querySelectorAll<HTMLElement>('button, a[href], input')].filter(el => el.getClientRects().length)
      const primeiro = alvos[0], ultimo = alvos[alvos.length - 1]
      if (e.shiftKey && document.activeElement === primeiro) { e.preventDefault(); ultimo.focus() }
      else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro.focus() }
    }}>
      <div className="tec-popup-marca"><img src="/brand/tecnoar-negativo.svg" alt="Tecnoar" /><button type="button" aria-label="Fechar" onClick={() => fechar(false)}>×</button></div>
      <div className="tec-popup-conteudo">
        <span className="tec-popup-icone" aria-hidden><Icone size={30} /></span>
        <h2 id="tec-popup-titulo">{pedido.titulo}</h2>
        <p id="tec-popup-descricao">{pedido.descricao}</p>
        <input aria-label={pedido.href ? 'Contato' : 'Link do acompanhamento'} value={pedido.valor} readOnly onFocus={e => e.currentTarget.select()} />
        <p role="status" className="tec-popup-status">{erro ? 'Selecione o texto acima e use a opção Copiar do seu aparelho.' : copiado ? 'Copiado com sucesso.' : '\u00a0'}</p>
        <div className="tec-popup-acoes">
          <button type="button" onClick={() => void copiar()}><Copy size={18} />{copiado ? 'Copiado' : pedido.href ? 'Copiar contato' : 'Copiar link'}</button>
          {pedido.href ? <a href={pedido.href} data-contato-confirmado="true" target={pedido.href.startsWith('https:') ? '_blank' : undefined} rel="noopener noreferrer" onClick={() => fechar(true)}>{pedido.rotulo}<ExternalLink size={17} /></a> : <button type="button" className="tec-popup-primario" onClick={() => fechar(copiado)}>Concluir</button>}
        </div>
      </div>
    </dialog>, document.body,
  )
}

export function PopupsSistema() {
  const [fila, setFila] = useState<Pedido[]>([])
  useEffect(() => {
    const receber = (p: Pedido) => setFila(atual => [...atual, p])
    ouvintes.add(receber)
    const capturar = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
      const link = (e.target as Element)?.closest<HTMLAnchorElement>('a[href]')
      if (!link || link.dataset.contatoConfirmado) return
      const opcoes = contato(link.href)
      if (!opcoes) return
      e.preventDefault()
      void pedir(opcoes)
    }
    document.addEventListener('click', capturar, true)
    return () => { ouvintes.delete(receber); document.removeEventListener('click', capturar, true) }
  }, [])
  const pedido = fila[0]
  return pedido ? <Janela key={pedido.href ?? pedido.valor} pedido={pedido} fechar={confirmou => { pedido.finalizar(confirmou); setFila(atual => atual.slice(1)) }} /> : null
}
