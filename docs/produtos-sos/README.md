# Criação dos dois produtos SOS

Versão 1.0 · 21/10/2026 · Especificação proposta para desenvolvimento.

Este pacote documenta dois aplicativos separados para o público, com identidade e operação próprias, que reutilizam um núcleo tecnológico. Os requisitos descrevem o produto desejado; não certificam funcionalidades já disponíveis nem autorizam implantação em produção.

## Documentos

| Documento | Finalidade |
| --- | --- |
| [Arquitetura compartilhada](ARQUITETURA-COMPARTILHADA.md) | Limites entre produtos, aproveitamento do projeto, dados, integrações, confiabilidade e sequência técnica. |
| [SOS exclusivo do cliente](SOS-CLIENTE.md) | Especificação do SOS Tecnoar integrado ao Checklist, incluindo cobertura inicial de 80 km e prompt de implementação. |
| [SOS comercial e gestão white label](SOS-PLATAFORMA.md) | Especificação da rede regional, gestão por empresa, monetização, isolamento e prompt de implementação. |

## Decisão de produto

| Tema | Produto A: SOS exclusivo | Produto B: SOS comercial |
| --- | --- | --- |
| Nome de trabalho | SOS Tecnoar | SOS Rede; nome comercial ainda a definir |
| Aplicativo | Aplicativo próprio da oficina | Outro aplicativo, com a marca da plataforma |
| Usuários no celular | Motorista e mecânico, com experiências por perfil | Motorista e equipe das empresas participantes, com experiências por perfil |
| Central | Módulo SOS do Checklist existente | Gestão web independente por empresa e administração da plataforma |
| Prioridade de atendimento | Equipe do cliente dentro da cobertura configurada | Empresas aptas na região do caminhão |
| Cobertura inicial | 80 km ajustáveis por base/filial | Área configurada por unidade, com expansão controlada |
| Dados operacionais | Ambiente do cliente | Ambientes lógicos separados por empresa |
| White label | Marca do cliente | Painel e portal com marca de cada contratante; app exclusivo como evolução opcional |
| Modelo comercial | Implantação e recorrência | Gestão por assinatura, participação na rede e serviços adicionais |

Dois aplicativos não significam quatro aplicativos obrigatórios: cada produto pode atender motorista e mecânico no mesmo aplicativo, com autorização e navegação próprias. Painéis de operação são aplicações web. Não compartilhar uma sessão ou uma base de clientes entre os dois produtos por conveniência técnica.

## Como usar os prompts

1. Para evoluir o SOS do cliente, leia `SOS-CLIENTE.md` e copie o bloco da seção **Prompt pronto para implementação**.
2. Para desenvolver a plataforma comercial, use o bloco equivalente em `SOS-PLATAFORMA.md`.
3. Entregue o arquivo completo do produto e `ARQUITETURA-COMPARTILHADA.md` à equipe ou ao agente que executará o trabalho. Os prompts têm contexto suficiente para orientar o início, mas os critérios detalhados estão nas especificações.
4. Execute por etapas verificáveis. O primeiro resultado deve distinguir o que existe, o que precisa ser adaptado e o que será construído.
5. Prompts orientam desenvolvimento; não representam acesso concedido a serviços pagos, publicação nas lojas ou alteração da produção.

## Premissas adotadas

- A Tecnoar é o cliente de referência do produto A, conforme o repositório atual.
- O produto B pertence ao operador da plataforma; empresas contratam a gestão e podem aderir à rede.
- A participação de uma empresa na rede é explícita. Contratar gestão não expõe automaticamente sua carteira.
- Os 80 km iniciais são um raio geográfico da base da oficina até o caminhão. Distância por estrada e previsão de chegada são calculadas separadamente.
- O produto A prioriza a própria operação, com prazo limitado e alternativas configuradas.
- O produto B distribui oportunidades conforme aptidão, cobertura e disponibilidade. Plano mais caro não substitui esses critérios.
- Nenhuma marca comercial nova, tarifa, fornecedor pago ou promessa de atendimento 24 horas foi definida.

## Sequência recomendada

| Etapa | Entrega | Evidência para avançar |
| --- | --- | --- |
| 1. Diagnóstico | Inventário do SOS existente e lacunas | Fluxos e dependências mapeados, sem assumir que documentação prova produção. |
| 2. Piloto exclusivo | Produto A utilizável na operação do cliente | Chamado real controlado do início à conclusão, com estoque e OS conciliados. |
| 3. Gestão comercial | Produto B com duas ou mais empresas de teste independentes | Isolamento, configuração de marca e gestão comprovados. |
| 4. Rede regional | Distribuição entre empresas de uma região piloto | Cobertura, aceite, chegada e chamados sem atendimento medidos. |
| 5. Escala | Novas regiões, integrações e ofertas | Capacidade operacional, custos e suporte sustentáveis no piloto. |

São etapas propostas, sem estimativa contratual de prazo ou investimento. Não prometer alcance nacional antes de validar a operação regional.

## Decisões que permanecem abertas

| Decisão | Padrão para desenvolvimento | Quando confirmar |
| --- | --- | --- |
| Nome e marca do produto B | Identificação interna “SOS Rede”, sem publicar marca provisória | Antes de comunicação e publicação. |
| Categorias de serviço | Cadastro configurável; usar as realmente atendidas no piloto | Antes da ativação comercial de cada região. |
| Área piloto | A definir com capacidade das empresas | Antes de aceitar demanda pública. |
| Prazo das ondas | Configurável e explicitamente identificado como parâmetro do piloto | Antes do piloto operacional. |
| Preços e comissões | Recursos parametrizáveis, sem valores inventados | Antes de contratação/cobrança. |
| Pagamentos no marketplace | Inicialmente orçamento e registro de cobrança; pagamento integrado é etapa separada | Antes de habilitar recebimento e repasse. |
| Fornecedores de mapas e comunicação | Adaptadores, orçamento e cotas observáveis | Antes da contratação e do lançamento. |
| Disponibilidade prometida | Horário e capacidade reais da rede | Antes de divulgar níveis de serviço. |
| Apps exclusivos de white label | Fora do primeiro lançamento | Mediante demanda e avaliação de distribuição nas lojas. |

## Limite desta entrega

Foram criadas especificações e prompts. A aplicação, seu banco, a configuração de 80 km, notificações, estoque e publicação não foram alterados por esta documentação.
