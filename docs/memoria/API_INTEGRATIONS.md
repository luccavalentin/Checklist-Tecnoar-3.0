# APIs e integrações

Detalhe em `DOCUMENTACAO-TECNICA.md` seções 7 e 8. Dicionário de campos Omie em
`supabase/functions/_dicionario-omie.md`.

## Edge Functions publicadas (`supabase/functions/`)

| Função | Para quê |
| --- | --- |
| `omie` | **traz** da Omie: clientes, fornecedores, produtos, serviços, posição de estoque, pedidos de venda |
| `omie-envio` | **leva** para a Omie: clientes, fornecedores, produtos, serviços criados aqui |
| `omie-produto` | detalhe de produto |
| `omie-diagnostico` | diagnóstico da integração |
| `admin-usuarios` | operações de administração de conta (exigem chave de serviço) |
| `ia`, `ia-modelos` | IA técnica do Checklist |
| `sos-ia` | IA do SOS |
| `push` | notificações push: navegador por VAPID, app das lojas por Firebase e APNs (`docs/PUBLICACAO-LOJAS.md`) |
| `placa` | consulta de placa |
| `_compartilhado/` | código comum, incluindo `mapa.ts` (campos Tecnoar ↔ Omie) |

Eram **11 no ar** quando a VPS foi medida (26/10/2026).

## Omie (ERP) — mão dupla

- `omie-envio` usa o **UUID do Tecnoar como código de integração**, então
  reenviar **atualiza** em vez de duplicar.
- O mapeamento de campos é **único** e vive em
  `supabase/functions/_compartilhado/mapa.ts`.
- **Todo campo novo no cadastro de produtos precisa entrar no dicionário antes
  de aparecer na tela.** É o que impede o erro clássico de gravar preço de venda
  numa coluna chamada custo.
- Cliente que perde a tag **não deve ser apagado** (apaga em cascata
  agendamentos, contratos e histórico do SOS): inativar. `[plano]` ainda apaga.

### Comportamento real da API Omie (medido, não documentado por eles)

- `nSaldo` **não é o saldo físico**. O saldo confiável vem do kardex, lançamento
  por lançamento.
- A API **bloqueia após cerca de 4 mil consultas**; a coleta precisa respeitar
  isso (ver `ferramentas/omie-estoque/`).

## Mapas e rotas (SOS)

OSRM de demonstração, Nominatim e tiles do OpenStreetMap. **Não permitem uso
comercial intenso** — contratar provedor quando o volume crescer. `[plano]`

## Notificações

Push por VAPID (`20260911_push_chaves_vapid.sql`), eventos em
`notificacoes_eventos`. `20261008_notificacoes_sem_emoji.sql` tira emoji dos
textos. Lado do aparelho em `src/notificacoes/NotificacoesDoAparelho.tsx`.

## WhatsApp

Atendimento por WhatsApp é **opcional** (`20260927_sos_whatsapp_atendimento.sql`),
documentado em `DOCUMENTACAO-TECNICA.md` seção 13.

## E-mail

SMTP pela **SendPulse**, decidido em 25/10/2026. Plano gratuito: 12.000 por mês,
400 por dia, **50 por hora** (o teto por hora aperta primeiro), mensagem até
1 MB. Quatro templates em `supabase/emails/`, servidos em `public/emails/`,
configuração em `supabase/emails/LEIA-ME.md`. `[travado]` conta em moderação
desde 26/10/2026; o domínio precisa de SPF e DKIM verificados.

## Segredos

Chaves de API ficam **só** em Edge Function ou `.env` fora do Git. No navegador
existe apenas a chave publicável do Supabase; o acesso real é da RLS. **Nunca**
copiar valor de segredo para documento, log, commit ou mensagem.
