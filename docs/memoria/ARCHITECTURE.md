# Arquitetura

Resumo navegável. O detalhe está em `DOCUMENTACAO-TECNICA.md`, seções 2, 3 e 10.

## Forma geral

Aplicação de página única no navegador falando **direto com o Supabase**
(Postgres com RLS), sem servidor próprio no meio. O que não pode rodar no
navegador vira **Edge Function**: segredo de API, administração de usuários,
integração Omie, IA. A segurança não está na interface, está na **RLS** e em
funções `SECURITY DEFINER`.

## Dois aplicativos, um repositório

| | Checklist | App SOS |
| --- | --- | --- |
| Entrada | `src/main.tsx` e `src/App.tsx` | `app/src/main.tsx` e `app/src/AppSOS.tsx` |
| Build | `vite.config.ts` para `dist/` | `vite.app.config.ts` para `dist/app/` |
| Público | equipe da oficina e central | cliente e mecânico |

A camada `src/sos/` (API, tipos, mapa, tempo real) é usada pelos dois.
`app/src/ModoApp.tsx` decide se o aparelho está na jornada de cliente
(`app/src/cliente/`) ou de mecânico (`app/src/mecanico/`).

## Pastas que importam

```
src/
  auth/           sessão e rotas protegidas
  busca/          fontes da Busca Global
  componentes/
    marca/        <Logo>, escolhe a versão oficial pelo tema
    ui/           design system: botões, campos, tabela, estados, Sobreposicoes, PopupSistema
  dados/          camada de dados por domínio (nova; a maioria das telas ainda chama o Supabase direto)
  documentos/     geração de PDF
  layout/         shell, navegacao.ts, topo, notificações, AlertaSOS, BuscaGlobal
  lib/            cliente Supabase e utilitários
  notificacoes/   push e notificações do aparelho
  paginas/        telas, por módulo
  permissoes/     leitura das permissões do usuário
  sos/            camada do SOS compartilhada com o app
  styles/         theme.css, tokens de cor e tipografia
  tema/           claro e escuro
  tipos/          supabase.ts gerado do banco (não editar à mão)
app/src/          cliente/ mecanico/ comum/ auth/ sessao.tsx
supabase/
  migrations/           mudança nova de schema entra aqui
  historico-producao/   cópia do que já rodou em produção (recria o banco)
  aplicar-no-banco/     SQL pronto para colar no painel
  functions/            Edge Functions e _compartilhado/mapa.ts (Omie)
  emails/               templates de e-mail de conta
scripts/          testes (sos, checklist, chat), banco, manual, pwa, design
ferramentas/      omie-estoque: conciliação de estoque, fora do app
deploy/           infraestrutura da VPS
```

## Menu, rotas e telas andam juntos

1. `src/layout/navegacao.ts` é a **fonte única** do menu: rótulo, rota, ícone,
   `etapa` e `recurso` (a permissão exigida).
2. A tela fica em `src/paginas/...` e é registrada em `TELAS`, em `src/App.tsx`.
3. Rota sem tela registrada cai em `ModuloPendente`, de propósito.
4. Se o módulo tem busca, registrar uma fonte em `src/busca/`.

Esquecer o passo 3 é o erro clássico: o menu mostra o item e a tela não existe.

## Tempo real

Central e app assinam mudanças pelo Realtime do Supabase. Hoje assinam
**tabelas inteiras** e recarregam tudo a cada evento: funciona e não escala. A
troca por canais específicos está na [ROADMAP.md](ROADMAP.md).

## Onde roda

VPS com Docker e Traefik serve os dois builds. O Supabase hospedado **ainda é a
produção**; a pilha autohospedada na VPS está de pé e **não virada** — ver
[CURRENT_TASK.md](CURRENT_TASK.md) e `docs/MIGRACAO-SUPABASE-VPS.md`.
