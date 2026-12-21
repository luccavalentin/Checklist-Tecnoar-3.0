# Arquitetura compartilhada dos produtos SOS

Versão 1.0 · 21/10/2026 · Proposta técnica; validar na implementação.

Leia também [SOS do cliente](SOS-CLIENTE.md) e [SOS comercial](SOS-PLATAFORMA.md).

## 1. Duas distribuições, um núcleo de produto

Os produtos devem ter nomes, ícones, identificadores de aplicativo, domínios, configuração e ciclos de publicação independentes. Reutilizar componentes e regras por módulos versionados, sem manter cópias divergentes de todo o sistema.

Compartilhar código não exige compartilhar infraestrutura nem dados. Como ponto de partida, preservar o backend atual da Tecnoar e preparar um ambiente de produção próprio para o SaaS comercial. Essa separação reduz a necessidade de modificar o banco operacional do cliente para testar o negócio novo. Trata-se de uma proposta, não de infraestrutura já criada.

```mermaid
flowchart TD
    N[Núcleo versionado: chamados, ofertas, contratos de integração e UI]
    N --> A[App SOS Tecnoar + central no Checklist]
    N --> B[App SOS Rede + gestão comercial]
    A --> TA[Backend e dados da Tecnoar]
    TA --> OA[Adaptador Checklist e Omie]
    B --> TB[Backend comercial com isolamento por empresa]
    TB --> M[Coordenação do marketplace]
    TB --> E[Gestões privadas das empresas]
```

O diagrama representa dependências de produto; não exige criar um serviço separado para cada caixa. Começar com aplicações e backend modular, extraindo serviços somente por necessidade demonstrada.

## 2. Base encontrada no repositório

Inspeção de arquivos e documentação, sem auditoria de produção:

| Evidência | O que indica | Limite da conclusão |
| --- | --- | --- |
| `README.md` e `DOCUMENTACAO-TECNICA.md` | Checklist e SOS integrados; React, TypeScript, Supabase e Omie | Documentação pode diferir do ambiente publicado. |
| `app/src/AppSOS.tsx` | Navegação por perfil de cliente e equipe | Não comprova funcionamento de todos os fluxos. |
| `src/paginas/sos/` e `src/sos/` | Central, configuração, catálogo, API e recursos compartilhados | Requer mapear dependências antes de extrair pacotes. |
| `src/sos/tempoReal.ts` | Assinaturas de eventos e atualização de consultas | Precisa medir custo e comportamento sob carga/reconexão. |
| `src/sos/tipos.ts` | Modelos de prestador, política de ondas e configuração | Prestador não equivale a empresa SaaS isolada. |
| `capacitor.config.ts` e `package.json` | Estrutura Android/iOS e integração de localização nativa | Não comprova aprovação nas lojas ou rastreamento contínuo. |
| Documentação de estoque | Omie como fonte de saldo e compromissos operacionais no SOS/OS | Concorrência e reconciliação precisam de verificação. |

A política documentada atual começa em 60 km e admite expansão sem limite em uma onda final. A mudança para 80 km precisa considerar todas as ondas, a origem geográfica usada e as exceções. Não basta alterar um rótulo.

## 3. Organização recomendada

Estrutura conceitual a adotar gradualmente, sem reorganização integral obrigatória no início:

| Camada | Responsabilidade |
| --- | --- |
| Domínio SOS | Estados, transições, oferta, cancelamento, reserva e eventos. |
| Aplicação | Comandos, autorização, idempotência, coordenação do despacho e integrações. |
| Adaptadores | Checklist/Omie, mapas, notificações, armazenamento e cobrança. |
| UI compartilhada | Tipografia, campos, botões, mapa, estados e padrões de interação. |
| Distribuição Tecnoar | Marca existente, regras e integrações do cliente. |
| Distribuição comercial | Marca da plataforma, gestão por empresa e marketplace. |

Descrever operações por contratos como abrir chamado, aceitar oferta, reservar item e concluir atendimento. Não extrair apenas componentes visuais e deixar regras duplicadas nas duas aplicações. Não criar uma API genérica ampla antes de conhecer os fluxos existentes.

## 4. Identidade, empresas e autorização

- Produto A preserva a identidade e as permissões do ambiente do cliente, corrigindo lacunas verificadas antes de expandir acesso.
- Produto B tem empresas, unidades e vínculos de usuários com papéis. Uma pessoa pode pertencer a mais de uma empresa por vínculos explícitos.
- O contexto ativo de empresa precisa ser validado pelo servidor. Um `empresa_id` recebido do navegador não prova acesso.
- Toda leitura ou escrita privada deve validar pertencimento e permissão; isso inclui arquivos, relatórios, pesquisas, exportações e assinaturas em tempo real.
- Usar RLS nas tabelas expostas e políticas de armazenamento compatíveis com os vínculos. Não decidir autorização por metadados editáveis pelo usuário nem expor chaves administrativas ao aplicativo.
- A identidade de marca selecionada por domínio ou link não concede autorização sobre dados.
- A administração da plataforma deve ter acesso por função, finalidade e trilha de auditoria, com acesso de suporte limitado ao necessário.

RLS é um mecanismo de restrição de linhas no banco; a implementação deve combinar acesso à API com políticas adequadas ao modelo de cada tabela. [Referência oficial do Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security).

## 5. Fluxo e concorrência

O banco/servidor é a autoridade de cada transição. Comandos sensíveis precisam de validação de estado, versão e chave de idempotência.

| Operação | Invariante |
| --- | --- |
| Abrir chamado | Repetição da mesma tentativa não cria chamados duplicados. |
| Aceitar oferta | No máximo uma atribuição ativa por chamado; ofertas vencidas ou revogadas não vencem corrida. |
| Reservar item | Disponibilidade e reserva são verificadas e alteradas atomicamente. |
| Transferir atendimento | Não manter duas equipes responsáveis sem uma política explícita de atendimento conjunto. |
| Finalizar atendimento | Repetir comando não duplica OS, consumo ou cobrança. |
| Cancelar | Libera reservas e encerra ofertas aplicáveis; custos já incorridos seguem regra registrada. |

Expiração de oferta usa relógio do servidor. A interface mostra o prazo restante, mas o cronômetro local não decide o resultado. Mudanças de configuração recebem versão: chamados em andamento mantêm a política atribuída, salvo ajuste autorizado e auditado.

## 6. Tempo real e conexão instável

- Persistir primeiro o estado; publicar atualização depois da confirmação.
- Usar identificador e versão de evento para ignorar duplicação e atualização antiga.
- Ao reconectar, consultar o estado atual; eventos ao vivo não substituem recuperação.
- Mostrar estado de conexão e horário da última atualização relevante.
- Aplicar atualização otimista apenas quando reversível e segura; aceite e reserva só aparecem confirmados após resposta do servidor.
- Separar frequência de GPS da frequência de atualização de listas e relatórios.
- Notificações e ERP usam entrega com repetição controlada e consumidores idempotentes. Registrar falhas definitivas e permitir reprocessamento autorizado.
- Como alternativa à transação distribuída, usar registro persistente de eventos pendentes, processador e reconciliação.

Offline permite rascunhar checklist, diagnóstico e anexos com fila visível. Aceite, reserva, aprovação de orçamento, transferência e confirmação financeira exigem confirmação online. Upload concluído e upload pendente devem ser distinguíveis.

## 7. Geolocalização, mapas e notificações

Guardar coordenadas, precisão, horário da leitura, horário de recebimento e origem: GPS, base ou ajuste manual. Não apresentar localização antiga como posição ao vivo. Retenção e acesso a rastros devem ter finalidade e configuração documentadas.

O raio geográfico seleciona candidatos. A rota calcula deslocamento e previsão. Se houver espera para preparação, somá-la ao percurso. Restrições específicas de guincho ou veículo pesado precisam de suporte do fornecedor; não assumir que uma rota de automóvel atende todos os casos.

Isolar mapas/rotas em adaptador. Avaliar cobertura, termos, cotas, custo e alternativa operacional antes do lançamento. Matrizes de rotas podem comparar distância e duração de múltiplos candidatos. [Referência do Google Maps](https://developers.google.com/maps/documentation/routes/compute_route_matrix).

Alertas devem registrar tentativa, aceite pelo provedor, confirmação disponível e interação do destinatário. Não inventar confirmação de entrega que o canal não fornece. Sem aceite do chamado, avançar conforme política, mesmo que o push tenha sido enviado.

Validar GPS e alertas em aparelhos físicos, com tela bloqueada, permissões negadas, economia de bateria e troca de rede. Android limita localização em segundo plano e requer considerar serviços e permissões apropriados. Nenhuma embalagem nativa garante funcionamento contínuo por si só. [Referência do Android](https://developer.android.com/about/versions/oreo/background-location-limits).

## 8. Estoque e integração ERP

Definir a autoridade de cada campo por integração. Para a Tecnoar, partir da autoridade do Omie sobre saldo descrita no projeto, preservando o controle de compromissos operacionais do SOS/OS.

- Identificar local de estoque: oficina, filial ou veículo de serviço.
- Reserva aponta para item, local, chamado/OS e quantidade; cancelamento ou devolução gera liberação rastreável.
- Transferir item de SOS para OS deve preservar o mesmo compromisso, sem reservar novamente.
- Baixa no ERP e baixa local não podem descontar duas vezes o mesmo consumo.
- Saldo sincronizado, reservas externas e compromissos locais precisam de identificadores de correlação para excluir sobreposição.
- Reconciliar falhas e divergências, mostrando responsável, tentativa e última sincronização.
- No produto B, estoque é privado por empresa; a rede pode receber uma indicação de capacidade, sem expor saldo, custo ou fornecedores a concorrentes.

## 9. Design e acessibilidade

O objetivo é uma experiência operacional sofisticada: hierarquia precisa, boa leitura e ações claras durante uma pane. A direção do produto A preserva a marca existente. O produto B recebe identidade própria antes do lançamento; as especificações não inventam uma marca definitiva.

- Reutilizar tokens e componentes, incluindo regras de tema white label com contraste validado.
- Distinguir interfaces de motorista, mecânico e central por necessidade operacional.
- Dar prioridade a localização, estado, responsável e próxima ação.
- Atender WCAG 2.2 AA como meta de qualidade; validar contraste, foco, teclado, leitores de tela e ampliação de texto.
- Prever alvos de toque de pelo menos 44 × 44 unidades CSS, áreas seguras de tela e textos que não dependam de cor.
- Manter alternativa textual ao mapa e listas utilizáveis sem animação.
- Respeitar redução de movimento; evitar enfeites que atrasem o pedido de ajuda.
- Sem métricas, avaliações, prestadores ou estoque fictícios no produto. Dados sintéticos apenas em testes isolados e claramente identificados.

## 10. Construção e lançamento

- Preservar alterações locais existentes; não resetar arquivos ou credenciais.
- Desenvolvimento, homologação e produção devem ter configuração e dados separados.
- Banco evolui por migrações novas, sem reaplicar arquivos antigos. Verificar a ferramenta e a documentação atual antes de gerar migrações.
- Migrar de modo compatível: adicionar, preencher dados com validação, ativar gradualmente e só depois remover o legado.
- Extrair o núcleo aos poucos e manter testes dos fluxos atuais antes de alterar despacho, estoque e identidade.
- Não introduzir PostGIS ou outro serviço só por antecipação de escala; demonstrar necessidade, plano de teste e compatibilidade.
- Publicação e novas contratações são ações separadas da implementação local.

Dois apps públicos podem ter distribuições próprias. Na oferta white label, começar com gestão/portal personalizados e app de rede compartilhado. Apps de marca exclusivos exigem avaliar a submissão pelo titular e as restrições a variantes repetitivas; não prometer aprovação nas lojas. [Diretrizes da Apple, 4.2.6 e 4.3](https://developer.apple.com/app-store/review/guidelines/).

## 11. Verificação e observabilidade

| Tema | Evidência exigida |
| --- | --- |
| Autorização | Usuário sem vínculo não lê, escreve, assina eventos nem baixa arquivos de outra empresa. |
| Concorrência | Dois aceites simultâneos geram um responsável; duas reservas não excedem o saldo disponível. |
| Idempotência | Repetição de abertura/finalização/evento de cobrança não duplica efeitos. |
| Localização | Leitura antiga é identificada; falha de GPS tem alternativa; limites de raio são testados. |
| Reconexão | Estado é recuperado e ofertas vencidas não reaparecem como válidas. |
| ERP | Indisponibilidade não perde compromissos nem duplica baixas; reconciliação demonstrada. |
| Operação | Sem candidatos, recusa de todos e falha de comunicação têm responsável e próxima ação. |
| Interface | Verificação em celulares reais e desktop; estados vazio, carregando, erro e sem permissão. |
| Recuperação | Backup e restauração ensaiados antes do lançamento; procedimento de retorno documentado. |

No projeto atual, considerar `npm run build` e `npm run test:sos` ao modificar código e regras relevantes. Os nomes de comandos de futuras aplicações deverão ser documentados quando existirem. Esta entrega de documentação não executa testes funcionais dos aplicativos.

Registrar tempo de aceite, chegada, conclusão, falta de cobertura, falha de notificação, idade do GPS, fila de integração e custo por atendimento. Definir metas de latência e capacidade do piloto antes do ensaio de carga; não anunciar números de escala sem medições.
