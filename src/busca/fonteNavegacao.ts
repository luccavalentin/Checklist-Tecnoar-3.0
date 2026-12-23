import { registrarFonteBusca, type ResultadoBusca } from './registro'
import { NAVEGACAO, TODOS_ITENS } from '@/layout/navegacao'

export function normalizar(s: string) {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

const GRUPO_DE = new Map<string, string>(
  NAVEGACAO.flatMap((g) => g.itens.map((i) => [i.rota, g.rotulo] as const)),
)

/**
 * Como a oficina chama cada tela. Quem digita "dívida" ou "cliente sumido"
 * precisa chegar ao lugar certo sem saber o nome que o menu dá.
 */
const APELIDOS: Record<string, string> = {
  '/visao-geral': 'inicio painel resumo do dia',
  '/atendimento': 'whatsapp conversa mensagem zap',
  '/tarefas': 'kanban quadro atividade pendencia',
  '/sos': 'socorro guincho emergencia estrada',
  '/sos/chat': 'mensagem conversa aplicativo',
  '/sos/mecanicos': 'plantao equipe rua localizacao',
  '/sos/cobertura': 'raio mapa area base filial distancia',
  '/cadastros/usuarios': 'funcionario colaborador acesso login senha',
  '/cadastros/funcoes': 'cargo mecanico',
  '/cadastros/veiculos': 'placa caminhao carreta frota',
  '/cadastros/produtos': 'peca preco codigo',
  '/cadastros/servicos': 'mao de obra preco',
  '/cadastros/status-os': 'etapa fluxo situacao',
  '/cadastros/tags': 'etiqueta marcador',
  '/operacao/recepcao': 'entrada chegada placa receber caminhao',
  '/operacao/ordens-de-servico': 'os orcamento abrir',
  '/operacao/saida': 'liberar entregar recibo pagamento',
  '/operacao/garantias': 'retorno termo recusa reclamacao',
  '/operacao/pecas-em-teste': 'laboratorio bancada protocolo',
  '/operacao/patio': 'quadro caminhoes andamento',
  '/operacao/modo-tv': 'televisao tela parede',
  '/operacao/minha-operacao': 'minhas os cronometro tempo',
  '/relacionamento/crm': 'cliente sumido parado inativo ligar historico',
  '/relacionamento/follow-up': 'lembrete retorno ligar contato',
  '/comercial/estoque': 'peca saldo quantidade minimo',
  '/gestao/financeiro': 'cobrar divida receber dinheiro fatura boleto caixa vendas',
  '/gestao/indicadores': 'relatorio numeros desempenho',
  '/gestao/debitos-fiscais': 'imposto tributo reforma',
  '/gestao/performance': 'pontos ranking premiacao equipe',
  '/gestao/checklist-5s': '5s limpeza organizacao diario oficina',
  '/inteligencia/tecnoar-ia': 'perguntar duvida assistente robo',
  '/inteligencia/base-tecnica': 'manual artigo procedimento',
  '/inteligencia/ebooks': 'apostila pdf',
  '/sistema/integracoes': 'omie sincronizar',
  '/sistema/perfis-e-permissoes': 'acesso liberar bloquear',
  '/sistema/dados-da-empresa': 'cnpj endereco logo timbre',
  '/sistema/identidade-fiscal': 'imposto regime aliquota nota',
  '/sistema/configuracoes': 'meu perfil senha foto tema claro escuro',
}

registrarFonteBusca({
  id: 'navegacao',
  rotulo: 'Ir para',
  ordem: 0,
  async buscar(termo) {
    const t = normalizar(termo)
    if (!t) return []
    const achados: ResultadoBusca[] = []

    for (const item of TODOS_ITENS) {
      const grupo = GRUPO_DE.get(item.rota) ?? ''
      if (normalizar(item.rotulo).includes(t) || normalizar(grupo).includes(t) || (t.length >= 3 && APELIDOS[item.rota]?.includes(t))) {
        achados.push({
          id: `nav:${item.rota}`,
          titulo: item.rotulo.replace(/^\d{2}\s+/, ''),
          subtitulo: grupo,
          rota: item.rota,
          icone: item.icone,
        })
      }
    }

    return achados.slice(0, 8)
  },
})
