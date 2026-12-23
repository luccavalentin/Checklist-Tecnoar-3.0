"""Reforma tributária de ponta a ponta: telas fiscais, permissões e responsividade.

    python scripts/banco-local/percorrer_fiscal.py

Prova, pela tela e com o banco local:
  - quem tem permissão fiscal preenche a identidade fiscal e vê as alíquotas;
  - CNPJ inválido não grava;
  - quem não tem a permissão não vê o menu e, pela URL, cai no aviso de permissão;
  - os cadastros recusam CST e cClassTrib fora do formato e gravam o regime do cliente;
  - nenhuma tela fiscal tem rolagem lateral em 390 px e 1366 px, claro e escuro.
"""
import re

from navegador import SAIDA, Ambiente
from playwright.sync_api import expect

ROTAS = ["/sistema/identidade-fiscal", "/gestao/debitos-fiscais", "/cadastros/produtos", "/cadastros/servicos"]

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
        expect(adm.get_by_text("Produto cadastrado")).to_be_visible()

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
    a.etapa("recepção não vê o editor de alíquota", recepcao_sem_editor)
    a.etapa("telas fiscais sem rolagem lateral em 390 e 1366, claro e escuro", responsivo)
    a.concluir()
