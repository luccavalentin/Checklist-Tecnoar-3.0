"""Percorre o mapa da Central SOS: base clara, rotas pelas ruas, foco e controles."""
import re
import sys

from navegador import SAIDA, Ambiente

with Ambiente(int(sys.argv[1]) if len(sys.argv) > 1 else 5190) as a:
    p = a.entrar("admin")

    def abrir():
        p.goto(f"{a.base}/sos")
        p.locator(".maplibregl-canvas").first.wait_for(timeout=25_000)
        p.wait_for_timeout(3_500)

    a.etapa("a Central abre com a base clara de ruas", abrir)
    p.screenshot(path=SAIDA / "mapa-painel.png")
    a.etapa("cada mecânico a caminho tem a etiqueta de tempo", lambda: p.locator(".rota-etiqueta").nth(1).wait_for())
    a.etapa("aproximar e afastar", lambda: (p.get_by_label("Aproximar").click(), p.wait_for_timeout(500), p.get_by_label("Afastar").click(), p.wait_for_timeout(500)))

    def focar():
        p.locator(".pino-gota.tom-espera").first.click()
        p.wait_for_timeout(2_500)
        p.screenshot(path=SAIDA / "mapa-foco.png")

    a.etapa("tocar no chamado leva a câmera até ele", focar)
    def rota_em_foco():
        p.keyboard.press("Escape")
        p.locator("[data-chamado]").filter(has_text="A caminho").first.click()
        p.locator(".rota-seta").first.wait_for()
        p.wait_for_timeout(2_500)
        p.screenshot(path=SAIDA / "mapa-rota.png")
        p.get_by_role("button", name="Abrir chamado").first.click()
        p.wait_for_timeout(3_500)
        p.screenshot(path=SAIDA / "mapa-detalhe.png")

    a.etapa("chamado com mecânico a caminho mostra a rota com setas", rota_em_foco)

    def lista():
        p.goto(f"{a.base}/sos/chamados")
        p.get_by_role("radio", name="Mapa", exact=True).click()
        p.locator(".maplibregl-canvas").first.wait_for(timeout=15_000)
        p.wait_for_timeout(2_500)
        p.locator(".pino-gota.tom-campo").first.click(force=True)
        p.wait_for_timeout(2_500)
        p.screenshot(path=SAIDA / "mapa-lista.png")

    a.etapa("a lista de chamados usa o mesmo mapa", lista)
    c = a.entrar("admin", 390, 844)
    c.goto(f"{a.base}/sos")
    c.locator(".maplibregl-canvas").first.wait_for(timeout=25_000)
    c.locator(".mapa-sos").first.scroll_into_view_if_needed()
    c.wait_for_timeout(3_500)
    c.screenshot(path=SAIDA / "mapa-celular.png")
    a.concluir()
