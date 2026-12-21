"""O mapa no app do mecânico (rota até o cliente), no tema claro e no escuro."""
import os
import sys

os.environ["APP_LOCAL"] = "1"
from navegador import SAIDA, SENHA, Ambiente  # noqa: E402

def chamado(p):
    """O chamado que está com este mecânico, lido pela própria API da sessão."""
    return p.evaluate("""async (api) => {
      const s = Object.entries(localStorage).find(([k]) => k.includes('auth'))[1]
      const r = await fetch(api + '/rest/v1/sos_chamados?select=id,mecanico_id,status&status=eq.a_caminho', { headers: { apikey: 'local', authorization: 'Bearer ' + JSON.parse(s).access_token } })
      const linhas = await r.json(), eu = JSON.parse(s).user.id
      return linhas.find((c) => c.mecanico_id === eu).id
    }""", API)


PORTA = int(sys.argv[1]) if len(sys.argv) > 1 else 5192
API = f"http://localhost:{PORTA + 49210}"
with Ambiente(PORTA) as a:
    for tema in ("light", "dark"):
        ctx = a.navegador.new_context(viewport={"width": 390, "height": 844}, locale="pt-BR", color_scheme=tema, geolocation={"latitude": -23.4995, "longitude": -46.6251}, permissions=["geolocation"])
        p = ctx.new_page()
        p.set_default_timeout(15_000)
        p.on("pageerror", lambda e: a.erros.append(str(e)))

        def percurso():
            p.goto(f"{a.base}/app/mecanico/entrar")
            p.locator("input[type=email]").fill("lider@local.test")
            p.locator("input[type=password]").fill(SENHA)
            p.locator("form button[type=submit]").click()
            p.wait_for_timeout(4_000)
            p.screenshot(path=SAIDA / f"app-inicio-{tema}.png")
            if not p.locator(".maplibregl-canvas").count():
                p.goto(f"{a.base}/app/chamado/{chamado(p)}")
            p.locator(".maplibregl-canvas").first.wait_for()
            p.wait_for_timeout(4_000)

        a.etapa(f"mecânico a caminho vê a rota ({tema})", percurso)
        p.screenshot(path=SAIDA / f"mapa-app-{tema}.png")
        ctx.close()
    a.concluir()
