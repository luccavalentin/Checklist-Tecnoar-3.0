# Ambiente local com banco de teste

Sobe o Checklist (ou o app SOS) contra um Postgres em memória com o esqueleto do
projeto e as migrações do repositório. **Nada daqui fala com produção.**

```bash
npm run dev:local                                   # Checklist em http://localhost:5180
node scripts/banco-local/preparar-atendimento.mjs   # números e conversas de teste
```

Contas: `admin`, `gestao`, `recepcao`, `mecanico` e `lider`, todas
`@local.test`, com a senha impressa no terminal. O banco nasce vazio a cada
subida, com os dados de `sementes.mjs`.

| Arquivo | O que faz |
| --- | --- |
| `servidor.mjs` | imita REST, Auth, Storage e tempo real do Supabase sobre PGlite |
| `funcoes.ts` | roda as edge functions `atendimento-*` de verdade, em Deno (`DENO` aponta o executável; sem ela, o `npx` baixa) |
| `falsos.mjs` | WhatsApp (Evolution) e IA de mentira, com controles em `POST /_falso/teste` |
| `navegador.py` | apoio dos percursos: sobe um ambiente próprio e entra por conta |

## Percursos no navegador

Cada um sobe o próprio ambiente em porta separada e percorre as telas como uma
pessoa faria. Precisam de `pip install playwright` e do Chromium dele.

```bash
python scripts/banco-local/percorrer_atendimento.py
python scripts/banco-local/percorrer_tarefas.py
python scripts/banco-local/percorrer_mapa.py
python scripts/banco-local/percorrer_mapa_app.py
```

Fotos e registros em `output/banco-local/`.
