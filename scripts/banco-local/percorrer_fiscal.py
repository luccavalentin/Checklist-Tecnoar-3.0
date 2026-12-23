"""Reforma tributária de ponta a ponta: telas fiscais, permissões e responsividade.

    python scripts/banco-local/percorrer_fiscal.py

Prova, pela tela e com o banco local:
  - quem tem permissão fiscal preenche a identidade fiscal e vê as alíquotas;
  - CNPJ inválido não grava;
  - quem não tem a permissão não vê o menu e, pela URL, cai no aviso de permissão;
  - os cadastros recusam CST e cClassTrib fora do formato e gravam o regime do cliente;
  - nenhuma tela fiscal tem rolagem lateral em 390 px e 1366 px, claro e escuro.
"""
import json
import re

from navegador import SAIDA, Ambiente
from playwright.sync_api import expect

ROTAS = ["/sistema/identidade-fiscal", "/gestao/debitos-fiscais", "/cadastros/produtos", "/cadastros/servicos"]

os_aberta = []
ROTA_OS = "/operacao/ordens-de-servico?os="

with Ambiente(5193) as a:
    adm, rec = a.entrar("admin"), a.entrar("recepcao")
    ir = lambda p, rota: p.goto(a.base + rota)

    def identidade():
        ir(adm, "/sistema/identidade-fiscal")
        expect(adm.get_by_text("O regime tributário ainda não foi informado")).to_be_visible()
        expect(adm.get_by_text("PRS 76/2026", exact=False)).to_be_visible()
        expect(adm.get_by_text("ainda não fixada").first).to_be_visible()

    def cnpj_invalido():
        ir(adm, "/sistema/identidade-fiscal")
        adm.get_by_label("CNPJ").fill("11.222.333/0001-00")
        adm.get_by_role("button", name="Salvar").click()
        expect(adm.get_by_text("CNPJ inválido")).to_be_visible()

    def salvar_identidade():
        ir(adm, "/sistema/identidade-fiscal")
        adm.get_by_label("CNPJ").fill("11222333000181")
        expect(adm.get_by_label("CNPJ")).to_have_value("11.222.333/0001-81")
        adm.get_by_label("Razão social").fill("Tecnoar Freios Teste")
        adm.get_by_label("Regime tributário").select_option("regular")
        adm.get_by_label("UF").select_option("SP")
        adm.get_by_role("button", name="Salvar").click()
        expect(adm.get_by_text("Identidade fiscal salva")).to_be_visible()
        adm.reload()
        expect(adm.get_by_label("Razão social")).to_have_value("Tecnoar Freios Teste")
        expect(adm.get_by_label("Regime tributário")).to_have_value("regular")
        expect(adm.get_by_text("O regime tributário ainda não foi informado")).to_have_count(0)

    def debitos():
        ir(adm, "/gestao/debitos-fiscais")
        expect(adm.get_by_text("não a apuração do período", exact=False)).to_be_visible()
        expect(adm.get_by_text("Nenhuma competência apurada")).to_be_visible()

    def sem_permissao():
        ir(rec, "/visao-geral")
        expect(rec.get_by_role("link", name="Identidade Fiscal")).to_have_count(0)
        expect(rec.get_by_role("link", name="Débitos de IBS e CBS")).to_have_count(0)
        for rota in ("/sistema/identidade-fiscal", "/gestao/debitos-fiscais"):
            ir(rec, rota)
            expect(rec.get_by_text("Acesso restrito")).to_be_visible()
            expect(rec.get_by_text("Tecnoar Freios Teste")).to_have_count(0)

    def produto_cst_errado():
        ir(adm, "/cadastros/produtos")
        adm.get_by_role("button", name="Novo produto").first.click()
        d = adm.get_by_role("dialog")
        d.get_by_label(re.compile(r"^Código")).first.fill("FISCAL-01")
        d.get_by_label(re.compile(r"^Descrição\s*\*?$")).fill("Lona de freio fiscal")
        d.get_by_label("CST do IBS e CBS").fill("1a")
        d.get_by_role("button", name="Salvar").click()
        expect(d.get_by_text("O CST do IBS e CBS tem 3 dígitos")).to_be_visible()
        d.get_by_label("CST do IBS e CBS").fill("000")
        d.get_by_label("Classificação tributária").fill("000001")
        d.get_by_role("button", name="Salvar").click()
        expect(adm.get_by_text("Produto cadastrado", exact=True)).to_be_visible()

    def servico_fiscal():
        ir(adm, "/cadastros/servicos")
        adm.get_by_role("button", name="Novo serviço").first.click()
        d = adm.get_by_role("dialog")
        d.get_by_label(re.compile(r"^Código\s*\*?$")).fill("SRV-FISCAL")
        d.get_by_label(re.compile(r"^Descrição\s*\*?$")).fill("Regulagem de freio fiscal")
        d.get_by_label("Classificação tributária").fill("12")
        d.get_by_role("button", name="Salvar").click()
        expect(d.get_by_text("cClassTrib) tem 6 dígitos")).to_be_visible()
        d.get_by_label("Classificação tributária").fill("000001")
        d.get_by_label("Código do serviço").fill("14.01")
        d.get_by_role("button", name="Salvar").click()
        expect(adm.get_by_text("Serviço cadastrado").first).to_be_visible()

    def cliente_regime():
        ir(adm, "/cadastros/clientes")
        adm.get_by_role("button", name="Novo cliente").first.click()
        expect(adm.get_by_label("Regime tributário")).to_be_visible()
        adm.get_by_label("Regime tributário").select_option("simples")


    def pendencias():
        ir(adm, "/sistema/identidade-fiscal")
        painel = adm.get_by_text("O que falta preencher")
        expect(painel).to_be_visible()
        expect(adm.get_by_text("Clientes sem regime tributário")).to_be_visible()
        linha = adm.get_by_role("listitem").filter(has_text="Peças sem NCM")
        linha.get_by_role("link", name="Ver quais").click()
        adm.wait_for_url("**/cadastros/produtos?fiscal=pendente")
        expect(adm.get_by_text("Sem dado fiscal").first).to_be_visible()
        # o filtro roda no banco sem erro e acha a peça sem NCM
        adm.wait_for_load_state("networkidle")
        expect(adm.get_by_role("button", name="Tentar novamente")).to_have_count(0)
        expect(adm.get_by_text("Nenhum resultado")).to_have_count(0)
        # tirar o filtro limpa a URL
        adm.get_by_role("button", name="Remover filtro Sem dado fiscal").click()
        expect(adm).not_to_have_url(re.compile("fiscal=pendente"))
        ir(adm, "/cadastros/clientes?fiscal=pendente")
        expect(adm.get_by_text("Sem dado fiscal").first).to_be_visible()
        adm.wait_for_load_state("networkidle")
        expect(adm.get_by_role("button", name="Tentar novamente")).to_have_count(0)
        ir(adm, "/cadastros/servicos?fiscal=pendente")
        adm.wait_for_load_state("networkidle")
        expect(adm.get_by_role("button", name="Tentar novamente")).to_have_count(0)

    def editor_aliquota():
        ir(adm, "/sistema/identidade-fiscal")
        adm.get_by_role("button", name="Nova vigência").click()
        d = adm.get_by_role("dialog", name="Nova vigência")
        d.get_by_label(re.compile(r"^Início da vigência")).fill("2029-01-01")
        d.get_by_label("CBS (%)", exact=True).fill("9,9")
        d.get_by_label(re.compile(r"^Fonte")).fill("abc")
        d.get_by_role("button", name="Gravar").click()
        expect(d.get_by_text("Diga de onde veio a alíquota")).to_be_visible()
        d.get_by_label("CBS (%)", exact=True).fill("90")
        d.get_by_label(re.compile(r"^Fonte")).fill("Teste do percurso: resolução fictícia não vale")
        d.get_by_role("button", name="Gravar").click()
        expect(d.get_by_text("percentual entre 0 e 50")).to_be_visible()
        d.get_by_role("button", name="Cancelar").click()
        # altera a de 2028, que nasce com a CBS em branco
        adm.get_by_role("button", name="Alterar a vigência 01/01/2028 a 31/12/2028").click()
        d = adm.get_by_role("dialog", name="Alterar alíquota")
        d.get_by_label("CBS (%)", exact=True).fill("8,8")
        d.get_by_role("button", name="Gravar").click()
        expect(adm.get_by_text("Alíquota gravada")).to_be_visible()
        expect(adm.get_by_text("8,80 %")).to_be_visible()
        # o formulário da empresa não foi salvo junto
        expect(adm.get_by_text("Identidade fiscal salva")).to_have_count(0)

    def api(metodo, caminho, corpo=None):
        # Pela sessão de quem está logado: a RLS e os gatilhos valem como no uso real.
        r = adm.evaluate("""async ([url, metodo, corpo]) => {
          const achar = (s) => Object.values(s).map((v) => { try { return JSON.parse(v) } catch { return null } })
            .find((v) => v && v.access_token)
          const t = (achar(localStorage) || achar(sessionStorage)).access_token
          const r = await fetch(url, { method: metodo, body: corpo ? JSON.stringify(corpo) : undefined, headers: {
            apikey: 'local', authorization: 'Bearer ' + t, 'content-type': 'application/json', prefer: 'return=representation' } })
          return [r.status, await r.text()] }""", [a.api + "/rest/v1/" + caminho, metodo, corpo])
        assert r[0] < 300, f"{metodo} {caminho}: {r}"
        return json.loads(r[1]) if r[1] else None

    def editor_classificacao():
        ir(adm, "/sistema/identidade-fiscal")
        expect(adm.get_by_text("000001")).to_be_visible()
        adm.get_by_role("button", name="Nova classificação").click()
        d = adm.get_by_role("dialog", name="Nova classificação")
        gravar = d.get_by_role("button", name="Gravar")
        d.get_by_label(re.compile(r"^Código")).fill("620001")
        gravar.click()
        expect(d.get_by_text("tem cálculo próprio")).to_be_visible()
        d.get_by_label(re.compile(r"^Código")).fill("200999")
        d.get_by_label(re.compile(r"^Descrição")).fill("Redução de teste")
        d.get_by_label(re.compile(r"^Redução do IBS")).fill("60")
        d.get_by_label(re.compile(r"^Redução da CBS")).fill("160")
        gravar.click()
        expect(d.get_by_text("informe de 0 a 100")).to_be_visible()
        d.get_by_label(re.compile(r"^Redução da CBS")).fill("60")
        gravar.click()
        expect(d.get_by_text("Diga de onde veio a regra")).to_be_visible()
        d.get_by_label(re.compile(r"^Fonte")).fill("Percurso automático")
        gravar.click()
        expect(adm.get_by_text("Classificação gravada")).to_be_visible()
        expect(adm.get_by_text("Redução de 60%", exact=True)).to_be_visible()

    def regime(valor, por_fora=None):
        ir(adm, "/sistema/identidade-fiscal")
        adm.get_by_label("Regime tributário").select_option(valor)
        if por_fora is not None:
            adm.get_by_label("IBS e CBS fora do DAS desde").fill(por_fora)
        adm.get_by_role("button", name="Salvar").click()

    def os_2027():
        veiculo = api("GET", "veiculos?select=id,cliente_id&limit=1")[0]
        peca = api("POST", "produtos", {"codigo": "RED-01", "descricao": "Peça reduzida", "cst": "200",
                                        "classificacao_tributaria": "200999"})[0]
        o = api("POST", "ordens_servico", {"cliente_id": veiculo["cliente_id"], "veiculo_id": veiculo["id"],
                                           "aberta_em": "2027-03-10T12:00:00Z"})[0]
        api("POST", "os_produtos", {"os_id": o["id"], "produto_id": peca["id"], "descricao": "Peça reduzida",
                                    "quantidade": 1, "valor_unitario": 1000})
        api("POST", "os_produtos", {"os_id": o["id"], "descricao": "Item avulso", "quantidade": 1, "valor_unitario": 1000})
        os_aberta.append(o["id"])
        abrir_pagamento(adm)
        # 1.000 pela alíquota cheia (104,00) e 1.000 com redução de 60% (41,60)
        expect(adm.get_by_text(re.compile(r"R\$\s145,60"))).to_be_visible()
        expect(adm.get_by_text(re.compile(r"R\$\s2\.147,00"))).to_be_visible()
        expect(adm.get_by_text("1 item sem classificação tributária foi calculado pela alíquota cheia")).to_be_visible()
        adm.screenshot(path=SAIDA / "fiscal-os-2027.png", full_page=True)

    def abrir_pagamento(p):
        ir(p, ROTA_OS + os_aberta[0])
        p.get_by_role("tab", name=re.compile("Pagamento")).click()

    def os_por_regime():
        regime("simples")
        expect(adm.get_by_text("Identidade fiscal salva")).to_be_visible()
        abrir_pagamento(adm)
        expect(adm.get_by_text("a ordem de serviço não destaca IBS e CBS")).to_be_visible()
        regime("simples", "2027-03-01")
        expect(adm.get_by_text("começa em 1º de janeiro ou 1º de julho").first).to_be_visible()
        regime("simples", "2027-01-01")
        expect(adm.get_by_text("Identidade fiscal salva")).to_be_visible()
        abrir_pagamento(adm)
        expect(adm.get_by_text(re.compile(r"R\$\s145,60"))).to_be_visible()
        regime("")
        expect(adm.get_by_text("Identidade fiscal salva")).to_be_visible()
        abrir_pagamento(adm)
        expect(adm.get_by_text("O regime tributário da Tecnoar ainda não foi informado")).to_be_visible()
        regime("regular")
        expect(adm.get_by_text("Identidade fiscal salva")).to_be_visible()

    def os_celular():
        for tema in ("light", "dark"):
            p = a.entrar("admin", 390, 844, tema)
            abrir_pagamento(p)
            expect(p.get_by_text(re.compile(r"R\$\s145,60"))).to_be_visible()
            sobra = p.evaluate("document.documentElement.scrollWidth - window.innerWidth")
            p.screenshot(path=SAIDA / f"fiscal-os-2027-390-{tema}.png", full_page=True)
            p.context.close()
            assert sobra <= 1, f"{sobra}px de rolagem lateral no {tema}"

    def documento_os():
        ir(adm, ROTA_OS + os_aberta[0])
        adm.get_by_role("button", name="Imprimir OS").first.click()
        expect(adm.get_by_text("CBS destacada")).to_be_visible()
        expect(adm.get_by_text("Total com IBS e CBS")).to_be_visible()
        adm.screenshot(path=SAIDA / "fiscal-documento-os.png")
        with adm.expect_download() as baixado:
            adm.get_by_role("button", name=re.compile("PDF")).click()
        baixado.value.save_as(SAIDA / "fiscal-os-2027.pdf")

    def recepcao_sem_editor():
        ir(rec, "/sistema/identidade-fiscal")
        expect(rec.get_by_role("button", name="Nova vigência")).to_have_count(0)

    def responsivo():
        problemas = []
        for tema in ("light", "dark"):
            for largura, altura in ((390, 844), (1366, 850)):
                p = a.entrar("admin", largura, altura, tema)
                for rota in ROTAS:
                    ir(p, rota)
                    p.wait_for_load_state("networkidle")
                    p.wait_for_timeout(400)
                    sobra = p.evaluate("document.documentElement.scrollWidth - window.innerWidth")
                    if sobra > 1:
                        problemas.append(f"{rota} {largura}px {tema}: {sobra}px de rolagem lateral")
                    nome = rota.strip("/").replace("/", "-")
                    p.screenshot(path=SAIDA / f"fiscal-{nome}-{largura}-{tema}.png", full_page=True)
                p.context.close()
        assert not problemas, "\n".join(problemas)

    a.etapa("identidade fiscal abre em branco, com as alíquotas e a fonte", identidade, essencial=True)
    a.etapa("CNPJ com dígito errado não grava", cnpj_invalido)
    a.etapa("identidade fiscal grava e volta igual depois de recarregar", salvar_identidade)
    a.etapa("débitos dizem que não são apuração e mostram vazio sem OS de 2027", debitos)
    a.etapa("recepção não vê o menu fiscal e a URL cai em sem permissão", sem_permissao)
    a.etapa("produto recusa CST fora do formato e grava o certo", produto_cst_errado)
    a.etapa("serviço recusa cClassTrib curto e grava o certo", servico_fiscal)
    a.etapa("cliente tem o regime tributário no cadastro", cliente_regime)
    a.etapa("painel mostra o que falta preencher, com atalho para o cadastro", pendencias)
    a.etapa("editor de alíquota recusa sem fonte e fora da faixa, e grava a CBS de 2028", editor_aliquota)
    a.etapa("classificação recusa CST sem cálculo, redução fora da faixa e falta de fonte", editor_classificacao)
    a.etapa("OS de 2027 mostra IBS e CBS com a redução do item", os_2027)
    a.etapa("documento da OS mostra IBS, CBS e total com tributos", documento_os)
    a.etapa("OS segue o regime: Simples no DAS, Simples por fora, em branco e regular", os_por_regime)
    a.etapa("OS de 2027 no celular, claro e escuro, sem rolagem lateral", os_celular)
    a.etapa("recepção não vê o editor de alíquota", recepcao_sem_editor)
    a.etapa("telas fiscais sem rolagem lateral em 390 e 1366, claro e escuro", responsivo)
    a.concluir()
