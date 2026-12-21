"""Apoio dos percursos no navegador: sobe o ambiente local e abre uma sessão por conta."""
import os
import re
import subprocess
import sys
import time
import traceback
import urllib.request
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

RAIZ = Path(__file__).resolve().parents[2]
SAIDA = RAIZ / "output" / "banco-local"
SENHA = "teste-local-123"
expect.set_options(timeout=10_000)


class Ambiente:
    def __init__(self, porta):
        self.base = f"http://localhost:{porta}"
        self.api = f"http://localhost:{porta + 49210}"
        SAIDA.mkdir(parents=True, exist_ok=True)
        self.registro = open(SAIDA / f"servidor-{porta}.log", "w", encoding="utf-8")
        self.processo = subprocess.Popen(
            ["node", "scripts/banco-local/iniciar.mjs"], cwd=RAIZ, stdout=self.registro, stderr=subprocess.STDOUT,
            env={**os.environ, "PORTA_LOCAL": str(porta), "COMPILADO": "1"},
        )
        self.erros, self.passos, self.falhas = [], 0, 0

    def __enter__(self):
        for _ in range(90):
            if self.processo.poll() is not None:
                raise SystemExit(Path(self.registro.name).read_text(encoding="utf-8"))
            try:
                urllib.request.urlopen(self.base, timeout=2)
                break
            except OSError:
                time.sleep(1)
        self.pw = sync_playwright().start()
        self.navegador = self.pw.chromium.launch()
        return self

    def __exit__(self, *_):
        self.navegador.close()
        self.pw.stop()
        self.processo.terminate()
        self.processo.wait()
        self.registro.close()

    def entrar(self, conta, largura=1440, altura=900, tema="light"):
        """Entra pela tela de login, como a pessoa faria."""
        ctx = self.navegador.new_context(viewport={"width": largura, "height": altura}, locale="pt-BR", color_scheme=tema, service_workers="block")
        p = ctx.new_page()
        p.set_default_timeout(12_000)
        p.on("pageerror", lambda e: self.erros.append(f"{conta}: {e}"))
        p.goto(f"{self.base}/entrar")
        p.locator("input[type=email]").fill(f"{conta}@local.test")
        p.locator("input[type=password]").fill(SENHA)
        p.get_by_role("button", name="Entrar", exact=True).click()
        p.wait_for_url(re.compile("visao-geral"))
        return p

    def etapa(self, nome, fazer, essencial=False):
        """`essencial`: sem ela as próximas não têm o que testar, e o percurso para ali."""
        try:
            fazer()
            self.passos += 1
            print("✔", nome, flush=True)
        except Exception as e:  # noqa: BLE001 - um passo quebrado não esconde os outros
            self.falhas += 1
            linha = next((f.lineno for f in reversed(traceback.extract_tb(e.__traceback__)) if "percorrer" in f.filename), "?")
            print(f"✘ {nome} (linha {linha})\n   {str(e)[:700]}", flush=True)
            if essencial:
                self.concluir()

    def concluir(self):
        if self.erros:
            self.falhas += len(self.erros)
            print("✘ erros de JavaScript:", *sorted(set(self.erros)), sep="\n   ")
        print(f"\n{self.passos} etapas certas, {self.falhas} falhas.")
        sys.exit(1 if self.falhas else 0)


sys.stdout.reconfigure(encoding="utf-8")
