# Produto A — SOS exclusivo integrado ao Checklist

Versão 1.0 · 21/10/2026 · Nome de referência: SOS Tecnoar.

Este documento é uma especificação de criação/evolução, não uma descrição de tudo que já funciona. Complementa a [arquitetura compartilhada](ARQUITETURA-COMPARTILHADA.md). O prompt de implementação está na seção 14.

## 1. Objetivo e proposta de valor

Oferecer socorro para caminhões com uma experiência semelhante à simplicidade de pedir uma corrida: solicitar, conhecer o responsável, acompanhar a chegada e entender o andamento. A execução considera a realidade da manutenção: triagem, especialidade, ferramentas, peças, diagnóstico e orçamento.

A oficina do cliente tem prioridade dentro de um raio inicial de 80 km ajustável, sem manter o motorista indefinidamente esperando pela equipe própria. O atendimento integra os cadastros e processos do Checklist e se transforma em OS sem duplicar cliente, veículo, reserva ou consumo.

Resultado esperado: reduzir o tempo entre pedido e resposta, melhorar a resolução no local e dar visibilidade à operação e ao motorista.

## 2. Aplicativo, central e usuários

Um aplicativo com identidade do cliente e experiências diferentes conforme o papel. A central continua no Checklist web.

| Perfil | Ações principais | Limites |
| --- | --- | --- |
| Motorista/solicitante | Informar pane e localização, acompanhar, conversar e registrar avaliação | Vê apenas chamados e veículos autorizados. |
| Proprietário/gestor de frota | Acompanhar veículos e aprovar orçamento quando designado | Não recebe acesso genérico à oficina. |
| Mecânico | Disponibilidade, oferta, deslocamento, checklist, diagnóstico e peças | Vê ofertas válidas e atendimentos atribuídos conforme política. |
| Operador da central | Triagem, despacho, acompanhamento, exceções e comunicação | Poderes financeiros e de cancelamento dependem de permissão. |
| Estoquista | Reservas, separação, transferência, devolução e divergências | Acesso operacional necessário, sem privilégios administrativos implícitos. |
| Gestor | Equipe, cobertura, política, relatórios e permissões | Mudanças sensíveis têm auditoria. |
| Parceiro autorizado | Receber e executar ofertas encaminhadas | Não acessa carteira, estoque e chamados privados da Tecnoar sem autorização. |

A pessoa que solicita pode não ser a pessoa que paga ou aprova. Registrar solicitante, proprietário/frota, aprovador e responsável pela cobrança separadamente.

## 3. Escopo do primeiro lançamento operacional

Inclui solicitação, geolocalização com ajuste manual, triagem, ofertas, aceite, preparação, rastreio, comunicação, orçamento, checklist, peças, conclusão, OS e avaliação. Inclui cobertura de 80 km configurável, controle da central e parceiros já credenciados quando habilitados.

Não inclui marketplace público entre empresas independentes, comercialização de franquias regionais, preço dinâmico automático, diagnóstico autônomo por IA ou expansão nacional. Pagamento integrado pode ser uma evolução; o lançamento precisa registrar orçamento, responsável financeiro e situação da cobrança de forma verdadeira.

## 4. Jornada do motorista

1. Abrir o app ou link de solicitação. Reaproveitar identificação e veículo quando já conhecidos, sem exigir cadastro extenso antes de registrar o pedido mínimo.
2. Confirmar ponto do caminhão: GPS, pino manual ou referência com rodovia, km, sentido e ponto de apoio. Informar quando a posição é aproximada.
3. Selecionar veículo e tipo de problema, com descrição breve e anexos opcionais. Categorias precisam corresponder à capacidade real da oficina.
4. Confirmar contato e enviar. Só mostrar “Solicitação recebida” após confirmação do servidor.
5. Acompanhar a busca e, após atribuição, equipe, identificação, preparação, previsão e última posição atualizada.
6. Conversar e acessar contato alternativo configurado. Compartilhamento do acompanhamento usa acesso limitado ao chamado, revogável e com prazo.
7. Acompanhar diagnóstico e orçamento. O aprovador correto confirma uma versão discriminada, incluindo condições de deslocamento e itens adicionais conhecidos.
8. Receber resumo, evidências, OS/documento permitido ao seu perfil e avaliar após o serviço efetivo.

Sem disponibilidade, explicar a situação e a ação da central. Não exibir “mecânico a caminho” enquanto não houver aceite e saída confirmados. Se a pessoa estiver em risco, oferecer orientação curta de segurança e acesso ao canal operacional configurado; não prometer cobertura de serviços públicos de emergência.

## 5. Jornada do mecânico e da central

O mecânico informa disponibilidade e unidade/equipe. A central visualiza disponibilidade, capacidade e atualização de posição; ausência de sinal recente não equivale a equipe livre e rastreável.

Oferta mostra local e referência da pane, categoria, distância estimada, recursos conhecidos, prazo e condições operacionais aplicáveis. Antes do aceite, limitar identificação pessoal ao necessário. Após aceite confirmado, abrir preparação, checklist de saída, retirada de peças e navegação.

Ao chegar, registrar chegada e diagnóstico. Fotos e GPS são evidências auxiliares, com correção justificada para imprecisão; não bloquear automaticamente um atendimento legítimo por uma leitura ruim. Acrescentar itens ao orçamento e coletar nova aprovação quando o escopo/valor aprovado mudar. Registrar checklist final, consumo, devolução e conclusão.

A central possui mapa e lista sincronizados, fila por etapa, alertas de exceção e visão de capacidade. Pode atribuir ou transferir com justificativa, sem dar a duas equipes a mesma responsabilidade por acidente. Toda exceção registra autor, horário e motivo.

## 6. Cobertura e despacho de 80 km

### 6.1 Três medidas independentes

| Medida | Origem → destino | Uso |
| --- | --- | --- |
| Cobertura comercial | Base/filial da oficina → ponto do caminhão | Pertencimento à área prioritária; padrão de 80 km. |
| Proximidade operacional | Posição recente da equipe → caminhão | Seleção da equipe apta. |
| Percurso e previsão | Origem efetiva da saída → caminhão | Tempo de viagem, preparação e condições de deslocamento. |

O padrão do raio é geográfico e inclusivo: distância menor ou igual ao limite. A central pode configurar outra política de distância, mas precisa identificá-la e não trocar silenciosamente “raio” por “quilometragem por estrada”. Exibir ambas quando relevantes.

### 6.2 Política proposta para o piloto

| Etapa | Público elegível | Regra de passagem |
| --- | --- | --- |
| Prioridade própria | Equipe própria apta para chamado dentro da cobertura | Prazo configurado; sem candidatos, avançar imediatamente. |
| Reforço autorizado | Parceiros aptos permitidos pela política da oficina | Executar quando a etapa anterior não produzir aceite. |
| Exceção da central | Chamado sem cobertura/capacidade ou fora do limite permitido | Central assume; expansão exige regra habilitada ou decisão registrada. |

Prazos são parâmetros do piloto, não constantes fixadas aqui. Definir também um limite total para busca automática. Recusa de todos antecipa a próxima etapa. Chamado fora dos 80 km não fica bloqueado sem orientação: segue ao fluxo de exceção ou expansão previamente habilitado.

Não manter oferta final ilimitada por herança da configuração antiga. Parceiros e ampliação de raio dependem de opções explícitas. Prioridade da casa não elimina a necessidade de prazo, capacidade e informação ao solicitante.

### 6.3 Elegibilidade e desempate

Primeiro excluir equipe inativa, sem permissão, fora de horário/capacidade, incompatível com serviço ou sem condição de executar. Depois ordenar por previsão de chegada, especialidade, preparação e capacidade de resolução. Peça desconhecida no pedido pode exigir triagem; não tratar ausência de diagnóstico como falta certa de estoque.

Posição velha não entra como atual. A base pode servir como estimativa identificada, com confirmação de disponibilidade. Evitar usar uma tolerância antiga de posição sem testar sua adequação ao socorro.

No aceite, servidor valida oferta, prazo, chamado e capacidade; atribuição é atômica. Ofertas concorrentes são encerradas. Operador e mecânico que tentam aceitar ao mesmo tempo recebem o mesmo resultado final.

## 7. Estados e regras do atendimento

Os nomes abaixo são estados de negócio propostos. Mapear os estados existentes antes de alterar enums, RPCs ou histórico. Usar subetapas quando isso preservar compatibilidade.

| Etapa | Significado | Próxima condição |
| --- | --- | --- |
| Recebido/triagem | Pedido persistido e dados mínimos recebidos | Definir elegibilidade ou solicitar complemento. |
| Buscando equipe | Ofertas válidas em andamento | Aceite ou exceção da central. |
| Aceito/em preparação | Responsável confirmado, preparando saída | Saída registrada. |
| A caminho | Equipe em deslocamento | Chegada registrada. |
| No local/diagnóstico | Inspeção inicial | Orçamento ou escopo já autorizado aplicável. |
| Aguardando aprovação | Versão de orçamento enviada | Aprovação válida ou recusa. |
| Em execução | Serviço autorizado em andamento | Encerramento técnico. |
| Serviço finalizado | Evidências e itens conferidos | OS e pendências administrativas reconciliadas. |
| Concluído | Encerramento operacional registrado | Avaliação e histórico; pagamento pode continuar pendente. |
| Cancelado | Interrupção registrada com motivo | Encerrar ofertas e tratar reservas/custos. |

Não converter pagamento pendente em falha técnica nem exigir avaliação para declarar serviço realizado. Cancelamento após deslocamento segue regra conhecida antes da contratação; não inventar taxas no momento da recusa. Impedir saltos de etapa sem exceção autorizada e auditada.

## 8. Estoque, checklist e OS

- Reutilizar cliente, veículo, produto e serviço do Checklist. Cadastro de solicitante avulso deve ser conciliável, sem copiar toda a carteira.
- Manter local de estoque por oficina, filial e veículo de atendimento quando ativado.
- Operar reserva, separação, transferência, uso e devolução com quantidade, unidade, usuário e vínculo ao atendimento.
- Reservar atomicamente e mostrar falta de peça antes da promessa de execução. Permitir solicitação de compra/separação com situação explícita.
- A reserva que vira item de OS permanece o mesmo compromisso. A integração ERP deve reconhecer consumo já lançado e evitar dupla baixa.
- Mostrar saldo disponível, compromissos relevantes, última sincronização e divergência. Falha de Omie não cria saldo estimado apresentado como real.
- Checklist tem modelo e versão por serviço/veículo; respostas mantêm a versão aplicada, fotos, observações, responsáveis e horários.
- Campos obrigatórios precisam ser aplicáveis ao serviço. Exceção justificada tem permissão e registro.
- Finalização cria ou vincula OS uma única vez, com origem SOS e rastreabilidade dos itens.
- Guardar confirmação de orçamento vinculada à versão, autor e horário; acréscimo exige aprovação complementar quando necessário.

## 9. Inventário de telas

| Superfície | Telas/estados obrigatórios |
| --- | --- |
| Motorista | Entrada, veículo/contato, localização, problema, confirmação, busca, acompanhamento, conversa, orçamento, conclusão, histórico e conta. |
| Mecânico | Disponibilidade, ofertas, detalhe da oferta, preparação/kit, atendimento, navegação, checklist, diagnóstico, peças, orçamento e finalização. |
| Central | Mapa/lista, detalhe do chamado, equipe, prestadores, cobertura/ondas, estoque/pendências, contratos e relatórios conforme módulos habilitados. |
| Transversal | Sem GPS, precisão baixa, sem rede, envio pendente, sem equipe, oferta expirada, acesso negado, erro recuperável e orçamento alterado. |

## 10. Direção de experiência e design

Preservar a identidade Tecnoar e suas marcas oficiais. A base visual documentada usa navy #081830, laranja #FC6400 e ciano #00A8E8; verificar contraste em cada aplicação. Não criar novo símbolo ou recolorir logo sem uma decisão de marca específica.

A sofisticação deve aparecer no cuidado operacional: tipografia legível, alinhamento preciso, mapa limpo, estados inequívocos e transições discretas. Não usar vitrines de funcionalidades, números fictícios ou decoração que compita com “Pedir socorro”.

- Motorista: uma ação principal por etapa, localização confirmável, pouca digitação, andamento compreensível e dados da equipe.
- Mecânico: comandos grandes, uso com uma mão, sequência de execução e evidência de sincronização.
- Central: densidade adequada a desktop, lista sempre disponível, filtros persistentes e alertas acionáveis.
- Mapa nunca é o único meio de compreender o chamado. Oferecer endereço/referência, distância, responsável e linha do tempo em texto.
- Temas claro/escuro, teclado, foco, leitura assistiva e movimento reduzido seguem os requisitos compartilhados.

## 11. Dados e configurações mínimas

| Grupo | Conteúdo mínimo |
| --- | --- |
| Chamado | Origem, solicitante, veículo, localização e precisão, categoria, prioridade, estado, política aplicada, equipe e horários. |
| Oferta | Destinatário, onda, validade, motivo da seleção, resposta e versão. |
| Orçamento | Versão, itens, deslocamento, total, condições e aprovador. |
| Peças | Produto, local, quantidade, reserva/consumo e correlação com OS/ERP. |
| Checklist | Modelo/versão, respostas, evidências, autor e sincronização. |
| Configuração | Bases, raio padrão de 80 km, horários, especialidades, prazos, parceiros e permissão de expansão. |
| Operação | Frequência/validade de posição, canais, escalonamento, limites de cancelamento e perfis. |

Evitar tabelas paralelas que duplicam dados existentes. Novas estruturas devem partir do inventário real e preservar histórico.

## 12. Critérios de aceite

| ID | Cenário | Resultado obrigatório |
| --- | --- | --- |
| A01 | Chamado a 79,9 km, 80 km e 80,1 km da base | Limite inclusivo correto; fora da área segue política explícita. Usar tolerância numérica documentada. |
| A02 | Raio alterado de 80 para outro valor autorizado | Novos despachos usam a versão nova; chamados ativos seguem versão atribuída, salvo intervenção auditada. |
| A03 | GPS da equipe antigo, base conhecida | Base aparece como estimativa; não como posição ao vivo. |
| A04 | Equipe própria sem aptidão ou indisponível | Não receber oferta indevida; etapa vazia não provoca espera desnecessária. |
| A05 | Todos recusam ou ninguém aceita | Avançar/escalar; sem repetição infinita ou expansão não autorizada. |
| A06 | Dois aceites simultâneos, inclusive operador e mecânico | Um responsável confirmado e resposta consistente para os demais. |
| A07 | Dois chamados disputam a última peça | Uma reserva válida; o outro vê indisponibilidade/pendência. |
| A08 | Cancelar ou devolver peça | Liberar compromisso correto e manter histórico. |
| A09 | SOS vira OS e integração é repetida | Uma OS por operação e nenhum consumo duplicado. |
| A10 | Cai a rede durante checklist e durante aceite | Rascunho fica pendente; aceite não confirmado não aparece como adquirido. |
| A11 | Orçamento muda depois da aprovação | Aprovação anterior não autoriza automaticamente a nova versão. |
| A12 | Cliente ou parceiro tenta acessar chamado alheio por URL/API/arquivo | Acesso negado também no servidor e nos eventos. |
| A13 | Tela bloqueada, push negado ou GPS interrompido | Operação não presume entrega/rastreio; central identifica falha e aplica alternativa. |
| A14 | ERP indisponível na conclusão | Serviço e compromissos preservados; pendência visível e reprocessamento idempotente. |
| A15 | Interface móvel e central desktop | Sem corte de ações, navegação acessível e estados verdadeiros para dados vazios/erros. |

## 13. Entregas por etapa

1. Inventariar implementação atual, estados, despacho, estoque, OS e integrações; registrar lacunas.
2. Implementar cobertura e política de prioridade, com testes de fronteira, prazo e concorrência.
3. Completar jornada do motorista, mecânico e central, com estado consistente em tempo real.
4. Validar reserva, checklist, orçamento, OS e conciliação Omie.
5. Aplicar direção visual e acessibilidade preservando a marca; verificar em celular e desktop.
6. Ensaiar GPS, alertas, falhas de rede e recuperação em aparelhos físicos; executar piloto controlado.

Para cada etapa, entregar comportamento utilizável, evidências dos critérios aplicáveis e limitações restantes. Métricas: tempo até aceite, preparação, chegada, resolução no local, falta de peça, cancelamento e pendências de integração. Metas serão definidas com os dados do piloto.

## 14. Prompt pronto para implementação

Copie o bloco abaixo. Se os documentos não estiverem disponíveis no ambiente de execução, anexe esta especificação e a arquitetura compartilhada.

~~~text
Atue como responsável de produto, arquitetura, UX/UI e engenharia. Evolua o SOS exclusivo da Tecnoar integrado ao Checklist existente. A tarefa é implementar por etapas verificáveis, aproveitando o que funciona no repositório, com experiência operacional sofisticada.

Leia README.md, DOCUMENTACAO-TECNICA.md, instruções locais e docs/produtos-sos/SOS-CLIENTE.md e ARQUITETURA-COMPARTILHADA.md, quando disponíveis. Inspecione o código antes de decidir o que criar. Não confunda documentação com evidência de produção e não reescreva o sistema inteiro por padrão. Preserve alterações locais preexistentes.

PRODUTO
Um aplicativo com a marca Tecnoar, com experiências de motorista e mecânico por perfil, e uma central dentro do Checklist web. É um produto separado do app comercial SOS Rede. Reutilize cadastros, OS, catálogo e integrações existentes. Não exponha a carteira do cliente a um marketplace.

FLUXO
Solicitação com contato, veículo e localização confirmada; triagem; busca; aceite; preparação; deslocamento; chegada; diagnóstico; orçamento e aprovação; execução com checklist e peças; finalização; OS e avaliação. Separe solicitante, proprietário/frota, aprovador e pagador. Mapeie estados existentes e preserve histórico antes de ampliar estados ou RPCs.

DESPACHO
O raio prioritário padrão é de 80 km, ajustável por base/filial. Por padrão, é distância geográfica da base ao caminhão e inclui o limite de 80 km. Separe cobertura, posição recente da equipe e percurso por estrada. Calcule previsão com preparação mais viagem. Ofereça primeiro à equipe própria apta, por prazo configurável; depois somente a parceiros autorizados; sem solução, escale à central. Etapa sem candidatos avança imediatamente. Defina limite total de busca. Não herde silenciosamente ondas ilimitadas existentes e não amplie área sem regra habilitada ou decisão auditada. Registre a versão da política em cada chamado. O servidor decide expiração e garante um único vencedor do aceite.

ESTOQUE E OS
Use o catálogo real e modele locais de estoque quando necessário. Reserve atomicamente, registre separação, transferência, consumo e devolução. Não prometa peça inexistente. A transferência de SOS para OS não pode duplicar compromisso. Integre com Omie respeitando a autoridade de saldo existente, com identificadores de correlação, fila de falhas e reconciliação. Finalização repetida não duplica OS nem baixa.

TEMPO REAL E CONFIABILIDADE
Atualize estado, ofertas, conversa, localização, orçamento e estoque conforme a permissão. Mostre horário da última posição e conexão. Recupere o estado após reconectar. Offline permite rascunhos identificados de checklist/anexos, mas aceite, reserva e aprovação exigem confirmação do servidor. Não trate envio de push como entrega ou aceite. Valide alertas e GPS em aparelhos físicos com tela bloqueada e restrições de bateria.

DESIGN
Preserve a marca oficial Tecnoar e o sistema visual existente. Use a paleta documentada navy #081830, laranja #FC6400 e ciano #00A8E8 com contraste validado. Crie hierarquia precisa, tipografia legível, mapa limpo, botões grandes e transições discretas. Motorista tem poucos passos; mecânico tem sequência de execução; central tem mapa, fila e exceções. Atenda acessibilidade, foco, teclado, redução de movimento e alternativa textual ao mapa. Não invente métricas, avaliações, estoque, mapas ao vivo ou botões funcionais.

EXECUÇÃO E VALIDAÇÃO
Comece pelo inventário do existente e plano de entregas; em seguida implemente a primeira etapa completa e avance conforme dependências. Cubra os critérios A01–A15 da especificação: fronteira do raio, configuração versionada, ausência/recusa de candidatos, GPS antigo, aceite concorrente, disputa de estoque, cancelamento, orçamento revisado, reconexão, isolamento e falha de ERP. Use testes pertinentes e comandos reais do projeto; não invente resultado de testes. Mudanças de banco entram em migrações novas. Não publique nem altere produção apenas por este prompt.

ENTREGA
Apresente o que foi implementado, arquivos alterados, migrações e configuração necessárias, evidências de verificação e limitações. Não declare lançamento pronto enquanto os fluxos críticos e o piloto operacional não forem comprovados. Quando faltar decisão comercial, mantenha configuração explícita e indique a pendência sem fabricar uma regra contratual.
~~~
