# Saúde da memória

Registro das auditorias da própria memória (`/memoria-auditar`). Não é
documentação do sistema: é controle de qualidade dos documentos.

## O que a auditoria verifica

1. **Referências quebradas** — arquivo citado que não existe mais.
2. **Documentos velhos** — código mudou depois da última revisão do documento.
3. **Conflitos** — dois documentos afirmando coisas diferentes.
4. **Marcas ausentes** — afirmação sem `[ok]`, `[?]`, `[plano]` etc.
5. **Segredos** — qualquer valor que pareça chave, token ou senha.
6. **Redundância** — conteúdo duplicado entre documentos ou copiado da
   documentação de origem.

## Auditoria de 31/10/2026 (instalação)

| Verificação | Resultado |
| --- | --- |
| Referências de arquivo | conferidas pelo verificador: nenhum caminho citado está ausente. **Isso não garante o contrário**: havia documentação existente que a memória deixou de citar (ver abaixo) |
| Segredos | **nenhum valor** de `.env`, chave, token ou senha copiado. Caminhos e nomes de variável, sim; valores, não |
| Marcas de confiabilidade | aplicadas em `DEVELOPMENT_STATUS`, `BUSINESS_RULES`, `DATABASE`, `API_INTEGRATIONS` e `DESIGN_SYSTEM` |
| Redundância | documentos apontam para `DOCUMENTACAO-TECNICA.md` em vez de copiá-la; nenhuma lista de tabelas foi duplicada |
| `validar-memoria.mjs` | **executado**: 17/17 documentos, 0 erro, 0 aviso, 7 notas (trechos `[?]`/`[velho]` conhecidos) |
| Hooks | os quatro **executados à mão** com entrada simulada: saída 0, checkpoint gravado, registro de sessão criado |
| Disparo real dos hooks | **confirmado** em 31/10 e 01/11/2026 pelos rastros em arquivo: `inicioSessao` e `pendente: null` no estado, checkpoint reescrito no `SESSION_HANDOFF`, três linhas em `memoria-sessoes.log` |

Dois defeitos do próprio verificador foram encontrados e corrigidos nesse
primeiro teste: alarme falso de segredo na frase "JWT secret: reaproveitar o
atual", e checagem de citação que só olhava a raiz (dava 56 avisos falsos para
caminhos curtos como `comum/ui.tsx`). O `.trim()` da saída do `git status
--porcelain` também comia o primeiro caractere do primeiro arquivo da lista
(`.gitignore` virava `gitignore`) — corrigido em `_comum.mjs`.

## Teste de recuperação — 31/10/2026

Simulação em **contexto novo**, sem acesso ao histórico desta sessão: apenas
`CLAUDE.md`, `docs/memoria/`, o código e o Git. As 10 perguntas de controle
(objetivo, tecnologias, funcionalidades, o que está em desenvolvimento, última
tarefa, pendências, regras imexíveis, próximos passos, como rodar e testar, o
que falta verificar) foram **todas respondidas corretamente**.

O teste também achou **sete defeitos na memória**, todos conferidos no código e
**corrigidos**:

| # | Defeito | Correção |
| --- | --- | --- |
| 1 | Paleta tratada como "conflito a resolver" | **não era conflito**: `src/styles/theme.css` usa a do `README.md` (Checklist) e a do `DESIGN.md` é do app SOS. Agora estão as duas, identificadas por produto |
| 2 | Contagem de caminhos sujos escrita à mão (78) divergindo do hook (80) | os documentos passam a apontar para o checkpoint automático, que é medido |
| 3 | "393 chamadas em 64 telas" e "~25 `eslint-disable`" sem fórmula | números atribuídos à auditoria de 13/09, mais a medição de hoje (60 arquivos; 30 ocorrências em 20 arquivos) e o comando para remedir |
| 4 | `test:sos` descrito como "PostgreSQL local" | é **PGlite**, e isso explica a ausência de PostGIS |
| 5 | Rota oculta `/cadastros/especialidades` omitida | registrada em `MODULES.md` |
| 6 | 11 rotas de `/sos` pareciam 11 telas | **10 apontam para o mesmo `CentralSOS`**, que escolhe a aba pelo `pathname`; registrado |
| 7 | `docs/CHAT-TECNOAR-ATIVACAO.md`, `docs/manual/`, `scripts/testes-chat/` e `scripts/banco/` fora do índice | acrescentados; o nome truncado `comparar...` virou `comparar-impressao.mjs` |

### O risco de método, registrado de propósito

Esta memória foi escrita inteira em **um dia**, descrevendo meses de trabalho.
Ela é coerente consigo mesma porque nasceu junta, **não porque foi validada ao
longo do tempo**. Os sete defeitos acima são todos do mesmo tipo: resumo de
outro documento sem abrir o código. Ao usar um trecho sem marca de verificação
numa decisão que importa, **confira no código**.

### Conflitos conhecidos e não resolvidos

| Conflito | Onde | Como resolver |
| --- | --- | --- |
| Despacho a **60 km** vs. cobertura de **80 km** | `DOCUMENTACAO-TECNICA.md` seção 13 vs. `20261002_sos_cobertura_80km.sql` | conferir `sos_politica_despacho` e `sos_bases` no banco; corrigir a seção 13 |
| **71 tabelas + 7 views** vs. **96 tabelas** | `DOCUMENTACAO-TECNICA.md` seção 4 vs. medição da VPS de 26/10/2026 | recontar e atualizar a seção 4 |

### Lacunas assumidas

- `deploy/README.md` **não foi lido**: o domínio do Checklist está marcado `[?]`
  em [PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md).
- Nada que dependa do **banco de produção** foi verificado nesta instalação:
  quais migrações estão aplicadas, as "111 de 117 funções" e as 96 tabelas vêm
  do backteste de 25–26/10/2026 e exigiriam credencial para reconferir.
- Não existe teste de unidade nem de interface no projeto, então a memória não
  tem como afirmar que uma tela "funciona" — só que está no ar.
- A matriz de permissões não foi copiada para a memória (está na seção 5 da
  documentação técnica, que é grande e estável).
- Nenhuma conversa anterior foi recuperada. **O que não estava em arquivo, em
  commit ou no contexto desta sessão não foi preservado** — não há como
  recuperar histórico de conversa já apagado.

## Próxima auditoria

Rodar `/memoria-auditar` depois de: resolver os três conflitos acima, o próximo
commit grande, ou a virada para a VPS.
