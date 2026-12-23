# Decisões técnicas

Por que as coisas são assim. **Leia antes de desfazer alguma delas.** Só entram
decisões registradas; nada aqui é suposição. Mais recente no topo.

| Data | Decisão | Por quê |
| --- | --- | --- |
| 23/12/2026 | O azul da Tecnoar é o **marinho #0D1C33**, não o #002061 | a folha oficial da marca apresenta o logo negativo sobre #0D1B33; o #002061 é só o recheio das letras. O cliente rejeitou o #002061 ("azul oceano") |
| 23/12/2026 | Palco do acesso segue o tema inteiro, não só o cartão | pedido do cliente: no modo claro a tela toda é clara |
| 23/12/2026 | O fundo do acesso é uma planta de freio a ar de caminhão, sem número nem medidor | o cliente quer tecnologia que remeta ao ramo; manômetro desenhado seria pressão inventada |
| 23/12/2026 | Entrada do acesso sem `animation-delay` nem `fill-mode`; o degrau mora nos quadros | com `fill: both` e atraso, se a animação não roda o formulário some — a porta trancada |
| 21/12/2026 | Kanban e CRM entram **dentro** do Checklist, no mesmo banco e login | pedido do cliente: não quer sistemas à parte |
| 21/12/2026 | "Isolamento" do atendimento = **cada número é um compartimento** na RLS, não multiempresa | a Tecnoar é a única cliente; o que precisa ficar separado são os números (setor × setor × particular) |
| 21/12/2026 | Número particular: só o dono lê, nem administrador; a IA nunca responde nele | é a conversa pessoal de alguém; a gestão pode desligar o número, não ler |
| 21/12/2026 | Cada número novo cria a **própria** instância na Evolution | não mexer nas instâncias do CRM em uso antes da virada |
| 21/12/2026 | Transferir uma conversa dá acesso **àquela conversa**, não ao número | quem recebe precisa responder sem passar a ver o resto do setor |
| 21/12/2026 | Visual sóbrio: menu marinho, laranja só na ação principal, sem faixa colorida em cartão, sem caixa-alta espaçada | o cliente rejeitou dois protótipos por parecerem artificiais e aprovou este |
| 21/12/2026 | `atendimento-webhook` roda sem JWT | quem chama é a Evolution ou a Meta; a prova é o token do endereço e o segredo do número |
| 31/10/2026 | `.claude/` sai do `.git/info/exclude`: hooks, comandos, `settings.json` e `launch.json` passam a ser versionados | automação fora do Git se perde ao trocar de máquina, e o objetivo da memória é justamente sobreviver a isso. O estado local continua ignorado, mas pelo `.gitignore`, que viaja com o repositório |
| 31/10/2026 | Comando de hook com **caminho relativo**, não absoluto | caminho absoluto funcionava nesta máquina e quebraria em qualquer outra; agora que o arquivo é versionado, portabilidade vale mais que a garantia local |
| 31/10/2026 | Pasta da memória chamada `docs/memoria/` | nenhum arquivo do projeto cita ferramenta de assistência |
| 26/10/2026 | `COMPOSE_FILE` do `.env` da VPS lista os **três** arquivos de compose | com um só, os ajustes de porta eram ignorados em silêncio e o Postgres subiu exposto em `0.0.0.0` numa VPS sem firewall ativo |
| 26/10/2026 | O cliente de banco na VPS roda em container com `--network host` | o Postgres do Supabase **só atende em IPv6**; o host tem, os containers do compose não |
| 26/10/2026 | Conexão ao banco por `PGPASSWORD` e parâmetros, nunca por URL `postgresql://` | senha com `@` quebra a URL |
| 26/10/2026 | Arquivos do Storage migram **só na virada** | migrar antes faz nascerem arquivos novos no meio da janela |
| 25/10/2026 | **SendPulse** como SMTP | plano gratuito de 12.000/mês, 400/dia, 50/hora — o teto por hora é o primeiro a apertar e está muito acima do movimento atual |
| 25/10/2026 | Recomendação: **reaproveitar o JWT secret** na virada | não há motivo para desconectar as quatro contas existentes |
| 24/10/2026 | Peça 3D nova repete material, luz e ângulo do kit | meia dúzia de renders diferentes ao lado de ícones de traço lê como erro, não como escolha |
| 24/10/2026 | O botão SOS continua um `<button>` HTML com aro de reserva no CSS | **pedido de socorro não pode depender de um arquivo de imagem carregar** |
| 24/10/2026 | Peça 3D só acima de ~28 px; abas e atalhos usam um grupo desenhado para 24 px | peça detalhada pequena vira borrão |
| 22/10/2026 | Autorizada a identidade 3D e o motion no SOS, preservando a marca original | pedido explícito do cliente, com os assets entregues |
| 02/10/2026 | **Cobertura comercial (80 km da base) separada da proximidade operacional e do percurso** | eram três coisas num número só: `raio_busca_km` nasceu 80, nunca foi usado, e as ondas foram semeadas com 60 |
| 02/10/2026 | Política de despacho **versionada** em tabela, sem onda ilimitada na versão 2 | mudar faixa ou tempo passa a ser edição de campo na Gestão SOS, sem deploy |
| 30/09–01/10/2026 | Despacho em **ondas**, com a Tecnoar na primeira janela | chamado gritado para todo mundo não dá conta; e **Tecnoar longe vem antes de parceiro perto** por decisão de priorizar a própria operação |
| 30/09/2026 | Onda final como rede de segurança (comportamento antigo) na versão 1 | melhor um mecânico longe do que caminhoneiro sozinho na pista — **revisto na versão 2**, que não tem onda ilimitada |
| 30/09/2026 | `sos_ofertas` fecha a RLS do mecânico | o mecânico vê o chamado porque **tem oferta**, não porque o chamado existe |
| 30/09/2026 | Chave `sos_config.despacho_em_ondas` para voltar ao comportamento antigo | poder reverter sem migração |
| — | **Sem PostGIS**: pré-filtro de retângulo e haversine em `sos_distancia_km` | `npm run test:sos` roda em PGlite, que não tem a extensão; perder a suíte custa mais que o índice ganha. Trocar por `ST_DWithin` depois mexe só em `sos_candidatos` |
| — | Toda view com `security_invoker = true` | sem isso a view roda com os privilégios de quem a criou e contorna a RLS das tabelas de origem |
| — | Migração sempre em arquivo novo; `JA-APLICADAS.json` barra o que reverteria o histórico | reaplicar o monolito `20260912` reinstalava versões antigas de nove funções do SOS, e o teste passava a provar outra coisa |
| — | UUID do Tecnoar como código de integração na Omie | reenviar atualiza em vez de duplicar |
| — | Mapa de campos Omie **único**, em `_compartilhado/mapa.ts` | impede gravar preço de venda numa coluna chamada custo |
| — | Rota sem tela registrada cai em `ModuloPendente` | a interface declara o que não existe em vez de fingir |
| — | Primeira conta criada vira administrador ativo | bootstrap obrigatório: sem ele ninguém poderia aprovar ninguém |
| — | PWA com **atualização por confirmação** | não trocar de versão no meio de um chamado |
| — | Tailwind v4 sem `tailwind.config.js`; tokens em `src/styles/theme.css` | v4 configura por CSS |

## Como registrar uma decisão nova

Uma linha: data, a decisão em uma frase, e **o porquê** — o porquê é o que
impede alguém de desfazer. Decisão de interface com diário mais longo vai para
`DESIGN.md`; decisão de infraestrutura, para `docs/MIGRACAO-SUPABASE-VPS.md`.
Aqui fica sempre o resumo com o link mental para o documento de origem.

## Visual novo acrescenta, não tira (21/12/2026)

O usuário recusou a Visão Geral sem os blocos antigos (ordens por status,
garantias, financeiro e cadastros): repaginar é trocar a aparência e **somar**
o que é novo. Bloco, tela ou mapa que já existe só sai com pedido dele.

Também pediu trabalho direto na `main`, sem ramo.

## A tela se explica pelo desenho, não por legenda (23/12/2026)

O usuário quer que qualquer pessoa entre e saiba onde está e o que fazer sem
texto explicando a tela. Por isso o título repete o menu, a linha que abre tem
seta, o número que filtra é diferente do que só informa e há um laranja por
tela. O duplo clique saiu porque ninguém descobre que ele existe. O claro virou
padrão a pedido dele; quem já gravou "escuro" na conta continua no escuro até
trocar. Como seguir: ver `DESIGN_SYSTEM.md`.

## Banco no domínio do Checklist (21/12/2026)

`api.tecnoarsistemas.com.br` não existe no DNS, então a API entra pelo domínio do
Checklist, por caminho, com prioridade no Traefik. Não depende de DNS nem expõe o
painel. `SUPABASE_URL` nas funções é interno; para o que o WhatsApp precisa
alcançar, usar `enderecoPublico()`.

## IBS e CBS: o banco calcula, ninguém escreve (23/12/2026)

As colunas `base_fiscal`, `valor_ibs`, `valor_cbs`, `valor_com_tributos` e
`tributos_apurados_em` só mudam pela `calcular_tributos_os`, que roda nos
gatilhos. Escrita vinda da API (`anon`, `authenticated`) é desfeita pelo gatilho
`*_fiscal_somente_banco`. **Por quê:** quem edita OS conseguiria mandar um
`update` direto e gravar um valor de CBS qualquer, que sairia no documento.
Pelo mesmo motivo `calcular_tributos_os` não é executável por conta logada.

A data fiscal é a de Brasília (`at time zone 'America/Sao_Paulo'`). **Por quê:**
em UTC, uma OS aberta às 22h de 31/12/2026 já pegaria a alíquota de 2027.

`valor_total` segue sendo a base comercial: toda tela, PDF e carga da Omie lê o
mesmo número de antes. Sem alíquota para a data, as colunas ficam nulas, nunca
zero. IBS e CBS nunca se somam numa coluna só (LC 214/2025, art. 47, § 1º, I).

**Regime manda no destaque.** Regime em branco não apura e diz o motivo; Simples
só destaca a partir de `ibs_cbs_por_fora_desde`; MEI e não contribuinte não
destacam. **Por quê:** no Simples o IBS e a CBS vão dentro do DAS (LC 214/2025,
art. 41), e supor o regime regular cobraria do cliente um tributo indevido.

**Classificação sem regra não apura; item sem classificação usa a alíquota cheia
e é contado na tela.** CST de diferimento, suspensão, monofásico e alíquota fixa
são recusados na tabela. **Por quê:** é melhor ficar em branco do que calcular
errado, e a regra geral da lei é a tributação integral.

Desconto e acréscimo da OS são rateados entre os itens, e a soma dos itens fecha
com o total. OS paga não muda, mesmo que o regime ou a regra mudem depois.

## App das lojas: avisos e Tecno IA (23/12/2026)

- **O código do aparelho fica em `push_inscricoes.endpoint`**, com `plataforma`,
  e só se grava por `push_registrar_aparelho`. **Por quê:** quando outra conta
  entra no mesmo celular a linha ainda é da anterior, e a RLS barraria a troca.
- **O app pergunta ao build se há Firebase** (`VITE_AVISOS_ANDROID`). **Por
  quê:** pedir o registro sem `google-services.json` derruba o app.
- **404 do Firebase só apaga o aparelho com `UNREGISTERED`.** **Por quê:** 404
  puro é projeto errado e apagaria todos os aparelhos.
- **A permissão da IA vale para o provedor em uso**, e a função `sos-ia` recusa
  o cliente sem ela. **Por quê:** a pessoa autoriza uma empresa, não a IA em
  geral, e a tela não é camada de segurança. Placa e endereço do chamado e o
  sobrenome do cliente deixaram de ir ao provedor.
