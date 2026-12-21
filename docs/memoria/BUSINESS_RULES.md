# Regras de negócio

**Leia antes de alterar qualquer comportamento.** Nenhuma delas se "melhora"
sem pedir. Fonte: `DOCUMENTACAO-TECNICA.md` seções 1, 5, 6 e 13,
`MANUAL-DO-USUARIO.md` e as próprias migrações.

## 1. Honestidade da interface (regra fundadora) `[ok]`

Sem dado real, estado vazio. Erro, estado de erro com nova tentativa. Resultado
zero, zero. **Nenhum botão pode parecer funcional sem funcionar.** Rota sem tela
registrada cai em `ModuloPendente`, que declara que o módulo não está no ar.
Proibido dado de demonstração, número inventado, ETA chutado, avaliação
fabricada.

## 2. Cliente única `[ok]`

A Tecnoar é a única cliente. Sem multi-tenancy, sem conta de empresa, sem
seletor de organização.

## 3. Caminho do veículo, em ordem `[ok]`

`01 Recepção → 02 Ordem de Serviço → 03 Checklist Entrada → 04 Checklist Saída
→ 05 Saída do Pátio`. A numeração é a operação, não enfeite. Pular etapa não é
atalho a oferecer.

## 4. Acesso

- O banco nasce **sem nenhum usuário**. A **primeira conta criada em "Solicitar
  acesso" vira o administrador ativo** — é o bootstrap obrigatório, sem ele
  ninguém poderia aprovar ninguém. `[ok]`
- Todas as contas seguintes nascem **pendentes**, sem perfil e sem privilégio,
  até que um administrador libere. `[ok]`
- Três camadas de permissão (perfil, permissão de usuário, recurso) descritas em
  `DOCUMENTACAO-TECNICA.md` seção 5, com a matriz completa.
- **RLS ativa em todas as tabelas**; views com `security_invoker = true`. A
  interface **não** é camada de segurança.

## 5. SOS — ciclo do chamado `[ok]`

```
sos_abrir_chamado → recebido / procurando_mecanico
sos_aceitar       → a_caminho          (posição ao vivo nos dois lados)
sos_avancar       → no_local
sos_avancar       → servico_iniciado   (diagnóstico, itens, fotos)
sos_avancar       → servico_finalizado → OS gerada sozinha
sos_avaliar       → concluido
```

- A ordem é **regra do banco**: `sos_avancar` recusa pular etapa.
- **Cliente** cancela até a etapa configurada. **Mecânico nunca cancela.** A
  **central** cancela com permissão `sos:cancelar` e **motivo obrigatório**.
- Toda mudança vai para `sos_eventos`; ação da central vai para `auditoria`.

## 6. SOS — despacho em ondas `[ok]`

O chamado **não é oferecido a todo mundo**: vai em ondas que se abrem no tempo e
no espaço, e a Tecnoar tem a primeira janela. As faixas são **dados, não
código**: tabela `sos_politica_despacho`, uma linha por onda. Mudar raio ou
tempo é editar campo na Gestão SOS, sem deploy.

- **Tecnoar longe vem antes de parceiro perto** — decisão deliberada de
  priorizar a própria operação. A central reordena se quiser o contrário.
- `sos_ofertas` é o registro de a quem foi oferecido e o que respondeu, e é o
  que **fecha a RLS**: o mecânico vê o chamado porque **tem oferta**, não porque
  o chamado existe.
- Onda vazia não faz ninguém esperar (segue na mesma transação). Recusa de todos
  encurta a espera. Emergência encurta o prazo por
  `sos_config.onda_emergencia_pct` (50% por padrão).
- `sos_girar_ondas` roda no pg_cron **a cada 15 s**; `sos_vigiar`, a cada 30 s.
- Chave de desligar: `sos_config.despacho_em_ondas = false` volta ao
  comportamento antigo **sem migração**. No **modo manual** o chamado nasce
  `recebido`, nunca passa pelo despacho (`onda_atual = 0`) e a fila é da central.

## 7. SOS — cobertura de 80 km `[?]`

Migração `20261002_sos_cobertura_80km.sql` separa três coisas que estavam num
número só:

1. **Cobertura comercial** — da **base/filial** da oficina até o caminhão
   parado. Diz se o chamado pertence à área prioritária. **São os 80 km**, e
   **não** dependem de onde o mecânico está agora. O limite é **inclusivo**:
   80,00 km está dentro.
2. **Proximidade operacional** — posição recente da equipe até o caminhão. Diz
   qual equipe é apta; é o que seleciona o candidato da onda.
3. **Percurso e previsão** — origem efetiva da saída até o caminhão. Diz quanto
   tempo leva (preparação mais viagem).

Cada base em `sos_bases` tem o seu `raio_cobertura_km` (padrão 80). O chamado
**nasce sabendo** sua cobertura (`cobertura_km`, qual base, `dentro_cobertura`).
Política **versionada**: versão 2 é Tecnoar na cobertura, reforço próprio,
parceiro autorizado, **exceção da central** — e **sem onda ilimitada**.
Prestador sem base com coordenada devolve linha nenhuma: **cobertura
desconhecida é diferente de cobertura zero**, e quem chama trata isso.

> `[velho]` `DOCUMENTACAO-TECNICA.md` seção 13 ainda descreve as ondas com 60 km
> e uma onda 6 ilimitada. A migração `20261002` é posterior e **não está
> commitada**; confirmar no banco qual versão da política está valendo antes de
> mexer em despacho.

## 8. SOS — distância sem PostGIS `[ok]`

O Supabase tem a extensão, mas `npm run test:sos` roda em PGlite, que não —
e perder a suíte custa mais que o índice ganha. O raio é cortado por
**pré-filtro de retângulo** sobre `sos_mecanicos_posicao_ix` e só os
sobreviventes passam pelo haversine de `sos_distancia_km`. A distância é **em
linha reta**; a previsão de chegada vem da rota (OSRM) **depois** do aceite.
Posição mais velha que `sos_config.posicao_valida_min` (120 min) não vale
distância: usa-se a base do prestador.

## 9. Omie `[ok]`

- O mapeamento de campos é **único**, em
  `supabase/functions/_compartilhado/mapa.ts`. **Campo novo no cadastro de
  produtos entra no dicionário antes de aparecer na tela** — é o que impede
  gravar preço de venda numa coluna chamada custo.
- Reenvio **atualiza** em vez de duplicar (UUID do Tecnoar como código de
  integração).
- Cliente que perde a tag **deve ser inativado, não apagado**: apagar cai em
  cascata sobre agendamentos, contratos e histórico do SOS. `[plano]` hoje apaga.

## 10. Migrações `[ok]`

Mudança de schema é **arquivo novo**. Nunca reaplicar arquivo antigo. Detalhe e
a armadilha do monolito do SOS em [DATABASE.md](DATABASE.md).

## 11. Marca `[ok]`

Três versões oficiais em `public/brand/`; `<Logo>` escolhe pelo tema. **Não**
criar símbolo reduzido alternativo, recolorir, redesenhar ou substituir a marca
por texto digitado, iniciais ou interpretação gerada.

## Atendimento por WhatsApp (21/12/2026)

- Cada número é um compartimento: tem as próprias conversas e contatos. O mesmo
  cliente em dois números são dois contatos.
- Três tipos de número: **da equipe** (todo o atendimento), **por setor** (o setor e
  quem estiver na lista) e **particular** (só o dono).
- Conversa de número particular não é vista nem pela gestão, não é transferida e a IA
  nunca responde nela.
- Transferir dá acesso àquela conversa, não ao número. Concluída, uma mensagem nova
  do cliente abre outro atendimento na fila do número, sem o responsável antigo.
- Assumir a conversa pausa a IA. Emergência na estrada sai da IA para a equipe.
- Resultados e configuração da IA aparecem só para a gestão.
