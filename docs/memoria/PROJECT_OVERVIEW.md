# Visão geral do projeto

## O que é

Dois produtos no mesmo repositório, com o mesmo banco:

1. **Checklist Tecnoar** — sistema de gestão da oficina **Tecnoar Freios**:
   recepção, ordens de serviço, pátio, checklists técnicos de entrada e saída,
   laboratório de peças em teste, garantias, cadastros, financeiro, indicadores
   e IA técnica. Web, instalável (PWA). Raiz em `src/`.
2. **SOS Tecnoar** — socorro mecânico para caminhões: aplicativo PWA de
   **cliente** e de **mecânico** (`app/`, build próprio) mais a **central ao
   vivo** dentro do Checklist (`/sos`, em `src/paginas/sos/`).

## Para quem

- Equipe da oficina (recepção, mecânicos, gestão) — Checklist.
- Motoristas e frotistas pedindo socorro na estrada — app cliente.
- Mecânicos em campo — app mecânico.
- Central da Tecnoar — acompanha e despacha pela web.

## Cliente

**A Tecnoar é a única cliente.** O sistema é exclusivo dela: **nunca** introduzir
multi-tenancy, conta de empresa, seletor de organização ou qualquer abstração de
"vários clientes". `dados_empresa` é uma linha só, da Tecnoar.

## Endereços

| Onde | O quê |
| --- | --- |
| `sos.tecnoarsistemas.com.br` | App SOS (cliente e mecânico) `[ok]` |
| Checklist (web) | domínio em `deploy/` — `[?]` conferir |
| `api.tecnoarsistemas.com.br` | API própria na VPS — `[plano]`, DNS pendente |
| VPS `179.199.140.86` (`srv1950838`) | Docker + Traefik; Supabase autohospedado em `/opt/supabase` `[andamento]` |
| Supabase `zdhebeqlhynffxfmedvj` | **produção atual**: banco, auth, storage, realtime, funções |

## Regra fundadora (não negociável)

> **Nada de dado fictício.** Sem dado real, estado vazio. Erro, estado de erro
> com nova tentativa. Resultado zero, zero. **Nenhum botão pode parecer
> funcional sem funcionar.** Módulo sem tela cai em `ModuloPendente`, que
> declara que não está no ar.

Detalhe em `DOCUMENTACAO-TECNICA.md` secao 1 e em [BUSINESS_RULES.md](BUSINESS_RULES.md).

## Idioma

Código, nomes de arquivo, pastas, variáveis, commits e documentação **em
português**. Não traduzir nomes existentes para inglês.
