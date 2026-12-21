"""Kanban de tarefas de ponta a ponta: telas de verdade, banco de verdade, cinco contas.

    python scripts/banco-local/percorrer_tarefas.py
"""
from datetime import date, timedelta

from navegador import SAIDA, Ambiente
from playwright.sync_api import expect

dia = lambda n: (date.today() + timedelta(days=n)).isoformat()

with Ambiente(5191) as a:
    g, r, m, l, adm = (a.entrar(c) for c in ("gestao", "recepcao", "mecanico", "lider", "admin"))
    url = lambda p, rota="/tarefas": p.goto(a.base + rota)
    coluna = lambda p, nome: p.locator(f"section[aria-label='{nome}']")
    botao = lambda p, nome: p.get_by_role("dialog").get_by_role("button", name=nome, exact=True)
    titulo = "Comprar luvas nitrílicas"

    def abrir(p, texto, rota="/tarefas"):
        url(p, rota)
        p.get_by_role("button").filter(has_text=texto).first.click()
        expect(p.get_by_role("dialog", name=texto)).to_be_visible()

    def aviso(p, texto):
        expect(p.get_by_text(texto).first).to_be_visible()

    def arrastar_cartao(p, texto, de, para):
        """Mouse de verdade: `drag_to` rola a página no meio e pega outro cartão."""
        p.get_by_label("Buscar atividade").fill(texto)
        cartao = coluna(p, de).get_by_role("button").filter(has_text=texto)
        expect(coluna(p, de).get_by_role("button")).to_have_count(1)
        c, d = cartao.bounding_box(), coluna(p, para).bounding_box()
        p.mouse.move(c["x"] + 60, c["y"] + 40)
        p.mouse.down()
        p.mouse.move(c["x"] + 80, c["y"] + 50, steps=4)
        p.mouse.move(d["x"] + 80, d["y"] + 120, steps=8)
        p.mouse.up()

    def menu():
        url(g)
        g.get_by_role("link", name="Tarefas da equipe").click()
        for s in ("A fazer", "Fazendo", "Aguardando", "Entregue", "Concluído"):
            expect(coluna(g, s)).to_be_visible()
        g.screenshot(path=SAIDA / "quadro.png")

    def criar():
        url(r)
        r.get_by_role("button", name="Nova atividade", exact=True).click()
        d = r.get_by_role("dialog")
        d.get_by_label("O que precisa ser feito?").fill(titulo)
        d.get_by_label("Para quem?").select_option(label="Mecânico Local")
        d.get_by_label("Prazo").fill(dia(2))
        d.get_by_role("radio", name="Alta").click()
        d.get_by_label("Detalhes").fill("Tamanho G, duas caixas.")
        d.get_by_role("button", name="Enviar demanda").click()
        expect(r.get_by_role("dialog", name=titulo)).to_be_visible()
        expect(r.get_by_role("dialog")).to_contain_text("criou a atividade")
        url(r)
        expect(coluna(r, "A fazer")).to_contain_text(titulo)

    def sino():
        url(m, "/visao-geral")
        m.get_by_role("button", name="Notificações").click()
        m.get_by_role("button").filter(has_text="Recepção passou uma demanda para você").filter(has_text=titulo).click()
        expect(m.get_by_role("dialog", name=titulo)).to_be_visible()

    def prazo_bloqueado():
        abrir(m, titulo)
        expect(botao(m, "Ajustar prazo")).to_have_count(0)
        botao(m, "Pedir mais prazo").click()
        m.get_by_label("Novo prazo").fill(dia(5))
        m.get_by_label("Por que precisa de mais tempo?").fill("Fornecedor só entrega na semana que vem")
        botao(m, "Enviar pedido").click()
        aviso(m, "Esperando a resposta de quem pediu ou da gestão.")

    def aprovar_prazo():
        url(l, "/tarefas/gestao")
        item = l.locator("li").filter(has_text=titulo)
        item.get_by_role("button", name="Aprovar").click()
        expect(item.get_by_role("button", name="Aprovar")).to_have_count(0)
        abrir(l, titulo)
        expect(l.get_by_role("dialog")).to_contain_text("aprovou o prazo até")

    def arrastar():
        url(m)
        arrastar_cartao(m, titulo, "A fazer", "Fazendo")
        expect(coluna(m, "Fazendo")).to_contain_text(titulo)
        m.reload()
        expect(coluna(m, "Fazendo")).to_contain_text(titulo)

    def arrastar_sem_poder():
        url(r)
        arrastar_cartao(r, "Organizar a bancada", "Aguardando", "Fazendo")
        expect(r.get_by_role("dialog", name="Organizar a bancada")).to_be_visible()
        aviso(r, "Só o responsável, quem pediu ou a gestão mexem nesta atividade.")
        url(r)
        expect(coluna(r, "Aguardando")).to_contain_text("Organizar a bancada")

    def cobrar():
        abrir(r, titulo)
        r.get_by_role("radio", name="Cobrar").click()
        r.get_by_label("Mensagem de cobrança").fill("Já chegou?")
        botao(r, "Enviar").click()
        expect(r.get_by_role("dialog")).to_contain_text("cobrou")
        abrir(m, titulo)
        expect(m.get_by_role("dialog")).to_contain_text("Já chegou?")
        expect(m.get_by_role("radio", name="Cobrar")).to_have_count(0)
        m.get_by_label("Comentário").fill("Chega amanhã cedo")
        botao(m, "Enviar").click()
        expect(m.get_by_role("dialog")).to_contain_text("comentou")

    def entregar():
        abrir(m, titulo)
        botao(m, "Entregar").click()
        expect(botao(m, "Entregar")).to_be_disabled()
        m.get_by_label("O que foi feito?").fill("Duas caixas no estoque")
        botao(m, "Entregar").click()
        aviso(m, "Entregue. Falta o ok de quem pediu.")

    def devolver():
        url(r, "/tarefas/minhas")
        r.get_by_role("tab", name="Que eu pedi").click()
        expect(r.get_by_role("heading", name="Esperando o seu ok")).to_be_visible()
        r.get_by_role("button").filter(has_text=titulo).click()
        botao(r, "Devolver").click()
        r.get_by_label("O que ainda falta?").fill("Faltou a nota fiscal")
        botao(r, "Devolver").click()
        expect(r.get_by_role("dialog")).to_contain_text("devolveu para ajuste")

    def dar_ok():
        entregar()
        abrir(r, titulo)
        botao(r, "Dar o ok").click()
        aviso(r, "Concluída em")
        url(r)
        expect(coluna(r, "Concluído")).to_contain_text(titulo)

    def propria():
        url(l)
        l.get_by_role("button", name="Nova atividade", exact=True).click()
        d = l.get_by_role("dialog")
        d.get_by_label("O que precisa ser feito?").fill("Revisar ferramentas")
        d.get_by_role("button", name="Incluir na minha lista").click()
        expect(l.get_by_role("dialog", name="Revisar ferramentas")).to_be_visible()
        botao(l, "Começar").click()
        botao(l, "Concluir").click()
        aviso(l, "Concluída em")

    def visto():
        abrir(g, "Organizar a bancada")
        botao(g, "Dar visto").click()
        expect(botao(g, "Dar visto")).to_have_count(0)
        expect(g.get_by_role("dialog")).to_contain_text("Gestão viu")

    def editar():
        abrir(g, "Conferir validade")
        botao(g, "Editar").click()
        g.get_by_label("Para quem?").select_option(label="Recepção Local")
        botao(g, "Salvar").click()
        url(r, "/tarefas/minhas")
        expect(r.get_by_role("main")).to_contain_text("Conferir validade")

    def fixa():
        url(g, "/tarefas/fixas")
        g.get_by_role("button", name="Nova atividade fixa").click()
        d = g.get_by_role("dialog")
        d.get_by_label("Atividade", exact=False).first.fill("Fechar o caixa")
        d.get_by_label("Responsável").select_option(label="Recepção Local")
        d.get_by_role("radio", name="Semanal").click()
        for n in ("dom", "ter", "qua", "qui", "sex", "sáb"):
            d.get_by_role("button", name=n).click()
        d.get_by_role("button", name="Salvar").click()
        expect(g.get_by_role("main")).to_contain_text("Fechar o caixa")
        url(r, "/tarefas/minhas")
        expect(r.get_by_role("main")).to_contain_text("Fechar o caixa")

    def fixa_comum():
        url(m, "/tarefas/fixas")
        m.get_by_role("button", name="Nova atividade fixa").click()
        expect(m.get_by_label("Responsável").locator("option")).to_have_count(1)

    def setores():
        url(g, "/tarefas/setores")
        g.get_by_role("button", name="Novo", exact=True).click()
        g.get_by_label("Nome").fill("Estoque")
        botao(g, "Salvar").click()
        expect(g.get_by_role("main")).to_contain_text("Estoque")
        g.get_by_role("button", name="Editar Recepção Local").click()
        g.get_by_label("Setor").first.select_option(label="Estoque")
        g.get_by_role("checkbox", name="Estoque").check()
        botao(g, "Salvar").click()
        expect(g.get_by_role("main")).to_contain_text("Lidera Estoque")
        g.screenshot(path=SAIDA / "setores.png")
        url(r)
        expect(r.get_by_role("tab", name="Painel da gestão")).to_be_visible()

    def perfis():
        for rota in ("/tarefas/gestao", "/tarefas/setores"):
            url(m, rota)
            aviso(m, "Acesso restrito")
        url(m)
        expect(m.get_by_role("tab", name="Painel da gestão")).to_have_count(0)
        url(l)
        expect(l.get_by_role("tab", name="Painel da gestão")).to_be_visible()
        expect(l.get_by_role("tab", name="Setores e equipe")).to_have_count(0)
        url(adm)
        expect(adm.get_by_role("tab", name="Setores e equipe")).to_be_visible()

    def filtros():
        url(g)
        g.get_by_role("button", name="Vencidas").click()
        expect(coluna(g, "A fazer").get_by_role("button")).to_have_count(1)
        g.get_by_role("button", name="Limpar filtros").click()
        g.get_by_label("Buscar atividade").fill("compressor")
        expect(coluna(g, "Fazendo")).to_contain_text("Nada com este filtro.")
        expect(coluna(g, "Entregue")).to_contain_text("compressor")

    def celular():
        c = a.entrar("mecanico", 375, 812, "dark")
        for rota in ("/tarefas", "/tarefas/minhas", "/tarefas/fixas"):
            url(c, rota)
            c.get_by_role("tab").first.wait_for()
            c.wait_for_timeout(600)
            sobra = c.evaluate("document.documentElement.scrollWidth - innerWidth")
            assert sobra <= 0, f"{rota} passa {sobra}px da tela"
            c.screenshot(path=SAIDA / f"celular{rota.replace('/', '-')}.png")
        abrir(c, "Drenar o compressor", "/tarefas/minhas")
        c.screenshot(path=SAIDA / "celular-detalhe.png")

    for nome, passo in [
        ("menu leva ao quadro com as cinco etapas", menu),
        ("recepção cria demanda para o mecânico", criar),
        ("o aviso no sino abre a atividade", sino),
        ("quem recebeu não muda o prazo, só pede", prazo_bloqueado),
        ("líder do setor aprova o prazo no painel", aprovar_prazo),
        ("arrastar o cartão muda a etapa e fica salvo", arrastar),
        ("arrastar atividade alheia não move", arrastar_sem_poder),
        ("cobrança e resposta aparecem dos dois lados", cobrar),
        ("entrega exige contar o que foi feito", entregar),
        ("quem pediu devolve com motivo", devolver),
        ("nova entrega e ok encerram a demanda", dar_ok),
        ("atividade própria conclui sem ok", propria),
        ("visto da gestão", visto),
        ("gestão passa a atividade para outra pessoa", editar),
        ("atividade fixa gera a ocorrência do dia", fixa),
        ("perfil comum só cria fixa para si", fixa_comum),
        ("setores e liderança valem na hora", setores),
        ("cada perfil vê só o que pode", perfis),
        ("filtros e busca do quadro", filtros),
        ("celular em tema escuro, sem rolagem lateral", celular),
    ]:
        a.etapa(nome, passo)
a.concluir()
