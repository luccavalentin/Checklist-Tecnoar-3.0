import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Copy, Plus } from 'lucide-react'
import { cn, mensagemErro } from '@/lib/utils'
import { usePermissoes } from '@/permissoes/PermissoesProvider'
import { IconeWhatsApp } from '@/componentes/marca/IconeWhatsApp'
import { Aviso } from '@/componentes/ui/Aviso'
import { Botao, BotaoIcone } from '@/componentes/ui/Botao'
import { Alternador, AreaTexto, Campo, Entrada, Segmentado, Selecao } from '@/componentes/ui/Campo'
import { Painel } from '@/componentes/ui/Painel'
import { Selo } from '@/componentes/ui/Selo'
import { Confirmacao, Modal } from '@/componentes/ui/Sobreposicoes'
import { useToast } from '@/componentes/ui/Toast'
import { CHAVE, funcao, rpc, useAcao, usePessoas, useSetores } from './dados'
import { SITUACAO_CANAL, telefoneBonito, type Acesso, type Canal, type Situacao } from './tipos'

const TIPO = { equipe: 'Da equipe', setor: 'Por setor', particular: 'Particular' } as const

export function Numeros({ situacao }: { situacao: Situacao }) {
  const { pode } = usePermissoes()
  const gere = pode('atendimento', 'configurar')
  const pessoas = usePessoas()
  const setores = useSetores()
  const acao = useAcao()
  const [editando, setEditando] = useState<Canal | 'novo' | null>(null)
  const [conectando, setConectando] = useState<{ id: string; nome: string } | null>(null)
  const [saindo, setSaindo] = useState<{ canal: Canal; acao: 'desconectar' | 'remover' } | null>(null)
  const [servidor, setServidor] = useState(false)

  const ativos = situacao.canais.filter((c) => !c.arquivado)
  const oficina = ativos.filter((c) => c.tipo !== 'particular')
  const particulares = ativos.filter((c) => c.tipo === 'particular' && !c.meu)
  const meu = ativos.find((c) => c.tipo === 'particular' && c.meu)
  const pronto = Boolean(situacao.servidor?.pronto)

  const quem = (c: Canal) => {
    if (c.tipo === 'equipe') return 'Toda a equipe de atendimento'
    if (c.tipo === 'particular') return 'Só o dono'
    if (!c.acessos) return 'Setores definidos pela gestão'
    return c.acessos
      .map((a) => {
        const nome = a.setor ? setores.data?.find((s) => s.id === a.setor)?.nome : pessoas.data?.find((p) => p.id === a.usuario)?.nome
        return `${nome ?? '…'}${a.nivel === 'ver' ? ' (só vê)' : ''}`
      })
      .join(', ')
  }

  /** Muda só a chave da IA, mandando de volta o resto como está. */
  const ligarIa = (c: Canal, v: boolean) =>
    acao.mutate({
      fazer: () =>
        rpc('salvar_canal', {
          p_id: c.id, p_nome: c.nome, p_tipo: c.tipo, p_acessos: c.acessos ?? [], p_cor: c.cor, p_ia: v,
          p_orientacao: c.orientacao ?? null, p_provedor: c.provedor, p_ajustes: c.ajustes ?? {},
        }),
      feito: v ? `A IA atende em ${c.nome}` : `A IA parou em ${c.nome}`,
    })

  return (
    <div className="flex flex-col gap-6">
      {gere && !pronto && (
        <Aviso tom="atencao" titulo="Falta ligar o servidor do WhatsApp">
          <span className="flex flex-col items-start gap-3">
            Informe o endereço e a chave da Evolution uma vez. Depois disso, cada número conecta pelo QR Code.
            <Botao variante="neutro" onClick={() => setServidor(true)}>Configurar servidor</Botao>
          </span>
        </Aviso>
      )}

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-ink">Números da oficina</h2>
            <p className="text-sm text-ink-3">Cada número tem as próprias conversas. Só vê quem tem acesso.</p>
          </div>
          {gere && (
            <div className="flex gap-2">
              {pronto && <Botao variante="neutro" onClick={() => setServidor(true)}>Servidor</Botao>}
              <Botao variante="primario" iconeInicio={<Plus />} onClick={() => setEditando('novo')}>Novo número</Botao>
            </div>
          )}
        </div>

        <Painel semPadding className="overflow-hidden">
          {!oficina.length ? (
            <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
              <IconeWhatsApp oficial aria-hidden className="size-9" />
              <p className="text-sm text-ink-3">{gere ? 'Nenhum número cadastrado. Crie quantos precisar: um da equipe, um por setor.' : 'Nenhum número liberado para você.'}</p>
            </div>
          ) : (
            <ul>
              {oficina.map((c) => (
                <li
                  key={c.id}
                  className="grid gap-x-5 gap-y-3 border-t border-line px-4 py-4 first:border-t-0 sm:px-5 md:grid-cols-[minmax(0,1fr)_auto] xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_165px_145px_190px] xl:items-center"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <IconeWhatsApp oficial={c.status === 'conectado'} aria-hidden className={cn('size-7 shrink-0', c.status !== 'conectado' && 'text-ink-3')} />
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-semibold text-ink">{c.nome}</p>
                      <p className="num truncate text-sm text-ink-3">{c.telefone ? telefoneBonito(c.telefone) : c.status === 'conectado' ? 'Aparelho conectado' : 'Sem aparelho'}</p>
                    </div>
                  </div>
                  <div className="min-w-0 text-sm">
                    <p className="text-ink-2">{TIPO[c.tipo]}</p>
                    <p className="truncate text-ink-3" title={quem(c)}>{quem(c)}</p>
                  </div>
                  <div className="text-sm md:text-right xl:text-left">
                    <Selo tom={SITUACAO_CANAL[c.status].tom}>{SITUACAO_CANAL[c.status].rotulo}</Selo>
                    {c.ultimo_erro && <p className="mt-0.5 line-clamp-2 text-[13px] text-crit-ink">{c.ultimo_erro}</p>}
                  </div>
                  <div className="flex items-center gap-2.5 text-sm text-ink-2">
                    {gere ? (
                      <Alternador rotulo={`IA responde em ${c.nome}`} ativo={c.ia_ativa} disabled={acao.isPending} onChange={(v) => ligarIa(c, v)} />
                    ) : null}
                    {c.ia_ativa ? 'IA responde' : 'Sem IA'}
                  </div>
                  {gere && (
                    <div className="flex flex-wrap gap-2 md:justify-end">
                      {c.status === 'conectado' ? (
                        c.provedor === 'evolution' && <Botao tamanho="sm" variante="neutro" onClick={() => setSaindo({ canal: c, acao: 'desconectar' })}>Desconectar</Botao>
                      ) : (
                        <Botao tamanho="sm" variante="neutro" disabled={c.provedor === 'evolution' && !pronto} onClick={() => setConectando(c)}>Conectar</Botao>
                      )}
                      <Botao tamanho="sm" variante="neutro" onClick={() => setEditando(c)}>Editar</Botao>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Painel>
      </section>

      <section className="flex flex-col gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-ink">Meu WhatsApp</h2>
          <p className="max-w-2xl text-sm text-ink-3">
            O seu número particular, para falar com clientes sem trocar de aplicativo. As conversas são só suas: nem a gestão lê, e a IA nunca responde nele.
          </p>
        </div>
        <Painel className="flex flex-wrap items-center gap-4">
          <IconeWhatsApp oficial={meu?.status === 'conectado'} aria-hidden className={cn('size-8 shrink-0', meu?.status !== 'conectado' && 'text-ink-3')} />
          <div className="min-w-0 flex-1 basis-52">
            <p className="text-[15px] font-semibold text-ink">{meu?.status === 'conectado' ? telefoneBonito(meu.telefone) : 'Não conectado'}</p>
            <p className="text-sm text-ink-3">
              {meu?.ultimo_erro ??
                (meu?.status === 'conectado' ? 'Recebendo mensagens'
                : !pronto ? 'A gestão ainda não ligou o servidor do WhatsApp.'
                : !situacao.permite_particular && !meu ? 'A gestão não liberou número particular.'
                : 'Conecte lendo o QR Code com o seu celular.')}
            </p>
          </div>
          {meu?.status === 'conectado' ? (
            <Botao variante="neutro" onClick={() => setSaindo({ canal: meu, acao: 'desconectar' })}>Desconectar</Botao>
          ) : (
            <Botao
              variante="primario"
              disabled={!pronto || (!situacao.permite_particular && !meu) || !pode('atendimento', 'criar')}
              carregando={acao.isPending}
              onClick={() =>
                acao.mutate({ fazer: async () => setConectando({ id: meu?.id ?? (await rpc<string>('meu_numero')), nome: 'Meu WhatsApp' }) })
              }
            >
              Conectar meu WhatsApp
            </Botao>
          )}
          {meu && <Botao variante="destrutivo" onClick={() => setSaindo({ canal: meu, acao: 'remover' })}>Remover</Botao>}
        </Painel>
      </section>

      {gere && particulares.length > 0 && (
        <section className="flex flex-col gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-ink">Particulares da equipe</h2>
            <p className="text-sm text-ink-3">Você vê que existem e pode desligar o de quem saiu. As conversas não aparecem.</p>
          </div>
          <Painel semPadding>
            <ul>
              {particulares.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line px-4 py-3 text-sm first:border-t-0 sm:px-5">
                  <span className="min-w-0 flex-1 truncate font-medium text-ink">{c.dono}</span>
                  <Selo tom={SITUACAO_CANAL[c.status].tom}>{SITUACAO_CANAL[c.status].rotulo}</Selo>
                  <Botao tamanho="sm" variante="destrutivo" onClick={() => setSaindo({ canal: c, acao: 'remover' })}>Desligar</Botao>
                </li>
              ))}
            </ul>
          </Painel>
        </section>
      )}

      {editando && (
        <FormNumero
          canal={editando === 'novo' ? null : editando}
          aoFechar={() => setEditando(null)}
          aoRemover={(c) => {
            setEditando(null)
            setSaindo({ canal: c, acao: 'remover' })
          }}
          aoCriar={(id, nome) => {
            setEditando(null)
            if (pronto) setConectando({ id, nome })
          }}
        />
      )}
      {conectando && <Conectar canal={conectando} aoFechar={() => setConectando(null)} />}
      {servidor && <Servidor situacao={situacao} aoFechar={() => setServidor(false)} />}
      <Confirmacao
        aberto={Boolean(saindo)}
        aoFechar={() => setSaindo(null)}
        carregando={acao.isPending}
        destrutivo
        titulo={saindo?.acao === 'remover' ? `Remover ${saindo.canal.tipo === 'particular' ? 'número particular' : saindo.canal.nome}?` : 'Desconectar o aparelho?'}
        descricao={
          saindo?.acao !== 'remover'
            ? 'As conversas ficam guardadas. Para voltar a receber mensagens, é preciso ler o QR Code de novo.'
            : saindo.canal.tipo === 'particular'
              ? 'O aparelho é desligado e as conversas deste número são apagadas do sistema. Elas continuam no celular do dono.'
              : 'O aparelho é desligado. Se já houve conversas, o histórico fica arquivado para consulta.'
        }
        rotuloConfirmar={saindo?.acao === 'remover' ? 'Remover' : 'Desconectar'}
        aoConfirmar={() =>
          saindo &&
          acao.mutate(
            { fazer: () => funcao('canal', { acao: saindo.acao, canalId: saindo.canal.id }), feito: saindo.acao === 'remover' ? 'Número removido' : 'Aparelho desconectado' },
            { onSettled: () => setSaindo(null) },
          )
        }
      />
    </div>
  )
}

/* ─────────────────────────────────────────────────── cadastro do número */

function FormNumero({
  canal, aoFechar, aoRemover, aoCriar,
}: {
  canal: Canal | null
  aoFechar: () => void
  aoRemover: (c: Canal) => void
  aoCriar: (id: string, nome: string) => void
}) {
  const pessoas = usePessoas()
  const setores = useSetores()
  const acao = useAcao()
  const toast = useToast()
  const [nome, setNome] = useState(canal?.nome ?? '')
  const [tipo, setTipo] = useState<'equipe' | 'setor'>(canal?.tipo === 'setor' ? 'setor' : 'equipe')
  const [acessos, setAcessos] = useState<Acesso[]>(canal?.acessos ?? [])
  const [ia, setIa] = useState(canal?.ia_ativa ?? true)
  const [orientacao, setOrientacao] = useState(canal?.orientacao ?? '')
  const [provedor, setProvedor] = useState(canal?.provedor ?? 'evolution')
  const [numeroId, setNumeroId] = useState(canal?.ajustes?.numero_id ?? '')
  const [segredos, setSegredos] = useState({ access_token: '', app_secret: '', verify_token: '' })

  const nivelDe = (chave: 'setor' | 'usuario', id: string) => acessos.find((a) => a[chave] === id)?.nivel ?? ''
  const mudarNivel = (chave: 'setor' | 'usuario', id: string, nivel: string) =>
    setAcessos((l) => [
      ...l.filter((a) => a[chave] !== id),
      ...(nivel ? [{ setor: chave === 'setor' ? id : null, usuario: chave === 'usuario' ? id : null, nivel: nivel as Acesso['nivel'] }] : []),
    ])
  const pronto = nome.trim() && (tipo === 'equipe' || acessos.length) && (provedor !== 'meta' || numeroId.trim())
  const webhook = canal?.webhook_token && `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/atendimento-webhook/meta/${canal.webhook_token}`

  function salvar() {
    acao.mutate({
      fazer: async () => {
        const id = await rpc<string>('salvar_canal', {
          p_id: canal?.id ?? null, p_nome: nome, p_tipo: tipo, p_acessos: tipo === 'setor' ? acessos : [], p_cor: canal?.cor ?? null, p_ia: ia,
          p_orientacao: orientacao, p_provedor: provedor,
          p_ajustes: provedor === 'meta' ? { ...canal?.ajustes, numero_id: numeroId.trim() } : {}, p_segredos: segredos,
        })
        if (canal) aoFechar()
        else aoCriar(id, nome.trim())
      },
      // Número novo segue direto para o QR Code; aviso em cima dele só atrapalha.
      feito: canal ? 'Número salvo' : undefined,
    })
  }

  const linha = (chave: 'setor' | 'usuario', id: string, rotulo: string) => (
    <li key={id} className="flex items-center justify-between gap-3 border-t border-line py-1.5 first:border-t-0">
      <span className="min-w-0 truncate text-sm text-ink">{rotulo}</span>
      <div className="w-40 shrink-0">
        <Selecao aria-label={`Acesso de ${rotulo}`} value={nivelDe(chave, id)} onChange={(e) => mudarNivel(chave, id, e.target.value)}>
          <option value="">Sem acesso</option>
          <option value="ver">Só vê</option>
          <option value="atender">Atende</option>
        </Selecao>
      </div>
    </li>
  )

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      largura="lg"
      titulo={canal ? canal.nome : 'Novo número'}
      rodape={
        <>
          {canal && <Botao variante="destrutivo" className="sm:mr-auto" onClick={() => aoRemover(canal)}>Remover número</Botao>}
          <Botao variante="neutro" onClick={aoFechar}>Cancelar</Botao>
          <Botao variante="primario" disabled={!pronto} carregando={acao.isPending} onClick={salvar}>{canal ? 'Salvar' : 'Salvar e conectar'}</Botao>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Campo rotulo="Nome" obrigatorio dica="Como a equipe reconhece este número: Oficina, Financeiro, Plantão.">
          {(p) => <Entrada {...p} value={nome} maxLength={60} onChange={(e) => setNome(e.target.value)} />}
        </Campo>

        <div className="flex flex-col gap-2">
          <span className="lbl">Quem acessa</span>
          <Segmentado
            rotuloGrupo="Quem acessa"
            valor={tipo}
            onChange={setTipo}
            opcoes={[
              { valor: 'equipe', rotulo: 'Toda a equipe' },
              { valor: 'setor', rotulo: 'Setores e pessoas' },
            ]}
          />
          {tipo === 'setor' && (
            <div className="mt-1 grid gap-x-8 gap-y-4 md:grid-cols-2">
              <div>
                <p className="pb-1 text-[13px] text-ink-3">Setores</p>
                <ul>{setores.data?.map((s) => linha('setor', s.id, s.nome))}</ul>
                {setores.data?.some((s) => !s.atendentes && nivelDe('setor', s.id)) && (
                  <p className="pt-2 text-[13px] text-accent-ink">Há setor marcado sem ninguém com permissão de Atendimento. Libere em Funções e Cargos.</p>
                )}
                {setores.data?.length === 0 && <p className="text-sm text-ink-3">Nenhum setor. Cadastre em Tarefas da equipe, Setores e equipe.</p>}
              </div>
              <div>
                <p className="pb-1 text-[13px] text-ink-3">Pessoas</p>
                <ul>{pessoas.data?.map((x) => linha('usuario', x.id, x.nome))}</ul>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="text-sm text-ink">A IA responde neste número</span>
          <Alternador rotulo="A IA responde neste número" ativo={ia} onChange={setIa} />
        </div>
        {ia && (
          <Campo rotulo="Orientação para a IA neste número" dica="Opcional. Vale só aqui e soma com as regras gerais do assistente.">
            {(p) => <AreaTexto {...p} rows={2} value={orientacao} onChange={(e) => setOrientacao(e.target.value)} />}
          </Campo>
        )}

        <Campo rotulo="Tipo de ligação">
          {(p) => (
            <Selecao {...p} value={provedor} onChange={(e) => setProvedor(e.target.value as Canal['provedor'])}>
              <option value="evolution">Aparelho com QR Code</option>
              <option value="meta">API oficial da Meta</option>
            </Selecao>
          )}
        </Campo>
        {provedor === 'meta' && (
          <div className="grid gap-4 md:grid-cols-2">
            <Campo rotulo="Identificador do número" obrigatorio>{(p) => <Entrada {...p} value={numeroId} onChange={(e) => setNumeroId(e.target.value)} />}</Campo>
            {(
              [
                ['access_token', 'Token de acesso'],
                ['app_secret', 'Chave secreta do app'],
                ['verify_token', 'Token de verificação'],
              ] as const
            ).map(([k, r]) => (
              <Campo key={k} rotulo={r} dica={canal?.segredos_salvos?.includes(k) ? 'Já salvo. Em branco, mantém o atual.' : undefined}>
                {(p) => <Entrada {...p} type="password" autoComplete="off" value={segredos[k]} onChange={(e) => setSegredos((s) => ({ ...s, [k]: e.target.value }))} />}
              </Campo>
            ))}
            {webhook && (
              <Campo className="md:col-span-2" rotulo="Endereço para colar no painel da Meta">
                {(p) => (
                  <Entrada
                    {...p}
                    readOnly
                    value={webhook}
                    acaoFim={
                      <BotaoIcone rotulo="Copiar endereço" tamanho="sm" onClick={() => navigator.clipboard.writeText(webhook).then(() => toast.ok('Endereço copiado'))}>
                        <Copy />
                      </BotaoIcone>
                    }
                  />
                )}
              </Campo>
            )}
          </div>
        )}
      </div>
    </Modal>
  )
}

/* ───────────────────────────────────────────────────── ligar o aparelho */

/**
 * QR Code ou código para digitar. O QR do WhatsApp vence em cerca de 40 s; a
 * tela pergunta a situação a cada 5 s e troca o QR sozinha enquanto ninguém lê.
 */
function Conectar({ canal, aoFechar }: { canal: { id: string; nome: string }; aoFechar: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [modo, setModo] = useState<'qr' | 'codigo'>('qr')
  const [telefone, setTelefone] = useState('')
  const [r, setR] = useState<{ qr?: string | null; codigo?: string | null } | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [pedindo, setPedindo] = useState(false)
  const fechar = useRef(aoFechar)
  fechar.current = aoFechar

  const terminou = () => {
    toast.ok('WhatsApp conectado')
    void qc.invalidateQueries({ queryKey: [CHAVE] })
    fechar.current()
  }
  const pedir = async (numero?: string) => {
    setPedindo(true)
    setErro(null)
    try {
      const x = await funcao<{ status: string; qr?: string | null; codigo?: string | null }>('canal', { acao: 'conectar', canalId: canal.id, numero })
      if (x.status === 'conectado') return terminou()
      setR(x)
    } catch (e) {
      setErro(mensagemErro(e))
      setR(null)
    } finally {
      setPedindo(false)
    }
  }
  const agir = useRef({ pedir, terminou })
  agir.current = { pedir, terminou }

  useEffect(() => {
    setR(null)
    if (modo !== 'qr') return
    const t = setTimeout(() => void agir.current.pedir())
    return () => clearTimeout(t)
  }, [modo])

  useEffect(() => {
    if (!r) return
    let vivo = true
    let voltas = 0
    const t = setInterval(async () => {
      voltas++
      const x = await funcao<{ status: string }>('canal', { acao: 'status', canalId: canal.id }).catch(() => null)
      if (!vivo) return
      if (x?.status === 'conectado') {
        vivo = false
        agir.current.terminou()
      } else if (modo === 'qr' && voltas >= 7) {
        vivo = false
        void agir.current.pedir()
      }
    }, 5000)
    return () => {
      vivo = false
      clearInterval(t)
    }
  }, [r, modo, canal.id])

  return (
    <Modal
      aberto
      aoFechar={() => {
        void qc.invalidateQueries({ queryKey: [CHAVE] })
        aoFechar()
      }}
      titulo={`Conectar ${canal.nome}`}
      rodape={<Botao variante="neutro" onClick={aoFechar}>Fechar</Botao>}
    >
      <div className="flex flex-col gap-4">
        <Segmentado
          rotuloGrupo="Como conectar"
          valor={modo}
          onChange={setModo}
          opcoes={[
            { valor: 'qr', rotulo: 'QR Code' },
            { valor: 'codigo', rotulo: 'Código' },
          ]}
        />
        {erro && (
          <Aviso tom="critico" titulo="Não conectou">
            <span className="flex flex-col items-start gap-2">
              {erro}
              {modo === 'qr' && <Botao tamanho="sm" variante="neutro" onClick={() => void pedir()}>Tentar de novo</Botao>}
            </span>
          </Aviso>
        )}
        {modo === 'qr' ? (
          !erro && (
            <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
              <div className="flex size-56 shrink-0 items-center justify-center rounded-lg border border-line bg-white p-2 text-sm text-[#5f6d83]">
                {r?.qr ? <img src={r.qr} alt="QR Code para conectar o WhatsApp" className="size-full" /> : pedindo ? 'Gerando o QR Code…' : 'Sem QR Code'}
              </div>
              <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm text-ink-2">
                <li>Abra o WhatsApp no celular deste número.</li>
                <li>Toque em Aparelhos conectados e depois em Conectar aparelho.</li>
                <li>Aponte a câmera para o código ao lado.</li>
                <li>Esta janela fecha sozinha quando conectar.</li>
              </ol>
            </div>
          )
        ) : (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault()
              void pedir(telefone)
            }}
          >
            <Campo rotulo="Número deste WhatsApp, com DDD" dica="Para quem está com o sistema aberto no próprio celular.">
              {(p) => <Entrada {...p} inputMode="tel" value={telefone} onChange={(e) => setTelefone(e.target.value)} placeholder="(11) 98765-4321" />}
            </Campo>
            {r?.codigo ? (
              <div className="rounded-lg border border-line bg-surface-2 p-4 text-center">
                <p className="num font-display text-2xl font-semibold tracking-[0.12em] text-ink">{r.codigo}</p>
                <p className="mt-1 text-sm text-ink-3">No WhatsApp: Aparelhos conectados, Conectar aparelho, Conectar com número de telefone.</p>
              </div>
            ) : (
              <Botao type="submit" variante="primario" carregando={pedindo} disabled={telefone.replace(/\D/g, '').length < 10}>Gerar código</Botao>
            )}
          </form>
        )}
      </div>
    </Modal>
  )
}

function Servidor({ situacao, aoFechar }: { situacao: Situacao; aoFechar: () => void }) {
  const acao = useAcao()
  const [url, setUrl] = useState(situacao.servidor?.url ?? '')
  const [chave, setChave] = useState('')
  const temChave = Boolean(situacao.servidor?.tem_chave)
  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      titulo="Servidor do WhatsApp"
      descricao="Um servidor só atende todos os números. Cada número cria a própria ligação dentro dele."
      rodape={
        <>
          <Botao variante="neutro" onClick={aoFechar}>Cancelar</Botao>
          <Botao
            variante="primario"
            carregando={acao.isPending}
            disabled={!/^https?:\/\/\S+/.test(url.trim()) || (!temChave && !chave.trim())}
            onClick={() => acao.mutate({ fazer: () => rpc('salvar_servidor', { p_url: url.trim(), p_chave: chave.trim() || null }), feito: 'Servidor salvo' }, { onSuccess: aoFechar })}
          >
            Salvar
          </Botao>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Campo rotulo="Endereço da Evolution" obrigatorio>
          {(p) => <Entrada {...p} type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />}
        </Campo>
        <Campo rotulo="Chave de acesso" obrigatorio={!temChave} dica={temChave ? 'Já salva. Em branco, mantém a atual.' : undefined}>
          {(p) => <Entrada {...p} type="password" autoComplete="off" value={chave} onChange={(e) => setChave(e.target.value)} />}
        </Campo>
      </div>
    </Modal>
  )
}
