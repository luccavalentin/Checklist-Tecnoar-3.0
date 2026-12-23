import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { Pencil, Plus, Save } from 'lucide-react'
import { mensagemErro } from '@/lib/utils'
import { UFS, data as fmtData, mascaraCNPJ, numeroBR, somenteDigitos, validarCNPJ } from '@/lib/formatos'
import { usePermissoes } from '@/permissoes/PermissoesProvider'
import { CabecalhoPagina, CabecalhoPainel, Painel } from '@/componentes/ui/Painel'
import { Botao } from '@/componentes/ui/Botao'
import { Campo, Entrada, Selecao } from '@/componentes/ui/Campo'
import { Aviso } from '@/componentes/ui/Aviso'
import { Etiqueta } from '@/componentes/ui/Selo'
import { EstadoCarregando, EstadoErro, EstadoSemPermissao, EstadoVazio } from '@/componentes/ui/Estados'
import { useToast } from '@/componentes/ui/Toast'
import { gravarEmpresaFiscal, lerEmpresaFiscal, listarTributosVigencia } from '@/fiscal/dados'
import {
  EXPLICACAO_SPLIT,
  ROTULOS_REGIME,
  ROTULOS_SPLIT,
  type ProcedimentoSplit,
  type RegimeTributario,
  type TributoVigencia,
} from '@/tipos/fiscal'
import { EditorVigencia } from './EditorVigencia'
import { ClassificacoesFiscais } from './ClassificacoesFiscais'
import { PendenciasFiscais } from './PendenciasFiscais'

const TITULO = 'Identidade Fiscal'

interface Formulario {
  cnpj: string
  razao_social: string
  regime: '' | RegimeTributario
  regime_desde: string
  inscricao_municipal: string
  municipio: string
  uf: string
  procedimento_split: ProcedimentoSplit
  ibs_cbs_por_fora_desde: string
}

const VAZIO: Formulario = {
  cnpj: '',
  razao_social: '',
  regime: '',
  regime_desde: '',
  inscricao_municipal: '',
  municipio: '',
  uf: '',
  procedimento_split: 'nenhum',
  ibs_cbs_por_fora_desde: '',
}

/** Alíquota como ela é lida na tabela; nula quer dizer "ainda não fixada". */
function aliquota(v: number | null): string {
  return v === null || v === undefined ? 'ainda não fixada' : `${numeroBR(v, 2)} %`
}

function periodo(de: string, ate: string | null): string {
  return ate ? `${fmtData(de)} a ${fmtData(ate)}` : `a partir de ${fmtData(de)}`
}

/**
 * Identidade fiscal da Tecnoar e as alíquotas que valem para cada período.
 *
 * Os campos nascem em branco de propósito: CNPJ, razão social e regime são
 * fatos que só a Tecnoar e a contabilidade dela têm. Enquanto estiverem vazios
 * a tela diz que falta, em vez de mostrar um palpite.
 */
export function IdentidadeFiscal() {
  const { pode, carregando: carregandoPermissoes } = usePermissoes()
  const qc = useQueryClient()
  const toast = useToast()
  const [erro, setErro] = useState<string | null>(null)
  /* `undefined`: editor fechado; `null`: vigência nova; objeto: alterando. */
  const [vigenciaEditada, setVigenciaEditada] = useState<TributoVigencia | null | undefined>(undefined)

  const podeVer = pode('fiscal', 'visualizar')
  const podeConfigurar = pode('fiscal', 'configurar')

  const empresa = useQuery({
    queryKey: ['empresa-fiscal'],
    enabled: podeVer,
    queryFn: lerEmpresaFiscal,
  })

  const vigencias = useQuery({
    queryKey: ['tributos-vigencia'],
    enabled: podeVer,
    queryFn: listarTributosVigencia,
  })

  const form = useForm<Formulario>({ defaultValues: VAZIO })
  const { reset } = form

  useEffect(() => {
    const d = empresa.data
    if (!d) return
    reset({
      cnpj: d.cnpj ? mascaraCNPJ(d.cnpj) : '',
      razao_social: d.razao_social ?? '',
      regime: d.regime ?? '',
      regime_desde: d.regime_desde ?? '',
      inscricao_municipal: d.inscricao_municipal ?? '',
      municipio: d.municipio ?? '',
      uf: d.uf ?? '',
      procedimento_split: d.procedimento_split ?? 'nenhum',
      ibs_cbs_por_fora_desde: d.ibs_cbs_por_fora_desde ?? '',
    })
  }, [empresa.data, reset])

  if (carregandoPermissoes) {
    return (
      <div className="flex flex-col gap-5">
        <CabecalhoPagina titulo={TITULO} />
        <EstadoCarregando />
      </div>
    )
  }

  if (!podeVer) {
    return (
      <div className="flex flex-col gap-5">
        <CabecalhoPagina titulo={TITULO} />
        <EstadoSemPermissao descricao="Ver a identidade fiscal e as alíquotas exige a permissão “Fiscal e tributos · visualizar”." />
      </div>
    )
  }

  if (empresa.isLoading || vigencias.isLoading) {
    return (
      <div className="flex flex-col gap-5">
        <CabecalhoPagina titulo={TITULO} />
        <EstadoCarregando />
      </div>
    )
  }

  if (empresa.isError || vigencias.isError) {
    return (
      <div className="flex flex-col gap-5">
        <CabecalhoPagina titulo={TITULO} />
        <EstadoErro
          descricao={mensagemErro(empresa.error ?? vigencias.error)}
          aoTentarNovamente={() => {
            void empresa.refetch()
            void vigencias.refetch()
          }}
        />
      </div>
    )
  }

  async function salvar(dados: Formulario) {
    setErro(null)

    const cnpj = somenteDigitos(dados.cnpj)
    if (cnpj && !validarCNPJ(cnpj)) {
      setErro('CNPJ inválido. Confira os dígitos antes de salvar.')
      return
    }

    const porFora = dados.regime === 'simples' ? dados.ibs_cbs_por_fora_desde : ''
    if (porFora && !/-(01|07)-01$/.test(porFora)) {
      setErro('A opção de recolher IBS e CBS fora do DAS vale por semestre: começa em 1º de janeiro ou 1º de julho.')
      return
    }

    const texto = (v: string) => {
      const s = v.trim()
      return s ? s : null
    }

    try {
      await gravarEmpresaFiscal({
        cnpj: cnpj ? mascaraCNPJ(cnpj) : null,
        razao_social: texto(dados.razao_social),
        regime: dados.regime || null,
        regime_desde: texto(dados.regime_desde),
        inscricao_municipal: texto(dados.inscricao_municipal),
        municipio: texto(dados.municipio),
        uf: texto(dados.uf)?.toUpperCase() ?? null,
        procedimento_split: dados.procedimento_split,
        ibs_cbs_por_fora_desde: porFora || null,
      })
    } catch (e) {
      setErro(mensagemErro(e))
      return
    }

    await qc.invalidateQueries({ queryKey: ['empresa-fiscal'] })
    void qc.invalidateQueries({ queryKey: ['fiscal-pendencias'] })
    void qc.invalidateQueries({ queryKey: ['debitos-fiscais-mensal'] })
    toast.ok('Identidade fiscal salva')
  }

  /* A tabela concede apenas `update`: sem a linha única não há onde gravar, e
     um formulário aberto aqui prometeria um salvamento que não aconteceria. */
  if (!empresa.data) {
    return (
      <div className="flex flex-col gap-5">
        <CabecalhoPagina titulo={TITULO} />
        <EstadoVazio
          titulo="Registro fiscal não encontrado"
          descricao="A linha única de identidade fiscal não existe neste banco. Ela é criada pela migração da reforma tributária — aplique-a antes de preencher os dados."
        />
      </div>
    )
  }

  const split = form.watch('procedimento_split')
  const regime = form.watch('regime')
  const semRegime = !regime
  const semDestaque = regime === 'mei' || regime === 'nao_contribuinte'

  return (
    <div className="flex flex-col gap-5">
      <form noValidate onSubmit={form.handleSubmit(salvar)} className="flex max-w-4xl flex-col gap-5">
        <CabecalhoPagina
          titulo={TITULO}
          meta={<Etiqueta>IBS e CBS</Etiqueta>}
          acoes={
            podeConfigurar ? (
              <Botao type="submit" variante="primario" iconeInicio={<Save />} carregando={form.formState.isSubmitting}>
                Salvar
              </Botao>
            ) : undefined
          }
        />

        {erro && <Aviso tom="critico">{erro}</Aviso>}

        {!podeConfigurar && (
          <Aviso tom="info" titulo="Somente leitura">
            Alterar a identidade fiscal exige a permissão “Fiscal e tributos · configurar”. Os campos abaixo estão
            travados.
          </Aviso>
        )}

        {semRegime && (
          <Aviso tom="atencao" titulo="O regime tributário ainda não foi informado">
            É o regime que decide se a ordem de serviço destaca IBS e CBS. Enquanto ele estiver em branco, as OS de 2027
            ficam sem esses valores e dizem o motivo.
          </Aviso>
        )}

        <PendenciasFiscais />

        <Painel semPadding>
          <CabecalhoPainel
            titulo="Identificação"
            descricao="Dados que saem no documento fiscal a partir de 01/01/2027."
          />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Campo rotulo="CNPJ">
              {(p) => (
                <Entrada
                  {...p}
                  mono
                  disabled={!podeConfigurar}
                  value={form.watch('cnpj')}
                  onChange={(e) =>
                    form.setValue('cnpj', mascaraCNPJ(e.target.value), {
                      shouldDirty: true,
                    })
                  }
                  placeholder="00.000.000/0000-00"
                />
              )}
            </Campo>
            <Campo rotulo="Razão social">
              {(p) => (
                <Entrada
                  {...p}
                  disabled={!podeConfigurar}
                  {...form.register('razao_social')}
                  placeholder="Não informada"
                />
              )}
            </Campo>
            <Campo rotulo="Inscrição municipal" dica="Usada na NFS-e nacional.">
              {(p) => (
                <Entrada
                  {...p}
                  mono
                  disabled={!podeConfigurar}
                  {...form.register('inscricao_municipal')}
                  placeholder="Não informada"
                />
              )}
            </Campo>
            <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-4">
              <Campo rotulo="Município">
                {(p) => (
                  <Entrada
                    {...p}
                    disabled={!podeConfigurar}
                    {...form.register('municipio')}
                    placeholder="Não informado"
                  />
                )}
              </Campo>
              <Campo rotulo="UF">
                {(p) => (
                  <Selecao {...p} disabled={!podeConfigurar} {...form.register('uf')}>
                    <option value="">—</option>
                    {UFS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </Selecao>
                )}
              </Campo>
            </div>
          </div>
        </Painel>

        <Painel semPadding>
          <CabecalhoPainel
            titulo="Regime e recolhimento"
            descricao="Decidem o crédito do cliente e como o tributo chega ao caixa."
          />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Campo rotulo="Regime tributário">
              {(p) => (
                <Selecao {...p} disabled={!podeConfigurar} {...form.register('regime')}>
                  <option value="">Não informado</option>
                  {(Object.keys(ROTULOS_REGIME) as RegimeTributario[]).map((r) => (
                    <option key={r} value={r}>
                      {ROTULOS_REGIME[r]}
                    </option>
                  ))}
                </Selecao>
              )}
            </Campo>
            <Campo rotulo="No regime desde" dica="Data em que o regime atual passou a valer.">
              {(p) => <Entrada {...p} type="date" disabled={!podeConfigurar} {...form.register('regime_desde')} />}
            </Campo>
            {regime === 'simples' && (
              <Campo
                className="sm:col-span-2"
                rotulo="IBS e CBS fora do DAS desde"
                dica="Só se a Tecnoar optou pelo regime regular de IBS e CBS. Começa em 1º de janeiro ou 1º de julho. Em branco: recolhe dentro do DAS e a OS não destaca."
              >
                {(p) => (
                  <Entrada {...p} type="date" disabled={!podeConfigurar} {...form.register('ibs_cbs_por_fora_desde')} />
                )}
              </Campo>
            )}
            {semDestaque && (
              <p className="text-[13px] leading-relaxed text-ink-3 sm:col-span-2">
                Neste regime as ordens de serviço não destacam IBS e CBS.
              </p>
            )}
            <Campo className="sm:col-span-2" rotulo="Procedimento de split payment" dica={EXPLICACAO_SPLIT[split]}>
              {(p) => (
                <Selecao {...p} disabled={!podeConfigurar} {...form.register('procedimento_split')}>
                  {(Object.keys(ROTULOS_SPLIT) as ProcedimentoSplit[]).map((s) => (
                    <option key={s} value={s}>
                      {ROTULOS_SPLIT[s]}
                    </option>
                  ))}
                </Selecao>
              )}
            </Campo>
          </div>
        </Painel>

        <Painel semPadding>
          <CabecalhoPainel
            titulo="Alíquotas vigentes"
            descricao="Cada número com a fonte. Ao gravar, as OS do período que ainda não foram pagas são recalculadas."
            acao={
              podeConfigurar ? (
                <Botao
                  type="button"
                  variante="neutro"
                  tamanho="sm"
                  iconeInicio={<Plus />}
                  onClick={() => setVigenciaEditada(null)}
                >
                  Nova vigência
                </Botao>
              ) : undefined
            }
          />
          {vigencias.data && vigencias.data.length > 0 ? (
            <ul className="flex flex-col divide-y divide-line">
              {vigencias.data.map((v) => (
                <li key={v.id} className="flex flex-col gap-2 px-5 py-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <span className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-ink">{periodo(v.vigencia_de, v.vigencia_ate)}</span>
                      {podeConfigurar && (
                        <Botao
                          type="button"
                          variante="fantasma"
                          tamanho="sm"
                          iconeInicio={<Pencil />}
                          aria-label={`Alterar a vigência ${periodo(v.vigencia_de, v.vigencia_ate)}`}
                          onClick={() => setVigenciaEditada(v)}
                        >
                          Alterar
                        </Botao>
                      )}
                    </span>
                    <span className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[13px] text-ink-2">
                      <span>
                        IBS <span className="num font-medium text-ink">{aliquota(v.ibs)}</span>
                      </span>
                      <span>
                        CBS <span className="num font-medium text-ink">{aliquota(v.cbs)}</span>
                      </span>
                      {v.cbs_referencia !== null && (
                        <span className="text-ink-3">referência da CBS {aliquota(v.cbs_referencia)}</span>
                      )}
                    </span>
                  </div>
                  <p className="text-[13px] leading-relaxed text-ink-3">{v.fonte}</p>
                  {(v.ibs === null || v.cbs === null) && (
                    <p className="text-[13px] leading-relaxed text-warn-ink">
                      Sem as duas alíquotas, as ordens de serviço deste período não são apuradas — o sistema deixa os
                      valores em branco em vez de registrar zero.
                    </p>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <div className="p-5">
              <EstadoVazio
                compacto
                titulo="Nenhuma alíquota cadastrada"
                descricao="Sem alíquota para a data, nenhuma ordem de serviço é apurada."
              />
            </div>
          )}
        </Painel>
      </form>

      <ClassificacoesFiscais podeConfigurar={podeConfigurar} />

      {/* Fora do formulário da empresa: o envio do editor não pode subir até ele. */}
      <EditorVigencia
        aberto={vigenciaEditada !== undefined}
        vigencia={vigenciaEditada ?? null}
        aoFechar={() => setVigenciaEditada(undefined)}
        aoGravar={() => {
          setVigenciaEditada(undefined)
          void qc.invalidateQueries({ queryKey: ['tributos-vigencia'] })
          void qc.invalidateQueries({ queryKey: ['debitos-fiscais-mensal'] })
          toast.ok('Alíquota gravada')
        }}
      />
    </div>
  )
}
