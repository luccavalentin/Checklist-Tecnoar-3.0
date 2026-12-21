"""Fotografa cada tela em seis larguras e procura erro de script, estouro lateral,
texto cortado, contraste baixo e alvo de toque pequeno."""
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8")
AQUI = Path(__file__).resolve().parent
TELAS = {"visao-geral": "/visao-geral", "ordens": "/operacao/ordens-de-servico", "sos": "/sos", "tarefas": "/tarefas",
         "atendimento": "/atendimento", "numeros": "/atendimento/numeros", "entrar": "/entrar"}
TAMANHOS = [(360, 740), (390, 844), (768, 1024), (1024, 768), (1440, 900), (1920, 1080)]
MEDIR = """() => { const c=document.createElement('canvas').getContext('2d',{willReadFrequently:true}); const cor=s=>{c.clearRect(0,0,1,1);c.fillStyle=s;c.fillRect(0,0,1,1);return[...c.getImageData(0,0,1,1).data]};
const L=r=>{const f=r.slice(0,3).map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4});return .2126*f[0]+.7152*f[1]+.0722*f[2]}; const ruins=new Set();
if(document.documentElement.scrollWidth>innerWidth)ruins.add('ESTOURO '+document.documentElement.scrollWidth);
for(const e of document.querySelectorAll('body *')){ const R=e.getBoundingClientRect(); if(!e.checkVisibility({visibilityProperty:true})||!R.width)continue; const nome=e.className+' "'+(e.textContent.trim()||e.getAttribute('aria-label')||'').slice(0,28)+'"';
 if(innerWidth<=860&&e.matches('button,a.bt,select,input,#pe a')&&Math.min(R.height,R.width)<32&&!e.matches('.chave,.elo,.busca input'))ruins.add('TOQUE '+nome+' '+Math.round(R.width)+'x'+Math.round(R.height));
 if(![...e.childNodes].some(n=>n.nodeType===3&&n.data.trim()))continue;
 if(!e.matches('.grupo,.eixo span')&&e.scrollWidth>e.clientWidth+1&&e.clientWidth&&getComputedStyle(e).display!=='inline'&&getComputedStyle(e).textOverflow!=='ellipsis')ruins.add('CORTE '+nome);
 if(e.closest('.mapa')||getComputedStyle(e).fontSize==='0px'||getComputedStyle(e).color.includes(', 0)'))continue; let b=e,f; while(b){f=cor(getComputedStyle(b).backgroundColor); if(f[3]>250)break; b=b.parentElement}
 const a=L(cor(getComputedStyle(e).color)),g=L(f&&f[3]>250?f:[255,255,255]),r=(Math.max(a,g)+.05)/(Math.min(a,g)+.05); if(r<4.5)ruins.add('CONTRASTE '+nome+' '+r.toFixed(2)) } return [...ruins] }"""


def tamanho(args):
    larg, alt, tema = args
    achados = []
    with sync_playwright() as pw:
        n = pw.chromium.launch()
        p = n.new_page(viewport={"width": larg, "height": alt})
        p.on("pageerror", lambda e: achados.append(f"ERRO {e}"))
        p.goto(f"{(AQUI / 'index.html').as_uri()}?tema={tema}")
        p.evaluate("document.fonts.ready")

        def foto(nome):
            p.wait_for_timeout(350)
            p.screenshot(path=AQUI / "telas" / f"{nome}-{larg}{'-escuro' if tema == 'escuro' else ''}.png")
            achados.extend(f"{tema} {larg} {nome}: {x}" for x in p.evaluate(MEDIR))

        for nome, rota in TELAS.items():
            p.evaluate("r => { location.hash = r }", rota)
            foto(nome)
            if nome == "ordens":
                p.click("tr[data-os='4823']")
                foto("ordem-aberta")
            if nome == "atendimento" and larg <= 860:
                p.click(".conv >> nth=0")
                foto("conversa")
            if nome == "visao-geral" and larg <= 860:
                p.click("[data-menu]")
                foto("menu")
        n.close()
    return achados


casos = [(l, a, "claro") for l, a in TAMANHOS] + [(390, 844, "escuro"), (1440, 900, "escuro")]
with ThreadPoolExecutor(4) as ex:
    todos = [x for r in ex.map(tamanho, casos) for x in r]
print("\n".join(todos) or "nada a corrigir")
