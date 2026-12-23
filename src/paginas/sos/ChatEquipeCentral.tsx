import { useState } from 'react'
import { MessageCircle, Search } from 'lucide-react'
import { useAuth } from '@/auth/AuthProvider'
import { EstadoCarregando, EstadoErro, EstadoVazio } from '@/componentes/ui/Estados'
import { CabecalhoPagina } from '@/componentes/ui/Painel'
import { mensagemErro } from '@/lib/utils'
import { useConversasEquipe, type ConversaEquipe } from '@/sos/chatEquipe'
import { ChatEquipe } from '@/sos/conversa/ChatEquipe'

export function ChatEquipeCentral() {
  const { usuario } = useAuth()
  const lista = useConversasEquipe()
  const [busca, setBusca] = useState('')
  const [aberta, setAberta] = useState<ConversaEquipe | null>(null)
  if (aberta && usuario) return <ChatEquipe id={aberta.id} usuarioId={usuario.id} titulo={aberta.nome} aoVoltar={() => setAberta(null)} />
  const filtradas = (lista.data ?? []).filter(c => c.nome.toLocaleLowerCase('pt-BR').includes(busca.toLocaleLowerCase('pt-BR')))
  return <div className="flex w-full max-w-4xl flex-col gap-5 text-ink">
    <CabecalhoPagina titulo="Chat Tecnoar" />
    <label className="flex h-11 items-center gap-3 rounded-md border border-line-strong focus-within:border-cyan focus-within:ring-3 focus-within:ring-cyan/20 bg-surface px-4"><Search className="size-5 text-ink-3" /><input className="min-w-0 flex-1 bg-transparent py-3 outline-none" placeholder="Buscar por nome" aria-label="Buscar conversas" value={busca} onChange={e => setBusca(e.target.value)} /></label>
    {lista.isPending && <EstadoCarregando />}
    {lista.isError && <EstadoErro descricao={mensagemErro(lista.error)} aoTentarNovamente={() => void lista.refetch()} />}
    {!lista.isPending && !lista.isError && !filtradas.length && <EstadoVazio titulo={busca ? 'Nenhum resultado' : 'Nenhuma conversa'} descricao={busca ? 'Confira o nome digitado.' : 'Quando alguém escrever pelo aplicativo, a conversa aparece aqui.'} />}
    {filtradas.length > 0 && <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">{filtradas.map(c => <li key={c.id}>
      <button className="flex min-h-20 w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-2" onClick={() => setAberta(c)}>
        <span className="flex size-11 shrink-0 items-center justify-center rounded-md bg-surface-2 text-ink-3"><MessageCircle /></span>
        <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{c.nome}</span><span className="mt-1 block text-xs text-ink-3">Última atividade: {new Date(c.atualizado_em).toLocaleString('pt-BR')}</span></span>
        <span className="text-sm text-cyan-ink">Abrir</span>
      </button>
    </li>)}</ul>}
  </div>
}
