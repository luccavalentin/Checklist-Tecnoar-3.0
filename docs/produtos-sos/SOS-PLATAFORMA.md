# Produto B — SOS em rede com gestão white label

Versão 1.0 · 21/10/2026 · Nome interno provisório: SOS Rede.

Este documento especifica um produto comercial separado do aplicativo Tecnoar. O nome definitivo, preços e região de lançamento permanecem abertos. Complementa a [arquitetura compartilhada](ARQUITETURA-COMPARTILHADA.md). O prompt de implementação está na seção 15.

## 1. Objetivo e proposta de valor

Construir uma rede regional de socorro para caminhões, conectando motoristas e transportadoras a empresas capazes de atender a pane. As empresas pagam pela gestão operacional e, conforme o plano contratado, pela participação na rede.

O produto combina duas entregas: software que ajuda cada oficina a operar sua própria carteira e um canal de aquisição de atendimentos da plataforma. A gestão deve entregar valor mesmo enquanto a região ainda tem poucos chamados de marketplace.

## 2. Superfícies e modelo white label

| Superfície | Marca | Usuário e propósito |
| --- | --- | --- |
| App SOS Rede | Marca própria da plataforma | Motorista pede socorro; equipe credenciada recebe e executa atendimentos conforme perfil. |
| Gestão web da empresa | Marca configurada da contratante | Central, equipe, cliente, checklist, OS, estoque, orçamento e indicadores privados. |
| Portal da empresa | Marca da contratante, domínio/subdomínio configurado | Entrada e acompanhamento da carteira própria. |
| Administração da plataforma | Marca da plataforma | Credenciamento, planos, regiões, distribuição, suporte e acompanhamento da rede. |

White label inicial significa personalizar marca, tema, comunicação e domínio da gestão/portal, dentro de um produto padronizado. Não significa entregar código-fonte diferente ou um aplicativo nas lojas para cada empresa.

Uma distribuição nativa exclusiva pode ser um produto adicional posterior, com identidade, publicação e manutenção próprias. O lançamento tem dois apps públicos no conjunto: SOS Tecnoar e SOS Rede. Cada um pode acomodar motorista e mecânico por perfil.

## 3. Perfis, credenciamento e ativação

- Motorista/solicitante: cria pedido, acompanha e recebe documentos autorizados.
- Gestor de frota/aprovador: acompanha veículos vinculados e autoriza orçamento conforme vínculo.
- Dono/gestor da empresa: administra equipe, unidades, permissões, operação e plano.
- Operador: recebe ofertas para a empresa e coordena atendimento.
- Mecânico: disponibilidade, deslocamento, execução, checklist e evidências.
- Estoquista/financeiro: acesso limitado às funções atribuídas.
- Operador da plataforma: acompanha rede e trata exceções dentro do seu escopo.
- Suporte autorizado: acesso temporário e auditado quando necessário.

Fluxo de entrada da empresa: cadastro → identificação e verificação operacional → bases e cobertura → serviços e capacidade → equipe/permissões → marca → testes de recebimento → ativação na rede.

O cadastro de gestão pode existir antes de credenciamento para receber chamados públicos. Pagamento de plano não aprova automaticamente capacidade técnica. Registrar situação, validade de verificações, responsável e motivo de suspensão. A lista de documentos exigidos é uma decisão operacional a confirmar; não inventar certificação ou selo oficial.

Uma mesma pessoa pode operar em mais de uma empresa por vínculos explícitos. Trocar empresa limpa o contexto/cache relevante e revalida permissões; não transfere a carteira.

## 4. Gestão privada e origem dos chamados

| Origem | Visibilidade e distribuição | Receita da plataforma |
| --- | --- | --- |
| Portal ou canal próprio da empresa | Privado; segue equipe e regras da empresa | Assinatura; outras cobranças somente conforme contrato. |
| Marketplace SOS Rede | Coordenação da plataforma; ofertas a empresas elegíveis | Participação na rede e eventual comissão configurada. |
| Contrato de transportadora/frota | Rede e preços contratados, com fallback definido | Modelo contratado para aquela conta. |
| Encaminhamento entre empresas | Compartilhamento pontual, autorizado e rastreável | Eventual regra de indicação previamente definida. |

Origem é um dado persistido, não inferido da empresa que acabou atendendo. Guardar contrato e versão de regra comercial aplicável. Uma origem privada só passa à rede com autorização/política específica; não converter o estoque de clientes da oficina em leads públicos.

Contratar apenas gestão não implica participação na rede. Desativar participação impede novas ofertas públicas, sem apagar histórico nem abandonar atendimento em curso.

## 5. Funcionamento regional do SOS

### 5.1 Elegibilidade

Um pedido público chega à coordenação da plataforma com local confirmado, tipo de serviço, veículo, descrição e contato. O servidor procura empresas considerando:

1. Situação credenciada e participação ativa na rede.
2. Cobertura da base/unidade sobre o ponto do caminhão.
3. Categoria, especialidade, ferramentas e capacidade para o veículo.
4. Horário, equipe/capacidade disponível e compromissos em andamento.
5. Previsão de mobilização e deslocamento.
6. Capacidade de peças quando o diagnóstico permitir conhecê-la.

Cobertura inicial pode usar raio configurável por unidade, com 80 km como valor sugerido de cadastro, não como limite universal de toda a rede. Aceitar configuração por área/corredor em evolução, com uma representação de cobertura vigente e sem conflito entre regras.

Filtrar geometricamente antes de consultar rotas de muitos candidatos. Identificar estimativas quando GPS, trânsito ou fornecedor de rota não estiver disponível. Região comercial, raio e percurso rodoviário não são a mesma medida.

### 5.2 Distribuição e aceite

Ordenar candidatos elegíveis por previsão de chegada, aptidão e histórico operacional confiável, com regras explicáveis e versionadas. Evitar comparar uma empresa sem histórico como se tivesse avaliação ruim; usar tratamento explícito para novos participantes.

Enviar ofertas a pequenos grupos com prazo do servidor e máximo de destinatários configurado. Sem candidatos ou com recusa de todos, avançar imediatamente. A expansão respeita limites de cobertura e orçamento/deslocamento informados ao solicitante.

A empresa pode operar em dois modos:

- Central aceita e indica equipe dentro de prazo: existe aceite da empresa, mas o motorista vê “Equipe em definição” até haver responsável confirmado.
- Mecânico elegível aceita diretamente em nome da empresa, conforme delegação: servidor confirma simultaneamente empresa, equipe e capacidade.

Uma chamada possui no máximo uma atribuição ativa de empresa e uma equipe responsável, salvo política futura de atendimento conjunto. O aceite da empresa reserva capacidade por prazo; falta de equipe não mantém o caminhoneiro preso indefinidamente. Vencido o prazo de mobilização, escalar ou redistribuir com evento explícito.

Transferência encerra atribuição anterior, ofertas e acessos operacionais que não são mais necessários. O registro do serviço já realizado e as obrigações de histórico permanecem com visibilidade limitada.

### 5.3 Sem atendimento e conflitos

Definir limite total de busca, motivo de encerramento e responsável por assumir exceção. Mostrar falta de cobertura de forma honesta, com próximo passo e canal configurado. Não simular busca infinita para manter o usuário no aplicativo.

Não prometer exclusividade territorial, atendimento 24 horas ou preferência por pagamento de plano. Participação paga pode habilitar módulos e acesso à rede; elegibilidade operacional continua obrigatória. Serviços patrocinados de descoberta, caso existam depois, devem ser identificados e separados do despacho de socorro.

## 6. Ciclo operacional e módulos da gestão

Reutilizar o domínio comum: pedido → triagem → ofertas → aceite → preparação → deslocamento → chegada → diagnóstico/orçamento → aprovação → execução → finalização → OS/conclusão.

| Módulo | Escopo mínimo |
| --- | --- |
| Central | Mapa e lista, fila, detalhe, equipe, conversa, SLA interno e exceções. |
| Clientes e veículos | Carteira privada, vínculos de frota, contatos e histórico autorizado. |
| Checklist | Modelos versionados por serviço, respostas, fotos, pendências e evidências. |
| OS | Origem do pedido, responsável, itens, mão de obra, documentos e conclusão idempotente. |
| Orçamento | Versão aprovada, deslocamento, material, serviços e acréscimos. |
| Estoque | Locais, reservas, transferências, consumo, devolução e conciliação. |
| Equipe | Perfis, especialidades, disponibilidade, unidades e capacidade. |
| Rede | Credenciamento, participação, cobertura, ofertas e histórico de execução. |
| Indicadores | Volume, aceite, chegada, resolução, cancelamento, estoque e resultado por origem. |
| Assinatura | Plano, limites, vigência, situação e histórico de cobrança da gestão. |

Gestão deve funcionar para empresa sem ERP externo. Integrações são adaptadores opcionais por contratante, com credenciais próprias no servidor e mapeamento de identificadores. Não acoplar todo o produto comercial à conta Omie da Tecnoar.

Estoque real nunca é compartilhado integralmente com concorrentes. O mecanismo de seleção pode consultar uma capacidade ou disponibilidade específica, autorizada e limitada. Confirmar peça conhecida antes de prometer execução; quando faltar diagnóstico, usar triagem.

## 7. Modelo de dados conceitual e isolamento

Os nomes abaixo são conceitos de domínio, não uma ordem para criar tabelas iguais sem ler o banco atual.

| Domínio | Entidades/conceitos | Regra principal |
| --- | --- | --- |
| Empresas | Empresa, unidade, vínculo, papel e configuração de marca | Isolamento por empresa, inclusive consultas e arquivos. |
| Operação privada | Cliente, veículo, OS, orçamento, estoque e checklist | Pertencimento explícito à empresa; sem carteira global acessível. |
| Marketplace | Solicitação da rede, localização, oferta, atribuição e evento | Propriedade da coordenação da plataforma, com autorização específica. |
| Compartilhamento | Acesso do solicitante, oferta limitada e concessão de execução | Abrange recurso, destinatário, finalidade, validade e revogação. |
| Comercial | Plano, assinatura, direito de uso, fatura e regra de comissão | Versão e idempotência por evento financeiro. |
| Integração | Conta externa, mapeamento, evento pendente e reconciliação | Credenciais e fila isoladas por empresa. |

Pedidos públicos da rede não se tornam legíveis a todos por terem empresa ainda indefinida. Usar políticas específicas para solicitante, coordenação e empresas ofertadas. Uma oferta fornece uma visão mínima necessária para decidir; dados completos de execução só são liberados ao responsável confirmado.

Vínculo de usuário deve ser validado no servidor e nas políticas do banco. Validar acesso nas tabelas relacionadas, armazenamento, relatórios, exportação, canais em tempo real e links compartilhados. URLs ou IDs previsíveis não concedem autorização.

Quando o serviço da rede gerar OS privada, ligar os dois registros por identificador, contrato e projeção autorizada de andamento. Evitar cópias completas divergentes do atendimento. Alterações materiais devem ser eventos/versionadas; não permitir que uma empresa troque origem ou regra de comissão no navegador.

## 8. Marca, domínio e design

O app público recebe uma identidade de plataforma própria, distinta da Tecnoar. Confirmar nome, logotipo e direção visual antes da publicação; o nome interno SOS Rede não é marca aprovada.

Cada contratante configura logo, cores permitidas, nome comercial, contatos e comunicações no painel/portal. Usar tokens de tema com contraste validado, prévia e fallback acessível. Não aceitar CSS/HTML arbitrário como personalização.

Domínio personalizado requer validação de posse, configuração de DNS/TLS e vínculo único ativo. Um domínio informa marca e roteamento; o usuário ainda precisa de permissão para dados privados.

Experiência sofisticada:

- Motorista: localização, pedido rápido, busca transparente, empresa/equipe confirmadas, previsão e orçamento claro.
- Equipe: oferta legível, contexto de empresa evidente, kit, execução, evidências e sincronização.
- Gestão: fila operacional, mapa/lista, estoque e exceções, com detalhes financeiros restritos ao papel.
- Plataforma: cobertura por região/categoria/horário, capacidade, empresas e chamados sem solução.

Mostrar a empresa executora mesmo dentro do app da plataforma. Não apresentar a marca da rede como prova de que existe equipe própria em todo o território. Sem avaliações ou contadores inventados. Estados sem empresa, sem cobertura e sem dados são parte obrigatória do design.

## 9. Planos, cobrança e comissão

Modelo proposto para validar no piloto, sem preços fixados:

| Oferta | Base de cobrança proposta | Entrega |
| --- | --- | --- |
| Gestão | Mensalidade por empresa, com limites claros | Operação da carteira própria. |
| Gestão + Rede | Mensalidade com acesso à rede credenciada | Recebimento de oportunidades elegíveis; não garantia de volume. |
| White label ampliado | Implantação e recorrência adicional | Marca, portal/domínio e configuração acordada. |
| Enterprise | Contrato específico | Múltiplas unidades, integrações e necessidades comprovadas. |
| Comissão de rede | Evento de serviço verificável e regra contratada | Apenas origens e eventos expressamente cobertos. |

Separar a cobrança de assinatura do pagamento do socorro. Plano, limites e autorização precisam existir no servidor; esconder menus não impede uso indevido da API.

No primeiro lançamento, é possível registrar orçamento e cobrança do serviço sem intermediar dinheiro. Nesse modo, não exibir botão de pagamento concluído ou repasse automático inexistente. Assinatura pode iniciar com cobrança externa/manual e conciliação rastreável, sem simular gateway.

Antes de habilitar comissão automática ou pagamentos integrados, definir fato gerador, base de cálculo, cancelamento, reembolso, contestação e repasse, com fornecedor e regras confirmados. Eventos de gateway precisam de verificação, deduplicação e reconciliação. Não fazer comissão sobre chamado privado por mera passagem pelo sistema.

Inadimplência e redução de plano seguem política contratada e comunicada. Não apagar dados nem interromper cegamente o atendimento já aceito; limitar novas ações de forma controlada, preservando conclusão, consulta autorizada e procedimento de exportação.

## 10. Administração e operação da rede

- Ver empresas, situação de credenciamento, regiões e categorias realmente cobertas.
- Ativar/suspender novas ofertas sem esconder consequências em chamados em curso.
- Editar política de distribuição com versão, autor e vigência.
- Acompanhar chamados sem aceite, mobilização vencida, atrasos e reclamações.
- Tratar cancelamento, disputa e transferência com evidência e responsável.
- Separar métricas de oportunidade enviada, entregue quando comprovável, aceita e concluída.
- Auditar acesso de suporte e exportação de dados.
- Visualizar saúde de canais, mapas, GPS, integração e cobrança.

Definir suporte operacional e plantão reais antes de prometer disponibilidade pública. O software oferece meios de operação; não substitui equipes de atendimento e parceiros com capacidade.

## 11. Escopo e fases de lançamento

| Fase | Entrega | Condição para avançar |
| --- | --- | --- |
| B0 — Fundação | Ambiente separado, empresas, vínculos, RLS, arquivos e configuração | Duas empresas independentes com testes negativos de acesso. |
| B1 — Gestão | Central, cadastro, checklist, OS, estoque e orçamento | Uma operação privada completa por empresa, sem ERP obrigatório. |
| B2 — Rede piloto | Credenciamento, cobertura, ofertas, atribuição e rastreio | Atendimento interempresas controlado com origem e acessos corretos. |
| B3 — Comercialização | Planos, limites, marca, domínio e cobrança definida | Habilitação e cobrança reais, com tratamento de falhas. |
| B4 — Expansão | Novas regiões e integrações; pagamento/repasse se contratados | Custo, cobertura, suporte e capacidade demonstrados. |

Interface e design acompanham cada fase, evitando deixar usabilidade e estados de erro para o final. Integração de dinheiro, IA, apps exclusivos por empresa e contratos complexos com seguradoras ficam fora do primeiro escopo, salvo alteração expressa.

## 12. Critérios de aceite

| ID | Cenário | Resultado obrigatório |
| --- | --- | --- |
| B01 | Empresas A e B usam gestão simultaneamente | Clientes, peças, documentos e indicadores ficam isolados. |
| B02 | Usuário tenta trocar empresa_id ou acessar URL/API/arquivo de outra empresa | Servidor, banco, arquivos e eventos negam acesso. |
| B03 | Usuário tem vínculo legítimo com duas empresas | Troca explícita de contexto; sem vazamento por cache ou assinatura anterior. |
| B04 | Empresa contrata só gestão | Opera carteira sem publicar dados ou receber oferta pública automaticamente. |
| B05 | Chamado privado entra pelo portal da empresa | Não é distribuído nem tarifado como lead da rede sem regra autorizada. |
| B06 | Pedido público ainda sem atribuição | Não fica visível a todas as empresas; ofertas contêm somente dados permitidos. |
| B07 | Empresa fora da região, sem aptidão ou indisponível | Não recebe oferta incompatível mesmo com plano superior. |
| B08 | Duas empresas aceitam ao mesmo tempo | Um vencedor; ofertas restantes encerradas e capacidade consistente. |
| B09 | Empresa aceita, mas não define equipe no prazo | Solicitante vê estado correto; central escala/redistribui com auditoria. |
| B10 | Todos recusam ou prazo total termina | Exceção visível e responsável; sem busca infinita ou cobertura inventada. |
| B11 | Atendimento é transferido | Nova atribuição consistente e revogação do acesso operacional desnecessário anterior. |
| B12 | Duas reservas disputam última peça da mesma empresa | Não excedem o saldo; estoque de outra empresa não é usado implicitamente. |
| B13 | Marca ou domínio de uma empresa muda | Efeito limitado à marca correta, com contraste e autorização preservados. |
| B14 | Evento de cobrança chega duplicado/fora de ordem | Não duplica fatura, comissão ou liberação de plano. |
| B15 | Assinatura vence com socorro em execução | Aplicar política sem abandonar atendimento nem apagar histórico. |
| B16 | Troca de rede, GPS antigo e notificações bloqueadas | Estado recuperável e limites visíveis; sem confirmação inventada. |
| B17 | Serviço finaliza novamente por repetição | Uma conclusão e uma OS correspondente, com efeitos idempotentes. |
| B18 | Empresa sem ERP contratado | Gestão nativa funciona e não usa credenciais/cadastros da Tecnoar. |
| B19 | Suporte consulta dados de empresa | Escopo, autorização e auditoria demonstráveis. |
| B20 | Carteira/origem é exportada ou solicitante consulta histórico | Exportação e histórico respeitam escopo; sem revelar carteira de terceiros. |

## 13. Indicadores para expansão

Medir por região, categoria e faixa de horário: empresas disponíveis, capacidade, pedidos, falta de cobertura, tempo até aceite, mobilização, chegada, conclusão, cancelamento, resolução no local e satisfação verificada.

Medir por origem: receita, custos variáveis, comunicação/mapas, suporte e margem de contribuição com custos explicitados. Acompanhar ativação, retenção e cancelamento das empresas contratantes. Não usar quantidade de cadastrados como substituto de capacidade disponível.

Não fixar metas comerciais, retorno ou economia sem dados do piloto. Ensaiar carga com volume e critérios de latência definidos antes do teste.

## 14. Decisões a confirmar sem bloquear a fundação

Nome comercial, marca, região piloto, categorias, condições de suporte, preços, comissões e fornecedor de pagamentos. Até confirmação, manter parâmetros e estados explícitos; não ativar cobrança ou promessa pública fictícia.

Antes de vender, revisar contrato, tratamento de dados, responsabilidades pelo serviço, compartilhamentos autorizados e comunicação de cancelamento. Este documento define requisitos de produto, não declara conformidade jurídica.

## 15. Prompt pronto para implementação

Copie o bloco abaixo. Se a equipe não tiver os arquivos, anexe esta especificação e a arquitetura compartilhada.

~~~text
Atue como responsável de produto SaaS, arquitetura, UX/UI e engenharia. Construa um produto comercial de SOS para caminhões com gestão white label e distribuição regional entre empresas credenciadas. “SOS Rede” é nome interno provisório. O app público comercial é separado do SOS Tecnoar.

Leia as instruções locais e docs/produtos-sos/SOS-PLATAFORMA.md e ARQUITETURA-COMPARTILHADA.md. Se houver repositório existente, inspecione README.md, DOCUMENTACAO-TECNICA.md, src/sos, app e central atual para identificar o que pode ser reutilizado. Não presuma que cadastro de prestadores já equivale a SaaS com empresas isoladas. Preserve alterações locais e o ambiente operacional do cliente.

ARQUITETURA
Reutilize um núcleo versionado de domínio, componentes e contratos de integração, com distribuições independentes. Preserve o backend atual da Tecnoar; prepare o ambiente comercial separado como padrão de implantação, sem migrar dados do cliente por conveniência. Comece modular, sem microserviços obrigatórios ou reescrita integral.

SUPERFÍCIES
Crie app SOS Rede com perfis de motorista e equipe, gestão web privada por empresa, portal com marca configurável e administração da plataforma. White label inicial cobre marca, tokens, comunicação e domínio da gestão/portal. Não gere um app de loja por oficina no primeiro lançamento. Marca/domínio não concedem acesso a dados.

GESTÃO E REDE
A empresa pode contratar apenas gestão e trabalhar sua carteira sem participar da rede. A participação pública é explícita e requer credenciamento operacional. Clientes, veículos, OS, estoque, equipe, integrações e relatórios são privados. Ofereça gestão nativa sem exigir ERP; integrações externas usam credenciais e mapeamentos próprios de cada empresa. Não dependa da conta Omie da Tecnoar.

ORIGENS
Persistir origem do chamado: canal próprio da empresa, marketplace, contrato de frota ou encaminhamento autorizado. Origem determina visibilidade, contrato e eventual comissão; não pode ser alterada arbitrariamente pelo navegador. Carteira privada não vira lead público automaticamente.

DESPACHO REGIONAL
Filtre empresa por credenciamento, participação, cobertura da base/unidade sobre o local da pane, especialidade, veículo, recursos, horário e capacidade. Raio é configurável por unidade, com 80 km como sugestão inicial de cadastro, não limite universal. Compare previsão de mobilização e chegada entre candidatos aptos. Ofereça em grupos pequenos, com prazo e limite total definidos no servidor; avance imediatamente quando etapa está vazia ou todos recusam. Plano mais caro não permite ignorar aptidão. Não prometa exclusividade regional nem cobertura 24 horas sem operação real.

ACEITE E EXECUÇÃO
Permita central da empresa aceitar e indicar equipe dentro de prazo, ou mecânico delegado aceitar diretamente. O servidor garante uma única empresa/equipe responsável e capacidade consistente. Enquanto não houver equipe confirmada, mostre “Equipe em definição”. Expiração de mobilização precisa escalar/redistribuir. Transferências revogam acessos operacionais desnecessários, preservando histórico autorizado.
Fluxo completo: solicitação, triagem, oferta, aceite, preparação, deslocamento, chegada, diagnóstico, orçamento versionado, aprovação, execução, checklist, peças, finalização, OS e avaliação. Comandos críticos e geração de OS são idempotentes.

ISOLAMENTO
Modele empresa, unidade, vínculos e papéis. Valide contexto de empresa no servidor e use RLS e políticas de arquivos compatíveis. Teste consultas, escritas, relacionamentos, relatórios, exportações, links e assinaturas em tempo real. Pedido público sem empresa atribuída não fica público por ter empresa_id vazio: use propriedade da plataforma e permissões específicas. Oferta expõe só dados mínimos; atribuição libera dados necessários à execução. Nunca exponha chaves administrativas nem use metadados editáveis pelo usuário como autorização. Suporte tem acesso limitado e auditado.

ESTOQUE E CONFIABILIDADE
Estoque e reserva são privados por empresa/local; reserva concorrente não excede saldo. SOS e OS compartilham compromisso sem duplicar baixa. Rede recebe só capacidade autorizada, não saldo/custo privado. Mostre GPS e sincronização com horário. Recupere estado após reconectar. Offline permite rascunhos identificados; aceite, reserva e aprovação só se confirmam online. Notificação enviada não significa entrega nem aceite. Prepare filas idempotentes, reprocessamento e reconciliação de integrações.

COMERCIAL
Modele assinatura, direitos de uso, limites e histórico. Separe mensalidade do software e pagamento do socorro. Não invente preços ou percentual de comissão. Chamado privado não é comissionado só por usar o sistema. No início, cobrança externa/manual pode ser registrada com conciliação verdadeira; não simule gateway. Pagamento/repasse integrado é etapa posterior com fornecedor e regras confirmados, verificação de eventos, idempotência, reembolso e disputa. Inadimplência não abandona serviço já aceito nem apaga histórico.

DESIGN
Crie experiência sofisticada e operacional, com identidade da plataforma distinta da Tecnoar. Marca final depende de decisão antes de publicar. Use tipografia legível, hierarquia precisa, mapa/lista, estados transparentes, controles de toque grandes e animação discreta. White label usa tokens e validação de contraste; não CSS arbitrário. Atenda acessibilidade e alternativa textual ao mapa. Não invente avaliações, métricas, empresas online ou cobertura para preencher a interface.

EXECUÇÃO
Trabalhe nas fases B0 fundação, B1 gestão, B2 rede piloto, B3 comercialização e B4 expansão. Comece por duas empresas independentes de teste e prove isolamento antes de ampliar funcionalidades. Use dados sintéticos apenas em ambientes de teste claramente identificados. Entregue cada etapa utilizável, verificando os critérios B01–B20 da especificação: isolamento, troca de contexto, origens, cobertura, concorrência, prazo de equipe, transferência, estoque, marca, cobrança duplicada, inadimplência, reconexão, OS e suporte. Use migrações novas e documentação atual das ferramentas. Não publique, contrate serviços pagos ou altere produção apenas por este prompt.

ENTREGA
Informe o que foi construído e reutilizado, arquivos e migrações, configuração por ambiente, testes executados e resultados, limitações e decisões comerciais pendentes. Não declare o marketplace pronto para escala sem piloto regional, custo, suporte e capacidade demonstrados.
~~~
