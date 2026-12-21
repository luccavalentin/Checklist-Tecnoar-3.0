"""Atendimento pelo WhatsApp de ponta a ponta: telas e funções de verdade; só o
WhatsApp e a IA são de mentira (falsos.mjs).

    python scripts/banco-local/percorrer_atendimento.py
"""
import json
import subprocess
import urllib.request

from navegador import RAIZ, SAIDA, Ambiente
from playwright.sync_api import expect

PORTA = 5194

with Ambiente(PORTA) as a:
    def falso(**corpo):
        r = urllib.request.Request(a.api + "/_falso/teste", json.dumps(corpo).encode(), {"content-type": "application/json"})
        return json.load(urllib.request.urlopen(r, timeout=20))

    instancias = lambda: [i["nome"] for i in falso(acao="instancias")]
    g, r, m, l = (a.entrar(c) for c in ("gestao", "recepcao", "mecanico", "lider"))
    url = lambda p, rota="": p.goto(a.base + "/atendimento" + rota)
    aviso = lambda p, t: expect(p.get_by_text(t).first).to_be_visible()
    lista = lambda p: p.get_by_label("Lista de conversas")
    conversa = lambda p, nome: p.get_by_label(f"Conversa com {nome}")

    def abrir(p, nome):
        url(p)
        lista(p).get_by_role("button").filter(has_text=nome).first.click()
        expect(conversa(p, nome)).to_be_visible()

    def servidor():
        url(g, "/numeros")
        aviso(g, "Falta ligar o servidor do WhatsApp")
        g.get_by_role("button", name="Configurar servidor").click()
        d = g.get_by_role("dialog")
        d.get_by_label("Endereço da Evolution").fill(a.api.replace("localhost", "127.0.0.1") + "/_falso/evolution")
        d.get_by_label("Chave de acesso").fill("chave-local")
        d.get_by_role("button", name="Salvar").click()
        aviso(g, "Servidor salvo")

    def numero(nome, telefone, setor=None, ia=False):
        antes = set(instancias())
        url(g, "/numeros")
        g.get_by_role("button", name="Novo número").click()
        d = g.get_by_role("dialog")
        d.get_by_label("Nome").fill(nome)
        if setor:
            d.get_by_role("radio", name="Setores e pessoas").click()
            d.get_by_label(f"Acesso de {setor}", exact=True).select_option(label="Atende")
        if not ia:
            d.get_by_role("switch").click()
        d.get_by_role("button", name="Salvar e conectar").click()
        expect(g.get_by_alt_text("QR Code para conectar o WhatsApp")).to_be_visible()
        g.screenshot(path=SAIDA / "qr.png")
        nova = (set(instancias()) - antes).pop()
        falso(acao="parear", instancia=nova, telefone=telefone, nome="Tecnoar")
        aviso(g, "WhatsApp conectado")
        expect(g.get_by_role("dialog")).to_have_count(0)
        return nova

    inst = {}

    def quatro_numeros():
        inst["geral"] = numero("Oficina", "5511933334444")
        inst["atend"] = numero("Atendimento", "5511933335555", "Atendimento", ia=True)
        inst["patio"] = numero("Pátio", "5511933336666", "Oficina")
        inst["fin"] = numero("Financeiro", "5511933337777", "Atendimento")
        expect(g.get_by_text("Conectado", exact=True)).to_have_count(4)
        aviso(g, "(11) 93333-7777")

    def particular():
        antes = set(instancias())
        url(m, "/numeros")
        expect(m.get_by_role("button", name="Novo número")).to_have_count(0)
        m.get_by_role("button", name="Conectar meu WhatsApp").click()
        expect(m.get_by_alt_text("QR Code para conectar o WhatsApp")).to_be_visible()
        inst["mec"] = (set(instancias()) - antes).pop()
        falso(acao="parear", instancia=inst["mec"], telefone="5511944445555", nome="Particular")
        aviso(m, "WhatsApp conectado")
        aviso(m, "(11) 94444-5555")

    def chegam():
        for canal, tel, nome, texto in (
            ("geral", "5511987650001", "Cliente Geral", "O freio da carreta está chiando"),
            ("atend", "5511987650002", "Cliente Setor", "Qual o valor da revisão?"),
            ("patio", "5511987650003", "Cliente Patio", "Cheguei com o caminhão"),
            ("mec", "5511987650004", "Contato Pessoal", "Recado particular"),
        ):
            falso(acao="mensagem", instancia=inst[canal], de=tel, nome=nome, texto=texto)
        url(r)
        expect(lista(r)).to_contain_text("Cliente Geral")
        expect(r.get_by_role("link", name="Atendimento").first).to_contain_text("2")

    def isolamento():
        """Cada conta vê só os números dela; o particular, só o dono."""
        esperado = {
            "recepcao": (r, {"Cliente Geral", "Cliente Setor"}),
            "mecanico": (m, {"Cliente Patio", "Contato Pessoal"}),
            "gestao": (g, {"Cliente Geral", "Cliente Setor", "Cliente Patio"}),
        }
        for quem, (p, ve) in esperado.items():
            url(p)
            for nome in ve:
                expect(lista(p)).to_contain_text(nome)
            texto = lista(p).inner_text()
            sobra = {n for n in ("Cliente Setor", "Cliente Patio", "Contato Pessoal") if n in texto} - ve
            assert not sobra, f"{quem} não podia ver {sobra}"

    def link_direto():
        """Nem com o endereço da conversa alheia na mão."""
        abrir(m, "Contato Pessoal")
        endereco = m.url
        g.goto(endereco)
        aviso(g, "Escolha uma conversa para atender.")
        expect(g.get_by_text("Recado particular")).to_have_count(0)

    def responder():
        abrir(r, "Cliente Geral")
        r.get_by_role("button", name="Assumir").click()
        aviso(r, "Conversa assumida")
        r.get_by_label("Mensagem", exact=True).fill("Pode trazer hoje.\nEstamos até as 18h.")
        r.keyboard.press("Enter")
        expect(conversa(r, "Cliente Geral")).to_contain_text("Estamos até as 18h.")
        expect(r.get_by_label("Mensagem", exact=True)).to_have_value("")
        assert "Pode trazer hoje" in json.dumps(falso(acao="enviadas", instancia=inst["geral"]), ensure_ascii=False)

    def anexo():
        abrir(r, "Cliente Geral")
        r.locator("input[type=file]").set_input_files({"name": "orcamento.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4 teste"})
        aviso(r, "orcamento.pdf")
        r.get_by_role("button", name="Enviar", exact=True).click()
        expect(conversa(r, "Cliente Geral").get_by_role("link", name="orcamento.pdf")).to_be_visible()

    def balao():
        abrir(r, "Cliente Geral")
        meu = r.get_by_role("listitem").filter(has_text="Estamos até as 18h.").last
        meu.hover()
        meu.get_by_role("button", name="Reagir", exact=True).click()
        meu.get_by_role("button", name="Reagir com 👍").click()
        expect(meu).to_contain_text("👍")
        meu.hover()
        meu.get_by_role("button", name="Editar").click()
        r.get_by_label("Mensagem editada").fill("Pode trazer amanhã.")
        r.get_by_role("dialog").get_by_role("button", name="Salvar").click()
        aviso(r, "Pode trazer amanhã.")
        dele = r.get_by_role("listitem").filter(has_text="Pode trazer amanhã.").last
        dele.hover()
        dele.get_by_role("button", name="Apagar para todos").click()
        r.get_by_role("alertdialog").or_(r.get_by_role("dialog")).get_by_role("button", name="Apagar").click()
        aviso(r, "Mensagem apagada")

    def falha():
        abrir(r, "Cliente Geral")
        falso(acao="falhar", whatsapp=True)
        r.get_by_label("Mensagem", exact=True).fill("Esta não sai")
        r.keyboard.press("Enter")
        try:
            expect(r.get_by_role("button", name="Enviar de novo")).to_be_visible()
        finally:
            falso(acao="falhar", whatsapp=False)
        r.get_by_role("button", name="Enviar de novo").click()
        expect(r.get_by_role("button", name="Enviar de novo")).to_have_count(0)

    def ficha():
        abrir(r, "Cliente Geral")
        d = r.get_by_label("Dados do contato", exact=True).last
        d.get_by_label("Etapa").select_option(label="Quer orçamento")
        d.get_by_label("Prioridade").select_option(label="Alta")
        d.get_by_role("textbox", name="Anotação interna").fill("Carreta de três eixos")
        d.get_by_role("button", name="Salvar anotação").click()
        expect(conversa(r, "Cliente Geral")).to_contain_text("Carreta de três eixos")
        d.get_by_role("button", name="Editar").click()
        r.get_by_role("dialog").get_by_label("Nome").fill("Cliente Renomeado")
        r.get_by_role("dialog").get_by_role("button", name="Salvar").click()
        expect(lista(r)).to_contain_text("Cliente Renomeado")

    def funil():
        url(r, "/funil")
        coluna = lambda n: r.locator(f"section[aria-label='{n}']")
        expect(coluna("Quer orçamento")).to_contain_text("Cliente Renomeado")
        coluna("Aguardando dados").scroll_into_view_if_needed()
        c, d = coluna("Quer orçamento").get_by_role("listitem").first.bounding_box(), coluna("Aguardando dados").bounding_box()
        r.mouse.move(c["x"] + 60, c["y"] + 20)
        r.mouse.down()
        r.mouse.move(c["x"] + 90, c["y"] + 40, steps=4)
        r.mouse.move(d["x"] + 80, d["y"] + 120, steps=8)
        r.mouse.up()
        expect(coluna("Aguardando dados")).to_contain_text("Cliente Renomeado")
        r.screenshot(path=SAIDA / "funil.png")

    def transferir():
        """Passar para o Pátio dá acesso àquela conversa, não ao número inteiro."""
        abrir(r, "Cliente Renomeado")
        r.get_by_role("button", name="Transferir conversa").click()
        d = r.get_by_role("dialog")
        d.get_by_label("Para quem", exact=True).select_option(label="Líder Local")
        d.get_by_label("Recado").fill("Confere a carreta")
        d.get_by_role("button", name="Transferir").click()
        aviso(r, "Conversa transferida")
        url(l, "/../visao-geral")
        l.get_by_role("button", name="Notificações").click()
        l.get_by_role("button").filter(has_text="Cliente Renomeado").first.click()
        expect(conversa(l, "Cliente Renomeado")).to_be_visible()
        aviso(l, "Confere a carreta")

    def concluir():
        l.get_by_role("button", name="Concluir").click()
        aviso(l, "Conversa concluída")
        lista(l).get_by_role("tab", name="Concluídas").click()
        expect(lista(l)).to_contain_text("Cliente Renomeado")
        falso(acao="mensagem", instancia=inst["geral"], de="5511987650001", nome="Cliente Geral", texto="Esqueci de perguntar")
        # Atendimento novo volta para a fila do número. O líder só alcançava a
        # conversa que lhe passaram, então este ele não vê.
        url(r)
        expect(lista(r)).to_contain_text("Esqueci de perguntar")
        lista(l).get_by_role("tab", name="Abertas").click()
        expect(lista(l)).to_contain_text("Cliente Patio")
        expect(lista(l)).not_to_contain_text("Esqueci de perguntar")

    def assistente():
        url(g, "/assistente")
        g.get_by_label("IA principal").select_option("anthropic")
        for s in ("IA ligada no atendimento", "Responde sozinha"):
            if g.get_by_role("switch", name=s).get_attribute("aria-checked") == "false":
                g.get_by_role("switch", name=s).click()
        g.get_by_role("button", name="Salvar").first.click()
        aviso(g, "Assistente salvo")
        g.get_by_role("button", name="Testar a principal").click()
        aviso(g, "A IA respondeu")
        g.get_by_role("radio", name="O que sabe").click()
        g.get_by_label("Horário de atendimento").fill("Segunda a sexta, 8h às 18h")
        g.get_by_role("button", name="Salvar").click()
        g.reload()
        g.get_by_role("radio", name="O que sabe").click()
        expect(g.get_by_label("Horário de atendimento")).to_have_value("Segunda a sexta, 8h às 18h")

    def ia_responde():
        falso(acao="mensagem", instancia=inst["atend"], de="5511987650009", nome="Cliente da IA", texto="Vocês trabalham com ABS?")
        abrir(r, "Cliente da IA")
        aviso(r, "Assistente de IA")
        r.screenshot(path=SAIDA / "ia.png")

    def respostas():
        url(g, "/assistente")
        g.get_by_role("radio", name="Respostas prontas").click()
        g.get_by_role("button", name="Nova resposta").click()
        d = g.get_by_role("dialog")
        d.get_by_label("Pergunta do cliente").fill("Atendem sábado?")
        d.get_by_label("Resposta oficial").fill("Sábado até meio-dia.")
        d.get_by_role("button", name="Salvar").click()
        aviso(g, "Sábado até meio-dia.")
        g.get_by_role("radio", name="Plantão e etiquetas").click()
        g.get_by_role("button", name="Incluir pessoa").click()
        d = g.get_by_role("dialog")
        d.get_by_label("Nome").fill("Plantonista")
        d.get_by_label("WhatsApp com DDD").fill("(11) 95555-6666")
        d.get_by_role("button", name="Salvar").click()
        aviso(g, "Plantonista")
        g.get_by_role("button", name="Nova etiqueta").click()
        d = g.get_by_role("dialog")
        d.get_by_label("Nome").fill("Frota")
        d.get_by_role("button", name="Salvar").click()
        aviso(g, "Frota")

    def simulador():
        url(g, "/assistente")
        g.get_by_role("radio", name="Simulador").click()
        g.get_by_label("Mensagem do cliente").fill("Vocês fazem revisão de ABS?")
        g.get_by_role("button", name="Enviar").click()
        aviso(g, "Passaria para a equipe")

    def resultados():
        url(g, "/resultados")
        aviso(g, "Conversas por dia")
        aviso(g, "Por atendente")
        url(r, "/resultados")
        expect(r.get_by_text("Conversas por dia")).to_have_count(0)

    def desconectar():
        url(m, "/numeros")
        m.get_by_role("button", name="Remover").click()
        m.get_by_role("alertdialog").or_(m.get_by_role("dialog")).get_by_role("button", name="Remover").click()
        aviso(m, "Número removido")
        aviso(m, "Não conectado")
        assert inst["mec"] not in instancias(), "a ligação particular continua no servidor"

    def celular():
        p = a.entrar("recepcao", 390, 844)
        p.get_by_role("navigation", name="Atalhos").get_by_role("link", name="Conversas").click()
        lista(p).get_by_role("button").filter(has_text="Cliente da IA").first.click()
        expect(p.get_by_label("Mensagem", exact=True)).to_be_visible()
        assert p.evaluate("document.documentElement.scrollWidth") <= 390, "a conversa passa da largura do celular"
        caixa, barra = p.get_by_label("Mensagem", exact=True).bounding_box(), p.get_by_role("navigation", name="Atalhos").bounding_box()
        assert caixa["y"] + caixa["height"] <= barra["y"], "a barra de atalhos cobre a caixa de escrever"
        p.get_by_role("button", name="Dados do contato").click()
        expect(p.get_by_label("Etapa")).to_be_visible()
        p.screenshot(path=SAIDA / "celular.png")
        p.get_by_role("button", name="Fechar dados do contato").click()
        p.get_by_role("button", name="Voltar para as conversas").click()
        expect(lista(p)).to_be_visible()

    subprocess.run(["node", "scripts/banco-local/preparar-atendimento.mjs", str(PORTA), "--so-chave"], cwd=RAIZ, check=True)
    a.etapa("gestão liga o servidor do WhatsApp", servidor, essencial=True)
    a.etapa("gestão cria e conecta quatro números pelo QR Code", quatro_numeros, essencial=True)
    a.etapa("mecânico conecta o próprio WhatsApp", particular, essencial=True)
    a.etapa("mensagens entram em cada número e contam no menu", chegam, essencial=True)
    a.etapa("cada conta vê só as conversas dos números dela", isolamento)
    a.etapa("endereço de conversa particular não abre para a gestão", link_direto)
    a.etapa("recepção assume e responde", responder)
    a.etapa("recepção envia um documento", anexo)
    a.etapa("recepção reage, edita e apaga mensagem", balao)
    a.etapa("mensagem que falhou avisa e sai na segunda tentativa", falha)
    a.etapa("recepção classifica, anota e renomeia o contato", ficha)
    a.etapa("recepção move a conversa no funil", funil)
    a.etapa("recepção transfere e o líder abre pelo aviso", transferir)
    a.etapa("líder conclui e a mensagem nova volta para a fila do número", concluir)
    a.etapa("gestão configura e testa a IA", assistente)
    a.etapa("a IA responde sozinha no número liberado", ia_responde)
    a.etapa("gestão cadastra resposta, plantão e etiqueta", respostas)
    a.etapa("gestão conversa com a IA no simulador", simulador)
    a.etapa("resultados aparecem só para a gestão", resultados)
    a.etapa("mecânico remove o próprio número", desconectar)
    a.etapa("recepção atende pelo celular", celular)
    a.concluir()
