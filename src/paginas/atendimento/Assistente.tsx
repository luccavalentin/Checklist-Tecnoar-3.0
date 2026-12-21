import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { cn, mensagemErro } from '@/lib/utils'
import { numeroBR } from '@/lib/formatos'
import { usePermissoes } from '@/permissoes/PermissoesProvider'
import { Aviso } from '@/componentes/ui/Aviso'
import { Botao } from '@/componentes/ui/Botao'
import { Alternador, AreaTexto, Campo, Entrada, Segmentado, Selecao } from '@/componentes/ui/Campo'
import { EstadoCarregando, EstadoErro } from '@/componentes/ui/Estados'
import { Painel } from '@/componentes/ui/Painel'
import { Selo } from '@/componentes/ui/Selo'
import { Confirmacao, Modal } from '@/componentes/ui/Sobreposicoes'
import { useToast } from '@/componentes/ui/Toast'
import { CHAVE, conferir, db, funcao, rpc, useAcao, useEtiquetas } from './dados'
import { PRIORIDADES, telefoneBonito, type Etiqueta, type Provedor, type Situacao } from './tipos'

const NOME_PROVEDOR: Record<Provedor, string> = { anthropic: 'Anthropic', openai: 'OpenAI', gemini: 'Google Gemini' }

type Aba = 'regras' | 'empresa' | 'respostas' | 'plantao' | 'simulador'

export function Assistente({ situacao }: { situacao: Situacao }) {
  const { pode } = usePermissoes()
  const gere = pode('atendimento', 'configurar')
  const [aba, setAba] = useState<Aba>(gere ? 'regras' : 'respostas')
  return (
    <div className="flex flex-col gap-5">
      {gere && (
        <div className="max-w-full overflow-x-auto">
          <Segmentado
            rotuloGrupo="Parte do assistente"
            valor={aba}
            onChange={setAba}
            opcoes={[
              { valor: 'regras', rotulo: 'Como atende' },
              { valor: 'empresa', rotulo: 'O que sabe' },
              { valor: 'respostas', rotulo: 'Respostas prontas' },
              { valor: 'plantao', rotulo: 'Plantão e etiquetas' },
              { valor: 'simulador', rotulo: 'Simulador' },
            ]}
          />
        </div>
      )}
      {aba === 'respostas' ? <Respostas /> : aba === 'plantao' ? <PlantaoEtiquetas /> : aba === 'simulador' ? <Simulador /> : <Configuracao parte={aba} situacao={situacao} />}
    </div>
  )
}

/* ───────────────────────────────────────────── regras e base da empresa */

interface Config {
  ia_ativa: boolean
  responde_sozinha: boolean
  nome_assistente: string
  provedor: Provedor | null
  modelo: string | null
  provedor_reserva: Provedor | null
  modelo_reserva: string | null
  contexto: string | null
  tom: string | null
  confianca_minima: number
  max_caracteres: number
  max_respostas_hora: number
  max_tokens_dia: number
  permite_particular: boolean
  base: Record<string, string>
}

const BASE: Array<{ chave: string; rotulo: string; linhas?: number; dica?: string }> = [
  { chave: 'nome', rotulo: 'Nome da empresa' },
  { chave: 'whatsapp', rotulo: 'WhatsApp principal' },
  { chave: 'endereco', rotulo: 'Endereço' },
  { chave: 'mapa', rotulo: 'Link do mapa' },
  { chave: 'horario', rotulo: 'Horário de atendimento', linhas: 2 },
  { chave: 'regioes', rotulo: 'Regiões atendidas', linhas: 2 },
  { chave: 'servicos', rotulo: 'Serviços', linhas: 4 },
  { chave: 'especialidades', rotulo: 'Especialidades', linhas: 4 },
  { chave: 'pagamento', rotulo: 'Formas de pagamento', linhas: 2 },
  { chave: 'prazos', rotulo: 'Prazos médios', linhas: 2 },
  { chave: 'orcamento', rotulo: 'Como funciona o orçamento', linhas: 3 },
  { chave: 'garantia', rotulo: 'Garantia', linhas: 3 },
  { chave: 'bloqueados', rotulo: 'Assuntos que ela não trata', linhas: 3 },
  { chave: 'transferencia', rotulo: 'Quando passar para a equipe', linhas: 3 },
]

function Configuracao({ parte, situacao }: { parte: 'regras' | 'empresa'; situacao: Situacao }) {
  const acao = useAcao()
  const toast = useToast()
  const consulta = useQuery({
    queryKey: [CHAVE, 'config'],
    queryFn: async () => conferir(await db.from('atendimento_config').select('*').eq('id', 1).single()) as unknown as Config,
  })
  const [f, setF] = useState<Config | null>(null)
  const [testando, setTestando] = useState(false)
  useEffect(() => {
    if (consulta.data) setF((a) => a ?? consulta.data)
  }, [consulta.data])

  if (consulta.isLoading) return <EstadoCarregando />
  if (!f) return <EstadoErro descricao={mensagemErro(consulta.error)} aoTentarNovamente={() => void consulta.refetch()} />

  const mudar = <K extends keyof Config>(k: K, v: Config[K]) => setF({ ...f, [k]: v })
  const comChave = situacao.provedores.filter((p) => p.tem_chave)
  const salvar = () => {
    const { ia_ativa, responde_sozinha, nome_assistente, provedor, modelo, provedor_reserva, modelo_reserva, contexto, tom, confianca_minima, max_caracteres, max_respostas_hora, max_tokens_dia, permite_particular, base } = f
    acao.mutate({
      fazer: async () =>
        conferir(
          await db.from('atendimento_config').update({
            ia_ativa, responde_sozinha, nome_assistente, provedor, modelo: modelo?.trim() || null, provedor_reserva, modelo_reserva: modelo_reserva?.trim() || null,
            contexto: contexto?.trim() || null, tom: tom?.trim() || null, confianca_minima, max_caracteres, max_respostas_hora, max_tokens_dia, permite_particular, base,
          }).eq('id', 1).select('id').single(),
        ),
      feito: 'Assistente salvo',
    })
  }
  async function testar() {
    setTestando(true)
    try {
      const r = await funcao<{ ok: boolean; erro: string | null; duracaoMs: number }>('ia', { acao: 'testar', provedor: f!.provedor, modelo: f!.modelo })
      if (r.ok) toast.ok('A IA respondeu', `${numeroBR(r.duracaoMs / 1000, 1)} s`)
      else toast.erro('A IA não respondeu', r.erro ?? '')
    } catch (e) {
      toast.erro('A IA não respondeu', mensagemErro(e))
    } finally {
      setTestando(false)
    }
  }

  const barra = (
    <div className="flex justify-end">
      <Botao variante="primario" carregando={acao.isPending} onClick={salvar}>Salvar</Botao>
    </div>
  )

  if (parte === 'empresa') {
    return (
      <Painel className="flex flex-col gap-5">
        <p className="max-w-2xl text-sm text-ink-3">
          A IA só afirma o que está escrito aqui e nas respostas prontas. Campo vazio, ela diz que vai confirmar com a equipe.
        </p>
        <div className="grid gap-x-6 gap-y-4 lg:grid-cols-2">
          {BASE.map((b) => (
            <Campo key={b.chave} rotulo={b.rotulo}>
              {(p) => {
                const valor = f.base[b.chave] ?? ''
                const ao = (v: string) => mudar('base', { ...f.base, [b.chave]: v })
                return b.linhas ? <AreaTexto {...p} rows={b.linhas} value={valor} onChange={(e) => ao(e.target.value)} /> : <Entrada {...p} value={valor} onChange={(e) => ao(e.target.value)} />
              }}
            </Campo>
          ))}
        </div>
        {barra}
      </Painel>
    )
  }

  const modelos = (qual: 'provedor' | 'provedor_reserva', campoModelo: 'modelo' | 'modelo_reserva', rotulo: string) => (
    <div className="grid gap-4 sm:grid-cols-2">
      <Campo rotulo={rotulo}>
        {(p) => (
          <Selecao
            {...p}
            value={f[qual] ?? ''}
            onChange={(e) => {
              const v = (e.target.value || null) as Provedor | null
              setF({ ...f, [qual]: v, [campoModelo]: situacao.provedores.find((x) => x.provedor === v)?.modelo ?? null })
            }}
          >
            <option value="">{qual === 'provedor' ? 'Escolha' : 'Sem reserva'}</option>
            {situacao.provedores.map((x) => (
              <option key={x.provedor} value={x.provedor} disabled={!x.tem_chave}>{NOME_PROVEDOR[x.provedor]}{x.tem_chave ? '' : ' (sem chave)'}</option>
            ))}
          </Selecao>
        )}
      </Campo>
      <Campo rotulo="Modelo">{(p) => <Entrada {...p} value={f[campoModelo] ?? ''} disabled={!f[qual]} onChange={(e) => mudar(campoModelo, e.target.value)} />}</Campo>
    </div>
  )

  return (
    <div className="grid items-start gap-5 xl:grid-cols-2">
      <Painel className="flex flex-col gap-5">
        {!comChave.length && (
          <Aviso tom="atencao" titulo="Nenhuma IA tem chave">
            Cadastre a chave em <Link to="/inteligencia/tecnoar-ia" className="font-medium text-cyan-ink underline">Tecnoar IA</Link>. O atendimento usa a mesma.
          </Aviso>
        )}
        <Chave rotulo="IA ligada no atendimento" descricao="Desligada, toda conversa vai direto para a equipe." ativo={f.ia_ativa} aoMudar={(v) => mudar('ia_ativa', v)} />
        <Chave
          rotulo="Responde sozinha"
          descricao="Desligada, ela só escreve uma sugestão na conversa, e a equipe decide se envia."
          ativo={f.responde_sozinha}
          aoMudar={(v) => mudar('responde_sozinha', v)}
        />
        <Chave
          rotulo="Permitir WhatsApp particular"
          descricao="Cada pessoa pode conectar o próprio número. A IA nunca responde nele."
          ativo={f.permite_particular}
          aoMudar={(v) => mudar('permite_particular', v)}
        />
        {modelos('provedor', 'modelo', 'IA principal')}
        {modelos('provedor_reserva', 'modelo_reserva', 'IA reserva')}
        <div className="flex flex-wrap justify-between gap-3">
          <Botao variante="neutro" carregando={testando} disabled={!f.provedor} onClick={() => void testar()}>Testar a principal</Botao>
          <Botao variante="primario" carregando={acao.isPending} onClick={salvar}>Salvar</Botao>
        </div>
      </Painel>

      <Painel className="flex flex-col gap-4">
        <Campo rotulo="Como se apresenta">{(p) => <Entrada {...p} value={f.nome_assistente} onChange={(e) => mudar('nome_assistente', e.target.value)} />}</Campo>
        <Campo rotulo="O que contar sobre a empresa">{(p) => <AreaTexto {...p} rows={4} value={f.contexto ?? ''} onChange={(e) => mudar('contexto', e.target.value)} />}</Campo>
        <Campo rotulo="Jeito de falar">{(p) => <AreaTexto {...p} rows={3} value={f.tom ?? ''} onChange={(e) => mudar('tom', e.target.value)} />}</Campo>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo rotulo="Quando responde sem pedir ajuda">
            {(p) => (
              <Selecao {...p} value={String(f.confianca_minima)} onChange={(e) => mudar('confianca_minima', Number(e.target.value))}>
                {[...new Set([0.4, 0.6, 0.8, Number(f.confianca_minima)])].sort().map((v) => (
                  <option key={v} value={v}>{({ 0.4: 'Quase sempre', 0.6: 'Com boa certeza', 0.8: 'Só com muita certeza' } as Record<number, string>)[v] ?? `${Math.round(v * 100)}% de certeza`}</option>
                ))}
              </Selecao>
            )}
          </Campo>
          <Campo rotulo="Tamanho máximo da resposta" dica="Em caracteres">
            {(p) => <Entrada {...p} type="number" min={100} max={4000} value={f.max_caracteres} onChange={(e) => mudar('max_caracteres', Number(e.target.value))} />}
          </Campo>
          <Campo rotulo="Respostas por hora na mesma conversa">
            {(p) => <Entrada {...p} type="number" min={0} value={f.max_respostas_hora} onChange={(e) => mudar('max_respostas_hora', Number(e.target.value))} />}
          </Campo>
          <Campo rotulo="Limite de tokens por dia" dica={`Hoje: ${numeroBR(situacao.tokens_hoje, 0)}`}>
            {(p) => <Entrada {...p} type="number" min={0} step={100000} value={f.max_tokens_dia} onChange={(e) => mudar('max_tokens_dia', Number(e.target.value))} />}
          </Campo>
        </div>
        {barra}
      </Painel>
    </div>
  )
}

function Chave({ rotulo, descricao, ativo, aoMudar }: { rotulo: string; descricao: string; ativo: boolean; aoMudar: (v: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-5">
      <div>
        <p className="text-sm font-medium text-ink">{rotulo}</p>
        <p className="text-sm text-ink-3">{descricao}</p>
      </div>
      <Alternador rotulo={rotulo} ativo={ativo} onChange={aoMudar} />
    </div>
  )
}

/* ─────────────────────────────────────────────── respostas e dúvidas */

interface Resposta { id: string; pergunta: string; resposta: string; ativa: boolean }
interface Duvida { id: string; conversa_id: string | null; pergunta: string; contexto: string | null }

function Respostas() {
  const acao = useAcao()
  const respostas = useQuery({
    queryKey: [CHAVE, 'respostas'],
    queryFn: async () => conferir(await db.from('atendimento_respostas').select('id, pergunta, resposta, ativa').order('created_at', { ascending: false })) as Resposta[],
  })
  const duvidas = useQuery({
    queryKey: [CHAVE, 'duvidas'],
    queryFn: async () =>
      conferir(await db.from('atendimento_duvidas').select('id, conversa_id, pergunta, contexto').eq('status', 'pendente').order('created_at').limit(50)) as Duvida[],
  })
  const [edita, setEdita] = useState<(Partial<Resposta> & { duvida?: Duvida }) | null>(null)
  const [apagando, setApagando] = useState<Resposta | null>(null)

  if (respostas.isLoading || duvidas.isLoading) return <EstadoCarregando />
  if (!respostas.data || !duvidas.data)
    return <EstadoErro descricao={mensagemErro(respostas.error ?? duvidas.error)} aoTentarNovamente={() => { void respostas.refetch(); void duvidas.refetch() }} />

  const salvar = () => {
    if (!edita) return
    const { duvida, id, pergunta = '', resposta = '' } = edita
    acao.mutate(
      {
        fazer: async () => {
          if (duvida) return rpc('responder_duvida', { p_id: duvida.id, p_resposta: resposta, p_pergunta: pergunta })
          const corpo = { pergunta: pergunta.trim(), resposta: resposta.trim(), updated_at: new Date().toISOString() }
          return conferir(await (id ? db.from('atendimento_respostas').update(corpo).eq('id', id) : db.from('atendimento_respostas').insert(corpo)))
        },
        feito: 'Resposta salva',
      },
      { onSuccess: () => setEdita(null) },
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {duvidas.data.length > 0 && (
        <Secao titulo="Perguntas que ela não soube responder" descricao="Responda uma vez e ela passa a usar a sua resposta.">
          {duvidas.data.map((d) => (
            <Linha
              key={d.id}
              titulo={d.pergunta}
              texto={d.contexto}
              acoes={
                <>
                  {d.conversa_id && <Link to={`/atendimento?conversa=${d.conversa_id}`} className="flex min-h-10 items-center px-1 text-[13.5px] text-cyan-ink hover:underline">Ver conversa</Link>}
                  <Botao tamanho="sm" variante="neutro" disabled={acao.isPending} onClick={() => acao.mutate({ fazer: () => rpc('responder_duvida', { p_id: d.id, p_resposta: null }), feito: 'Pergunta descartada' })}>Descartar</Botao>
                  <Botao tamanho="sm" variante="primario" onClick={() => setEdita({ duvida: d, pergunta: d.pergunta, resposta: '' })}>Responder</Botao>
                </>
              }
            />
          ))}
        </Secao>
      )}
      <Secao
        titulo="Respostas prontas"
        descricao="O que ela responde palavra por palavra, sem inventar."
        acao={<Botao variante="primario" iconeInicio={<Plus />} onClick={() => setEdita({})}>Nova resposta</Botao>}
      >
        {respostas.data.length ? (
          respostas.data.map((r) => (
            <Linha
              key={r.id}
              titulo={r.pergunta}
              texto={r.resposta}
              acoes={
                <>
                  <Alternador
                    rotulo={`Usar a resposta: ${r.pergunta}`}
                    ativo={r.ativa}
                    onChange={(v) => acao.mutate({ fazer: async () => conferir(await db.from('atendimento_respostas').update({ ativa: v }).eq('id', r.id)) })}
                  />
                  <Botao tamanho="sm" variante="neutro" onClick={() => setEdita(r)}>Editar</Botao>
                  <Botao tamanho="sm" variante="destrutivo" onClick={() => setApagando(r)}>Apagar</Botao>
                </>
              }
            />
          ))
        ) : (
          <p className="px-5 py-8 text-center text-sm text-ink-3">Nenhuma resposta cadastrada.</p>
        )}
      </Secao>

      <Modal
        aberto={Boolean(edita)}
        aoFechar={() => setEdita(null)}
        titulo={edita?.id ? 'Editar resposta' : 'Nova resposta'}
        rodape={
          <>
            <Botao variante="neutro" onClick={() => setEdita(null)}>Cancelar</Botao>
            <Botao variante="primario" carregando={acao.isPending} disabled={(edita?.pergunta?.trim().length ?? 0) < 3 || !edita?.resposta?.trim()} onClick={salvar}>Salvar</Botao>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Campo rotulo="Pergunta do cliente">{(p) => <Entrada {...p} value={edita?.pergunta ?? ''} onChange={(e) => setEdita({ ...edita, pergunta: e.target.value })} />}</Campo>
          <Campo rotulo="Resposta oficial">{(p) => <AreaTexto {...p} rows={5} value={edita?.resposta ?? ''} onChange={(e) => setEdita({ ...edita, resposta: e.target.value })} />}</Campo>
        </div>
      </Modal>
      <Confirmacao
        aberto={Boolean(apagando)}
        aoFechar={() => setApagando(null)}
        aoConfirmar={() => acao.mutate({ fazer: async () => conferir(await db.from('atendimento_respostas').delete().eq('id', apagando!.id)), feito: 'Resposta apagada' }, { onSettled: () => setApagando(null) })}
        titulo="Apagar esta resposta?"
        descricao="A IA deixa de usar este texto. Não dá para desfazer."
        rotuloConfirmar="Apagar"
        destrutivo
        carregando={acao.isPending}
      />
    </div>
  )
}

function Secao({ titulo, descricao, acao, children }: { titulo: string; descricao: string; acao?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-ink">{titulo}</h2>
          <p className="text-sm text-ink-3">{descricao}</p>
        </div>
        {acao}
      </div>
      <Painel semPadding><div className="divide-y divide-line">{children}</div></Painel>
    </section>
  )
}

function Linha({ titulo, texto, acoes, ponto }: { titulo: string; texto?: string | null; acoes: ReactNode; ponto?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3.5 sm:px-5">
      {ponto && <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: ponto }} />}
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-sm font-medium text-ink">{titulo}</p>
        {texto && <p className="line-clamp-2 text-sm text-ink-3">{texto}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">{acoes}</div>
    </div>
  )
}

/* ──────────────────────────────────────────────── plantão e etiquetas */

interface Plantonista { id: string; nome: string; telefone: string; funcao: string | null; ativo: boolean; ordem: number }

function PlantaoEtiquetas() {
  const acao = useAcao()
  const etiquetas = useEtiquetas()
  const plantao = useQuery({
    queryKey: [CHAVE, 'plantao'],
    queryFn: async () => conferir(await db.from('atendimento_plantao').select('*').order('ordem').order('created_at')) as Plantonista[],
  })
  const [pessoa, setPessoa] = useState<Partial<Plantonista> | null>(null)
  const [etiqueta, setEtiqueta] = useState<Partial<Etiqueta> | null>(null)
  const [apagando, setApagando] = useState<{ tabela: 'atendimento_plantao' | 'atendimento_etiquetas'; id: string; nome: string } | null>(null)

  if (plantao.isLoading || etiquetas.isLoading) return <EstadoCarregando />
  if (!plantao.data || !etiquetas.data)
    return <EstadoErro descricao={mensagemErro(plantao.error ?? etiquetas.error)} aoTentarNovamente={() => { void plantao.refetch(); void etiquetas.refetch() }} />

  const gravar = async (tabela: string, id: string | undefined, corpo: Record<string, unknown>) =>
    conferir(await (id ? db.from(tabela).update(corpo).eq('id', id) : db.from(tabela).insert(corpo)))

  return (
    <div className="flex flex-col gap-6">
      <Secao
        titulo="Plantão de emergência"
        descricao="Quem recebe WhatsApp na hora quando a IA identifica uma emergência."
        acao={<Botao variante="primario" iconeInicio={<Plus />} onClick={() => setPessoa({ ativo: true })}>Incluir pessoa</Botao>}
      >
        {plantao.data.length ? (
          plantao.data.map((p) => (
            <Linha
              key={p.id}
              titulo={p.nome}
              texto={[telefoneBonito(p.telefone), p.funcao].filter(Boolean).join(', ')}
              acoes={
                <>
                  <Selo tom={p.ativo ? 'ok' : 'neutro'}>{p.ativo ? 'De plantão' : 'Fora'}</Selo>
                  <Botao tamanho="sm" variante="neutro" onClick={() => setPessoa(p)}>Editar</Botao>
                  <Botao tamanho="sm" variante="destrutivo" onClick={() => setApagando({ tabela: 'atendimento_plantao', id: p.id, nome: p.nome })}>Tirar</Botao>
                </>
              }
            />
          ))
        ) : (
          <p className="px-5 py-8 text-center text-sm text-ink-3">Ninguém de plantão. Emergência avisa só pelo sistema.</p>
        )}
      </Secao>

      <Secao
        titulo="Etiquetas"
        descricao="Para separar as conversas. A IA também marca as que você permitir."
        acao={<Botao variante="neutro" iconeInicio={<Plus />} onClick={() => setEtiqueta({ cor: '#0091c8', ia_usa: true })}>Nova etiqueta</Botao>}
      >
        {etiquetas.data.length ? (
          etiquetas.data.map((e) => (
            <Linha
              key={e.id}
              ponto={e.cor}
              titulo={e.nome}
              texto={e.descricao}
              acoes={
                <>
                  <span className="text-[13.5px] text-ink-3">{e.ia_usa ? 'A IA pode usar' : 'Só a equipe'}</span>
                  <Botao tamanho="sm" variante="neutro" onClick={() => setEtiqueta(e)}>Editar</Botao>
                  <Botao tamanho="sm" variante="destrutivo" onClick={() => setApagando({ tabela: 'atendimento_etiquetas', id: e.id, nome: e.nome })}>Apagar</Botao>
                </>
              }
            />
          ))
        ) : (
          <p className="px-5 py-8 text-center text-sm text-ink-3">Nenhuma etiqueta.</p>
        )}
      </Secao>

      <Modal
        aberto={Boolean(pessoa)}
        aoFechar={() => setPessoa(null)}
        titulo="Pessoa do plantão"
        rodape={
          <>
            <Botao variante="neutro" onClick={() => setPessoa(null)}>Cancelar</Botao>
            <Botao
              variante="primario"
              carregando={acao.isPending}
              disabled={!pessoa?.nome?.trim() || (pessoa.telefone ?? '').replace(/\D/g, '').length < 10}
              onClick={() =>
                acao.mutate(
                  {
                    fazer: () => gravar('atendimento_plantao', pessoa!.id, { nome: pessoa!.nome!.trim(), telefone: pessoa!.telefone, funcao: pessoa!.funcao?.trim() || null, ativo: pessoa!.ativo ?? true }),
                    feito: 'Plantão salvo',
                  },
                  { onSuccess: () => setPessoa(null) },
                )
              }
            >
              Salvar
            </Botao>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Campo rotulo="Nome" obrigatorio>{(p) => <Entrada {...p} value={pessoa?.nome ?? ''} onChange={(e) => setPessoa({ ...pessoa, nome: e.target.value })} />}</Campo>
          <Campo rotulo="WhatsApp com DDD" obrigatorio>{(p) => <Entrada {...p} inputMode="tel" value={pessoa?.telefone ?? ''} onChange={(e) => setPessoa({ ...pessoa, telefone: e.target.value })} />}</Campo>
          <Campo rotulo="Função">{(p) => <Entrada {...p} value={pessoa?.funcao ?? ''} onChange={(e) => setPessoa({ ...pessoa, funcao: e.target.value })} />}</Campo>
          <Chave rotulo="De plantão agora" descricao="Fora do plantão, não recebe o aviso." ativo={pessoa?.ativo ?? true} aoMudar={(v) => setPessoa({ ...pessoa, ativo: v })} />
        </div>
      </Modal>

      <Modal
        aberto={Boolean(etiqueta)}
        aoFechar={() => setEtiqueta(null)}
        titulo="Etiqueta"
        rodape={
          <>
            <Botao variante="neutro" onClick={() => setEtiqueta(null)}>Cancelar</Botao>
            <Botao
              variante="primario"
              carregando={acao.isPending}
              disabled={!etiqueta?.nome?.trim()}
              onClick={() =>
                acao.mutate(
                  {
                    fazer: () => gravar('atendimento_etiquetas', etiqueta!.id, { nome: etiqueta!.nome!.trim(), cor: etiqueta!.cor, descricao: etiqueta!.descricao?.trim() || null, ia_usa: etiqueta!.ia_usa ?? true }),
                    feito: 'Etiqueta salva',
                  },
                  { onSuccess: () => setEtiqueta(null) },
                )
              }
            >
              Salvar
            </Botao>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-[minmax(0,1fr)_88px] gap-4">
            <Campo rotulo="Nome" obrigatorio>{(p) => <Entrada {...p} value={etiqueta?.nome ?? ''} onChange={(e) => setEtiqueta({ ...etiqueta, nome: e.target.value })} />}</Campo>
            <Campo rotulo="Cor">{(p) => <input {...p} type="color" value={etiqueta?.cor ?? '#0091c8'} onChange={(e) => setEtiqueta({ ...etiqueta, cor: e.target.value })} className="h-10 w-full cursor-pointer rounded-md border border-line-strong bg-inset p-1 max-lg:h-11" />}</Campo>
          </div>
          <Campo rotulo="Quando usar" dica="A IA lê este texto para decidir.">{(p) => <Entrada {...p} value={etiqueta?.descricao ?? ''} onChange={(e) => setEtiqueta({ ...etiqueta, descricao: e.target.value })} />}</Campo>
          <Chave rotulo="A IA pode usar" descricao="Desligada, só a equipe marca." ativo={etiqueta?.ia_usa ?? true} aoMudar={(v) => setEtiqueta({ ...etiqueta, ia_usa: v })} />
        </div>
      </Modal>

      <Confirmacao
        aberto={Boolean(apagando)}
        aoFechar={() => setApagando(null)}
        aoConfirmar={() => acao.mutate({ fazer: async () => conferir(await db.from(apagando!.tabela).delete().eq('id', apagando!.id)), feito: 'Apagado' }, { onSettled: () => setApagando(null) })}
        titulo={`Apagar ${apagando?.nome ?? ''}?`}
        descricao={apagando?.tabela === 'atendimento_etiquetas' ? 'A etiqueta sai de todas as conversas. Não dá para desfazer.' : 'A pessoa deixa de receber os avisos de emergência.'}
        rotuloConfirmar="Apagar"
        destrutivo
        carregando={acao.isPending}
      />
    </div>
  )
}

/* ─────────────────────────────────────────────────────────── simulador */

interface Simulada {
  partes: string[]
  intencao: string
  prioridade: string
  confianca: number
  resumo: string
  duvida: string | null
  encaminharia: boolean
  motivo: string | null
  dados: Array<{ rotulo: string; valor: string }>
  provedor: Provedor
  modelo: string
  duracaoMs: number
}

function Simulador() {
  const [turnos, setTurnos] = useState<Array<{ autor: 'cliente' | 'ia'; texto: string }>>([])
  const [texto, setTexto] = useState('')
  const [ultima, setUltima] = useState<Simulada | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [pensando, setPensando] = useState(false)
  const caixa = useRef<HTMLDivElement>(null)
  useEffect(() => {
    caixa.current?.scrollTo({ top: caixa.current.scrollHeight })
  }, [turnos, pensando])

  async function enviar() {
    const t = texto.trim()
    if (!t || pensando) return
    const novos = [...turnos, { autor: 'cliente' as const, texto: t }]
    setTurnos(novos)
    setTexto('')
    setErro(null)
    setPensando(true)
    try {
      const r = await funcao<Simulada>('ia', { acao: 'simular', turnos: novos })
      setUltima(r)
      setTurnos([...novos, ...r.partes.map((p) => ({ autor: 'ia' as const, texto: p }))])
    } catch (e) {
      setErro(mensagemErro(e))
      setTurnos(turnos)
      setTexto(t)
    } finally {
      setPensando(false)
    }
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <Painel semPadding className="flex h-[min(620px,calc(100dvh-18rem))] min-h-96 flex-col overflow-hidden">
        <div className="flex min-h-12 items-center justify-between gap-3 border-b border-line px-4">
          <p className="text-sm text-ink-3">Escreva como se fosse o cliente. Nada sai para o WhatsApp.</p>
          {turnos.length > 0 && <Botao tamanho="sm" variante="fantasma" onClick={() => { setTurnos([]); setUltima(null); setErro(null) }}>Recomeçar</Botao>}
        </div>
        <div ref={caixa} className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto bg-canvas p-4">
          {turnos.map((t, i) => (
            <p key={i} className={cn('max-w-[85%] rounded-lg border px-3 py-2 text-[14.5px] leading-relaxed wrap-anywhere whitespace-pre-wrap text-ink', t.autor === 'ia' ? 'self-end border-cyan/25 bg-cyan-soft' : 'self-start border-line bg-surface')}>
              {t.texto}
            </p>
          ))}
          {pensando && <p className="self-end text-sm text-ink-3">Escrevendo…</p>}
        </div>
        {erro && <p role="alert" className="border-t border-line px-4 py-2 text-sm text-crit-ink">{erro}</p>}
        <form className="flex gap-2 border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); void enviar() }}>
          <div className="min-w-0 flex-1"><Entrada aria-label="Mensagem do cliente" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Mensagem do cliente" /></div>
          <Botao type="submit" variante="primario" className="h-10" disabled={!texto.trim()} carregando={pensando}>Enviar</Botao>
        </form>
      </Painel>
      <Painel>
        <h2 className="font-display text-[15px] font-semibold text-ink">O que ela entendeu</h2>
        {ultima ? (
          <dl className="mt-3 flex flex-col gap-2.5 text-sm">
            <Item rotulo="Prioridade">{PRIORIDADES.find((p) => p.valor === ultima.prioridade)?.rotulo ?? ultima.prioridade}</Item>
            <Item rotulo="Certeza">{Math.round(ultima.confianca * 100)}%</Item>
            <Item rotulo="Passaria para a equipe">{ultima.encaminharia ? 'Sim' : 'Não'}</Item>
            {ultima.motivo && <Item rotulo="Motivo">{ultima.motivo}</Item>}
            {ultima.duvida && <Item rotulo="Não soube">{ultima.duvida}</Item>}
            {ultima.dados.map((d) => <Item key={d.rotulo} rotulo={d.rotulo}>{d.valor}</Item>)}
            <Item rotulo="Tempo">{numeroBR(ultima.duracaoMs / 1000, 1)} s</Item>
            {ultima.resumo && <p className="border-t border-line pt-3 text-ink-2">{ultima.resumo}</p>}
          </dl>
        ) : (
          <p className="mt-3 text-sm text-ink-3">Mande uma mensagem para ver a análise.</p>
        )}
      </Painel>
    </div>
  )
}

function Item({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="shrink-0 text-ink-3">{rotulo}</dt>
      <dd className="text-right text-ink">{children}</dd>
    </div>
  )
}
