import { useLayoutEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { mensagemErro } from '@/lib/utils'
import { Botao } from '@/componentes/ui/Botao'
import { AreaTexto, Campo, Entrada } from '@/componentes/ui/Campo'
import { Aviso } from '@/componentes/ui/Aviso'
import { PainelLateral } from '@/componentes/ui/Sobreposicoes'
import { gravarClassificacao } from '@/fiscal/dados'
import type { ClassificacaoTributaria } from '@/tipos/fiscal'

interface Formulario {
  codigo: string
  descricao: string
  reducao_ibs: string
  reducao_cbs: string
  fonte: string
}

const VAZIO: Formulario = { codigo: '', descricao: '', reducao_ibs: '', reducao_cbs: '', fonte: '' }

function reducao(v: string, oque: string): number {
  const n = Number(v.trim().replace('%', '').replace(',', '.'))
  if (!v.trim() || !Number.isFinite(n) || n < 0 || n > 100) throw new Error(`${oque}: informe de 0 a 100.`)
  return n
}

/**
 * Cadastro de uma classificação. Só entram os CST que se resolvem com redução de
 * alíquota; o banco recusa os demais (`classificacoes_cst_calculavel`), porque
 * diferimento, suspensão e monofásico têm conta própria.
 */
export function EditorClassificacao({
  aberto,
  classificacao,
  aoFechar,
  aoGravar,
}: {
  aberto: boolean
  classificacao: ClassificacaoTributaria | null
  aoFechar: () => void
  aoGravar: () => void
}) {
  const form = useForm<Formulario>({ defaultValues: VAZIO })
  const [erro, setErro] = useState<string | null>(null)
  const [gravando, setGravando] = useState(false)

  /* Antes da pintura, pelo mesmo motivo do EditorVigencia. */
  useLayoutEffect(() => {
    if (!aberto) return
    setErro(null)
    form.reset(
      classificacao
        ? {
            codigo: classificacao.codigo,
            descricao: classificacao.descricao,
            reducao_ibs: String(Number(classificacao.reducao_ibs)).replace('.', ','),
            reducao_cbs: String(Number(classificacao.reducao_cbs)).replace('.', ','),
            fonte: classificacao.fonte,
          }
        : VAZIO,
    )
  }, [aberto, classificacao, form])

  const cst = form.watch('codigo').trim().slice(0, 3)

  async function salvar(d: Formulario) {
    setErro(null)
    try {
      const codigo = d.codigo.trim()
      if (!/^\d{6}$/.test(codigo)) throw new Error('A classificação tributária (cClassTrib) tem 6 dígitos, só números.')
      if (!['000', '200', '400', '410'].includes(codigo.slice(0, 3))) {
        throw new Error(
          `O CST ${codigo.slice(0, 3)} tem cálculo próprio, que o sistema ainda não faz. Aqui entram os CST 000, 200, 400 e 410.`,
        )
      }
      if (d.descricao.trim().length < 3) throw new Error('Informe a descrição da classificação.')
      let ibs = codigo.startsWith('000') ? 0 : 100
      let cbs = ibs
      if (codigo.startsWith('200')) {
        ibs = reducao(d.reducao_ibs, 'Redução do IBS')
        cbs = reducao(d.reducao_cbs, 'Redução da CBS')
        if (ibs === 0 && cbs === 0) throw new Error('O CST 200 é de alíquota reduzida: informe a redução.')
      }
      if (d.fonte.trim().length < 5) throw new Error('Diga de onde veio a regra (lei, tabela oficial, contabilidade).')
      setGravando(true)
      await gravarClassificacao(
        { codigo, descricao: d.descricao.trim(), reducao_ibs: ibs, reducao_cbs: cbs, fonte: d.fonte.trim() },
        classificacao?.codigo,
      )
      aoGravar()
    } catch (e) {
      const m = mensagemErro(e)
      setErro(m.includes('duplicate key') ? 'Esta classificação já está cadastrada.' : m)
    } finally {
      setGravando(false)
    }
  }

  return (
    <PainelLateral
      aberto={aberto}
      aoFechar={aoFechar}
      titulo={classificacao ? 'Alterar classificação' : 'Nova classificação'}
      descricao="As OS ainda não pagas que usam esta classificação são recalculadas ao gravar."
      rodape={
        <>
          <Botao variante="neutro" onClick={aoFechar}>
            Cancelar
          </Botao>
          <Botao variante="primario" carregando={gravando} onClick={form.handleSubmit(salvar)}>
            Gravar
          </Botao>
        </>
      }
    >
      <form noValidate className="flex flex-col gap-4" onSubmit={form.handleSubmit(salvar)}>
        {erro && <Aviso tom="critico">{erro}</Aviso>}
        <Campo rotulo="Código (cClassTrib)" obrigatorio dica="6 dígitos. Os três primeiros são o CST.">
          {(p) => (
            <Entrada
              {...p}
              mono
              inputMode="numeric"
              maxLength={6}
              disabled={!!classificacao}
              {...form.register('codigo')}
            />
          )}
        </Campo>
        <Campo rotulo="Descrição" obrigatorio>
          {(p) => <Entrada {...p} maxLength={300} {...form.register('descricao')} />}
        </Campo>
        {cst === '200' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Redução do IBS (%)" obrigatorio dica="60 quer dizer que se paga 40% da alíquota.">
              {(p) => <Entrada {...p} mono inputMode="decimal" {...form.register('reducao_ibs')} />}
            </Campo>
            <Campo rotulo="Redução da CBS (%)" obrigatorio>
              {(p) => <Entrada {...p} mono inputMode="decimal" {...form.register('reducao_cbs')} />}
            </Campo>
          </div>
        )}
        {cst === '000' && <p className="text-[13px] text-ink-3">CST 000: alíquota cheia, sem redução.</p>}
        {(cst === '400' || cst === '410') && (
          <p className="text-[13px] text-ink-3">CST {cst}: o item fica sem IBS e CBS e fora da base de cálculo.</p>
        )}
        <Campo rotulo="Fonte" obrigatorio dica="Lei, tabela oficial ou orientação da contabilidade.">
          {(p) => <AreaTexto {...p} rows={3} {...form.register('fonte')} />}
        </Campo>
      </form>
    </PainelLateral>
  )
}
