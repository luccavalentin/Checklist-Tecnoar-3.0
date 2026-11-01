# Sistema Operacional Tecnoar 3.0

Oficina **Tecnoar Freios**. Dois produtos, um repositório, um banco:
**Checklist** (gestão da oficina, `src/`) e **SOS Tecnoar** (socorro mecânico:
app de cliente e mecânico em `app/`, central em `src/paginas/sos/`).
Vite + React 18 + TypeScript + Tailwind v4 + Supabase.

## Memória do projeto — leia nesta ordem

1. **`docs/memoria/INDEX.md`** — o roteador. Diz qual documento abrir.
2. **`docs/memoria/CURRENT_TASK.md`** — o que está em curso.
3. **`docs/memoria/SESSION_HANDOFF.md`** — estado deixado pela última sessão.

Depois abra **só** o que a tarefa pedir. Não carregue a memória inteira.
A documentação técnica profunda já existe e **não deve ser duplicada**:
`DOCUMENTACAO-TECNICA.md`, `MANUAL-DO-USUARIO.md`, `DESIGN.md`, `PRODUCT.md`,
`docs/AUDITORIA-2026-09-13.md`, `docs/MIGRACAO-SUPABASE-VPS.md`.

**A solicitação atual do usuário define o trabalho.** Nada registrado na memória
deve ser executado automaticamente só por estar escrito lá.
**Em conflito entre documento e código, o código ganha** — confira no código e
corrija o documento.

## Regras permanentes

- **Responder em português do Brasil.** Código, arquivos, pastas, variáveis,
  commits e documentos em português. Não traduzir nomes existentes.
- **Nada de dado fictício.** Sem dado real, estado vazio. Erro, estado de erro
  com nova tentativa. Resultado zero, zero. **Nenhum botão pode parecer
  funcional sem funcionar.** Rota sem tela cai em `ModuloPendente`.
- **A Tecnoar é a única cliente.** Nunca introduzir multi-tenancy, conta de
  empresa ou seletor de organização.
- **Commits e arquivos nunca mencionam IA**, nem linha `Co-Authored-By`.
- **Não commitar nem dar push sem o usuário pedir.**
- **Mudança de schema é migração nova** em `supabase/migrations/`; nunca
  reaplicar arquivo antigo. Ver `docs/memoria/DATABASE.md`.
- **Toda view declara `security_invoker = true`.** RLS ativa em todas as
  tabelas; a interface não é camada de segurança.
- **Não executar migração em produção** sem o usuário pedir explicitamente.
- **Nunca copiar valor de `.env*`, chave, token ou senha** para documento, log,
  commit ou mensagem.
- Antes de alterar comportamento, ler `docs/memoria/BUSINESS_RULES.md`.
- Antes de tratar algo como bug novo, ler `docs/memoria/KNOWN_ISSUES.md`.
- Antes de desfazer uma escolha estranha, ler `docs/memoria/DECISIONS.md`.

## Como mexer no código

- Menu e rotas vêm de `src/layout/navegacao.ts`; a tela é registrada em `TELAS`,
  em `src/App.tsx`. Busca em `src/busca/`.
- Interface sobre `src/componentes/ui/` (Checklist) e `app/src/comum/`
  (app SOS). Arte 3D só por `app/src/comum/kit3d.ts`.
- Não redesenhar nem recolorir a marca. `<Logo>` escolhe a versão pelo tema.
- Depois de mudar o schema, regerar `src/tipos/supabase.ts` (não editar à mão).
- Para ver algo rodando, usar os previews de `.claude/launch.json`
  (`tecnoar-dev` 5173, `sos-app-dev` 5174) em vez de subir servidor à mão.

```bash
npm run dev          # Checklist 5173
npm run dev:app      # App SOS 5174
npm run typecheck
npm run test         # testes de banco, em PGlite local, sem tocar produção
```

## Manter a memória viva

Atualize a memória **quando houver mudança relevante**, não a cada resposta:

| Quando | O que atualizar |
| --- | --- |
| Terminou uma funcionalidade ou etapa | `DEVELOPMENT_STATUS.md`, `CHANGELOG.md` |
| Tomou decisão técnica | `DECISIONS.md` (com o **porquê**) |
| Descobriu problema ou armadilha | `KNOWN_ISSUES.md` |
| Mudou arquitetura, banco, integração ou visual | o documento específico |
| Vai encerrar a sessão ou compactar | `CURRENT_TASK.md` e `SESSION_HANDOFF.md` |

Comandos: `/memoria-retomar` · `/memoria-atualizar` · `/memoria-salvar` ·
`/memoria-auditar` · `/memoria-compactar`.

Documento incompleto se marca com `[?]`. **Não registrar hipótese como fato.**
