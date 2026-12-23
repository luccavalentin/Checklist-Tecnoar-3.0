import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { mensagemErro } from "@/lib/utils";
import { Botao } from "@/componentes/ui/Botao";
import { AreaTexto, Campo, Entrada } from "@/componentes/ui/Campo";
import { Aviso } from "@/componentes/ui/Aviso";
import { PainelLateral } from "@/componentes/ui/Sobreposicoes";
import { gravarVigencia } from "@/fiscal/dados";
import type { TributoVigencia } from "@/tipos/fiscal";

interface Formulario {
  vigencia_de: string;
  vigencia_ate: string;
  ibs: string;
  cbs: string;
  cbs_referencia: string;
  fonte: string;
}

const VAZIO: Formulario = {
  vigencia_de: "",
  vigencia_ate: "",
  ibs: "",
  cbs: "",
  cbs_referencia: "",
  fonte: "",
};

/** Percentual como a pessoa digita: vírgula ou ponto. Vazio é "ainda não fixada". */
function percentual(v: string, oque: string): number | null {
  const s = v.trim();
  if (!s) return null;
  const n = Number(s.replace("%", "").replace(",", "."));
  if (!Number.isFinite(n) || n < 0 || n > 50)
    throw new Error(`${oque}: informe um percentual entre 0 e 50.`);
  return n;
}

const paraCampo = (v: number | null) =>
  v === null || v === undefined ? "" : String(v).replace(".", ",");

/**
 * Cadastro e alteração de uma vigência de IBS e CBS.
 *
 * A alíquota é dado com fonte, nunca palpite: sem dizer de onde veio o número,
 * não grava. Ao gravar, o banco recalcula as OS do período que ainda não foram
 * pagas — OS paga fica como foi cobrada.
 */
export function EditorVigencia({
  aberto,
  vigencia,
  aoFechar,
  aoGravar,
}: {
  aberto: boolean;
  vigencia: TributoVigencia | null;
  aoFechar: () => void;
  aoGravar: () => void;
}) {
  const form = useForm<Formulario>({ defaultValues: VAZIO });
  const [erro, setErro] = useState<string | null>(null);
  const [gravando, setGravando] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    setErro(null);
    form.reset(
      vigencia
        ? {
            vigencia_de: vigencia.vigencia_de,
            vigencia_ate: vigencia.vigencia_ate ?? "",
            ibs: paraCampo(vigencia.ibs),
            cbs: paraCampo(vigencia.cbs),
            cbs_referencia: paraCampo(vigencia.cbs_referencia),
            fonte: vigencia.fonte,
          }
        : VAZIO,
    );
  }, [aberto, vigencia, form]);

  async function salvar(d: Formulario) {
    setErro(null);
    try {
      if (!d.vigencia_de)
        throw new Error("Informe a data de início da vigência.");
      if (d.vigencia_ate && d.vigencia_ate < d.vigencia_de)
        throw new Error("O fim da vigência não pode vir antes do início.");
      if (d.fonte.trim().length < 5)
        throw new Error(
          "Diga de onde veio a alíquota (lei, resolução do Senado, contabilidade).",
        );
      const campos = {
        vigencia_de: d.vigencia_de,
        vigencia_ate: d.vigencia_ate || null,
        ibs: percentual(d.ibs, "IBS"),
        cbs: percentual(d.cbs, "CBS"),
        cbs_referencia: percentual(d.cbs_referencia, "Referência da CBS"),
        fonte: d.fonte.trim(),
      };
      setGravando(true);
      await gravarVigencia(campos, vigencia?.id);
      aoGravar();
    } catch (e) {
      const m = mensagemErro(e);
      setErro(
        m.includes("duplicate key")
          ? "Já existe uma vigência começando nesta data."
          : m,
      );
    } finally {
      setGravando(false);
    }
  }

  return (
    <PainelLateral
      aberto={aberto}
      aoFechar={aoFechar}
      titulo={vigencia ? "Alterar alíquota" : "Nova vigência"}
      descricao="As OS do período que ainda não foram pagas são recalculadas ao gravar."
      rodape={
        <>
          <Botao variante="neutro" onClick={aoFechar}>
            Cancelar
          </Botao>
          <Botao
            variante="primario"
            carregando={gravando}
            onClick={form.handleSubmit(salvar)}
          >
            Gravar
          </Botao>
        </>
      }
    >
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={form.handleSubmit(salvar)}
      >
        {erro && <Aviso tom="critico">{erro}</Aviso>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo rotulo="Início da vigência" obrigatorio>
            {(p) => (
              <Entrada {...p} type="date" {...form.register("vigencia_de")} />
            )}
          </Campo>
          <Campo
            rotulo="Fim da vigência"
            dica="Em branco: sem data para acabar."
          >
            {(p) => (
              <Entrada {...p} type="date" {...form.register("vigencia_ate")} />
            )}
          </Campo>
          <Campo rotulo="IBS (%)" dica="Em branco: ainda não fixada.">
            {(p) => (
              <Entrada
                {...p}
                mono
                inputMode="decimal"
                placeholder="0,10"
                {...form.register("ibs")}
              />
            )}
          </Campo>
          <Campo rotulo="CBS (%)" dica="Em branco: ainda não fixada.">
            {(p) => (
              <Entrada
                {...p}
                mono
                inputMode="decimal"
                placeholder="10,40"
                {...form.register("cbs")}
              />
            )}
          </Campo>
          <Campo
            rotulo="Referência da CBS (%)"
            dica="A fixada pelo Senado, se diferente da efetiva."
          >
            {(p) => (
              <Entrada
                {...p}
                mono
                inputMode="decimal"
                {...form.register("cbs_referencia")}
              />
            )}
          </Campo>
        </div>
        <Campo
          rotulo="Fonte"
          obrigatorio
          dica="Lei, resolução do Senado ou orientação da contabilidade."
        >
          {(p) => <AreaTexto {...p} rows={3} {...form.register("fonte")} />}
        </Campo>
        <p className="text-[13px] leading-relaxed text-ink-3">
          Sem IBS e CBS preenchidos, as OS do período não são apuradas: o
          sistema deixa em branco em vez de registrar zero.
        </p>
      </form>
    </PainelLateral>
  );
}
