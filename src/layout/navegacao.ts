import {
  BadgePercent,
  BarChart3,
  Blocks,
  BookOpen,
  Boxes,
  Brain,
  BriefcaseBusiness,
  Building2,
  CalendarCheck,
  CalendarClock,
  DoorOpen,
  Factory,
  ClipboardCheck,
  ClipboardList,
  Cog,
  FileText,
  FlaskConical,
  Gauge,
  Handshake,
  HardHat,
  LayoutDashboard,
  Landmark,
  LayoutList,
  Library,
  KanbanSquare,
  ListChecks,
  LogIn,
  LogOut,
  MessagesSquare,
  MonitorPlay,
  Package,
  PackageSearch,
  PhoneCall,
  Radius,
  Receipt,
  ScrollText,
  Sunrise,
  Sunset,
  Settings2,
  Siren,
  SlidersHorizontal,
  Smartphone,
  Shield,
  ShieldCheck,
  Store,
  Tag,
  Timer,
  TrendingUp,
  Truck,
  UserCog,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import type { ComponentType, SVGProps } from 'react'
import { IconeWhatsApp } from '@/componentes/marca/IconeWhatsApp'

export interface ItemMenu {
  rotulo: string
  rota: string
  icone: LucideIcon | ComponentType<SVGProps<SVGSVGElement>>
  /** Etapa do projeto que entrega este módulo. */
  etapa: number
  /**
   * Recurso protegido correspondente. O item só aparece para quem tem
   * permissão de visualizar. `null` = disponível para qualquer conta ativa.
   */
  recurso: string | null
  /**
   * Recursos alternativos: o item aparece se o usuário tiver QUALQUER um
   * deles (ou `recurso`). Serve para módulo cujo recurso próprio pode não
   * existir ainda no banco — ter uma alternativa é melhor do que o item
   * desaparecer de quem já o usava.
   */
  recursosAlternativos?: string[]
  subitens?: ItemMenu[]
}

export interface GrupoMenu {
  id: string
  rotulo: string
  itens: ItemMenu[]
}

export const NAVEGACAO: GrupoMenu[] = [
  {
    id: 'inicio',
    rotulo: 'Início',
    itens: [
      { rotulo: 'Visão Geral', rota: '/visao-geral', icone: LayoutDashboard, etapa: 1, recurso: null },
      /* Números, funil, assistente e resultados são abas da tela. */
      { rotulo: 'Atendimento', rota: '/atendimento', icone: IconeWhatsApp, etapa: 17, recurso: 'atendimento' },
      /* As outras áreas (minhas, fixas, gestão, setores) são abas da tela. */
      { rotulo: 'Tarefas da equipe', rota: '/tarefas', icone: KanbanSquare, etapa: 16, recurso: 'tarefas' },
    ],
  },
  {
    /* Logo abaixo do Início: a central de socorros precisa estar a um toque
       de qualquer lugar. E o SOS é gerido daqui: o Checklist é o sistema-mãe (clientes, veículos,
       mecânicos, produtos, serviços e OS), e cada área do socorro tem a sua
       entrada — a central não fica escondida atrás de abas. */
    id: 'sos',
    rotulo: 'SOS Tecnoar',
    itens: [
      { rotulo: 'Central ao vivo', rota: '/sos', icone: Siren, etapa: 15, recurso: 'sos' },
      { rotulo: 'Chamados', rota: '/sos/chamados', icone: LayoutList, etapa: 15, recurso: 'sos' },
      { rotulo: 'Chat Tecnoar', rota: '/sos/chat', icone: MessagesSquare, etapa: 15, recurso: 'sos' },
      { rotulo: 'Mecânicos em campo', rota: '/sos/mecanicos', icone: HardHat, etapa: 15, recurso: 'sos' },
      { rotulo: 'Clientes do app', rota: '/sos/clientes', icone: Smartphone, etapa: 15, recurso: 'sos' },
      { rotulo: 'Contratos e SLA', rota: '/sos/contratos', icone: Handshake, etapa: 15, recurso: 'sos' },
      { rotulo: 'Agendamentos', rota: '/sos/agendamentos', icone: CalendarClock, etapa: 15, recurso: 'sos' },
      { rotulo: 'Peças e serviços', rota: '/sos/catalogo', icone: PackageSearch, etapa: 15, recurso: 'sos' },
      { rotulo: 'Cobertura e despacho', rota: '/sos/cobertura', icone: Radius, etapa: 15, recurso: 'sos' },
      { rotulo: 'Relatórios SOS', rota: '/sos/relatorios', icone: BarChart3, etapa: 15, recurso: 'sos' },
      { rotulo: 'Configurações SOS', rota: '/sos/configuracoes', icone: SlidersHorizontal, etapa: 15, recurso: 'sos' },
    ],
  },
  {
    id: 'cadastros',
    rotulo: 'Cadastros',
    itens: [
      { rotulo: 'Clientes', rota: '/cadastros/clientes', icone: Users, etapa: 3, recurso: 'clientes' },
      { rotulo: 'Fornecedores', rota: '/cadastros/fornecedores', icone: Factory, etapa: 3, recurso: 'fornecedores' },
      { rotulo: 'Vendedores', rota: '/cadastros/vendedores', icone: Store, etapa: 3, recurso: 'vendedores' },
      {
        rotulo: 'Usuários',
        rota: '/cadastros/usuarios',
        icone: UserCog,
        etapa: 2,
        recurso: 'usuarios',
        subitens: [
          {
            rotulo: 'Funções e Cargos',
            rota: '/cadastros/funcoes',
            icone: BriefcaseBusiness,
            etapa: 2,
            recurso: 'funcoes',
          },
        ],
      },
      { rotulo: 'Veículos', rota: '/cadastros/veiculos', icone: Truck, etapa: 4, recurso: 'veiculos' },
      { rotulo: 'Produtos', rota: '/cadastros/produtos', icone: Package, etapa: 4, recurso: 'produtos' },
      { rotulo: 'Serviços', rota: '/cadastros/servicos', icone: Wrench, etapa: 4, recurso: 'servicos' },
      { rotulo: 'Status da OS', rota: '/cadastros/status-os', icone: ListChecks, etapa: 4, recurso: 'status_os' },
      { rotulo: 'Tags', rota: '/cadastros/tags', icone: Tag, etapa: 4, recurso: 'tags' },
    ],
  },
  {
    id: 'operacao',
    rotulo: 'Operação',
    itens: [
      /*
       * A ordem abaixo é a do veículo dentro da oficina: entra, é
       * diagnosticado, tem a entrada conferida, tem a saída conferida e só
       * então é liberado. O menu conta essa história.
       */
      { rotulo: '01 Recepção', rota: '/operacao/recepcao', icone: ClipboardList, etapa: 6, recurso: 'recepcao' },
      { rotulo: '02 Ordens de Serviço', rota: '/operacao/ordens-de-servico', icone: FileText, etapa: 7, recurso: 'ordens_servico' },
      {
        rotulo: 'Checklist',
        rota: '/operacao/checklists',
        icone: ClipboardCheck,
        etapa: 8,
        recurso: 'checklists',
        subitens: [
          { rotulo: '03 Checklist Entrada', rota: '/operacao/checklists/entrada', icone: LogIn, etapa: 8, recurso: 'checklists' },
          { rotulo: '04 Checklist Saída', rota: '/operacao/checklists/saida', icone: LogOut, etapa: 8, recurso: 'checklists' },
        ],
      },
      { rotulo: '05 Saída do Pátio', rota: '/operacao/saida', icone: DoorOpen, etapa: 10, recurso: 'ordens_servico' },
      { rotulo: 'Garantias e Retornos', rota: '/operacao/garantias', icone: ShieldCheck, etapa: 11, recurso: 'garantias' },
      { rotulo: 'Peças em Teste', rota: '/operacao/pecas-em-teste', icone: FlaskConical, etapa: 11, recurso: 'pecas_em_teste' },
      {
        rotulo: 'Painel do Pátio',
        rota: '/operacao/patio',
        icone: Blocks,
        etapa: 10,
        recurso: 'patio',
        subitens: [
          { rotulo: 'Modo TV', rota: '/operacao/modo-tv', icone: MonitorPlay, etapa: 10, recurso: 'patio' },
        ],
      },
      { rotulo: 'Minha Operação', rota: '/operacao/minha-operacao', icone: Timer, etapa: 10, recurso: 'minha_operacao' },
    ],
  },
  {
    id: 'relacionamento',
    rotulo: 'Relacionamento',
    itens: [
      { rotulo: 'CRM', rota: '/relacionamento/crm', icone: PhoneCall, etapa: 12, recurso: 'crm' },
      { rotulo: 'Follow-up', rota: '/relacionamento/follow-up', icone: CalendarCheck, etapa: 12, recurso: 'follow_up' },
    ],
  },
  {
    id: 'comercial',
    rotulo: 'Comercial',
    itens: [{ rotulo: 'Estoque', rota: '/comercial/estoque', icone: Boxes, etapa: 12, recurso: 'estoque_vendas' }],
  },
  {
    id: 'gestao',
    rotulo: 'Gestão',
    itens: [
      /* O recurso `financeiro` passou a existir em
         20261003_financeiro_recurso_de_permissao.sql — antes dela, conceder
         "financeiro" a um perfil era impossível (chave estrangeira para
         `recursos.chave`) e a tela só abria para administradores.

         `indicadores` fica como alternativa para o item não desaparecer de
         quem já o usava caso a migração ainda não tenha sido aplicada, e
         porque é o mesmo público. A tela faz a mesma concessão. */
      {
        rotulo: 'Financeiro',
        rota: '/gestao/financeiro',
        icone: Landmark,
        etapa: 13,
        recurso: 'financeiro',
        recursosAlternativos: ['indicadores'],
      },
      { rotulo: 'Indicadores', rota: '/gestao/indicadores', icone: Gauge, etapa: 13, recurso: 'indicadores' },
      /* Débito do período, não apuração: o crédito vem de nota de entrada, que
         o sistema ainda não guarda. A tela diz isso em cima. */
      {
        rotulo: 'Débitos de IBS e CBS',
        rota: '/gestao/debitos-fiscais',
        icone: BadgePercent,
        etapa: 18,
        recurso: 'fiscal',
      },
      { rotulo: 'Performance', rota: '/gestao/performance', icone: TrendingUp, etapa: 13, recurso: 'performance' },
      {
        rotulo: 'Abertura e Fechamento',
        rota: '/gestao/checklist-5s',
        icone: ScrollText,
        etapa: 9,
        recurso: 'checklist_5s',
        subitens: [
          { rotulo: 'Abertura', rota: '/gestao/checklist-5s/abertura', icone: Sunrise, etapa: 9, recurso: 'checklist_5s' },
          { rotulo: 'Fechamento', rota: '/gestao/checklist-5s/fechamento', icone: Sunset, etapa: 9, recurso: 'checklist_5s' },
        ],
      },
    ],
  },
  {
    id: 'inteligencia',
    rotulo: 'Inteligência',
    itens: [
      { rotulo: 'Tecnoar IA', rota: '/inteligencia/tecnoar-ia', icone: Brain, etapa: 14, recurso: 'tecnoar_ia' },
      { rotulo: 'Base Técnica', rota: '/inteligencia/base-tecnica', icone: Library, etapa: 14, recurso: 'base_tecnica' },
      { rotulo: 'E-books', rota: '/inteligencia/ebooks', icone: BookOpen, etapa: 14, recurso: 'ebooks' },
    ],
  },
  {
    id: 'sistema',
    rotulo: 'Sistema',
    itens: [
      { rotulo: 'Integrações', rota: '/sistema/integracoes', icone: Cog, etapa: 5, recurso: 'integracoes' },
      { rotulo: 'Perfis e Permissões', rota: '/sistema/perfis-e-permissoes', icone: Shield, etapa: 2, recurso: 'perfis_permissoes' },
      { rotulo: 'Dados da Empresa', rota: '/sistema/dados-da-empresa', icone: Building2, etapa: 1, recurso: 'dados_empresa' },
      /* Identidade fiscal fica ao lado dos dados da empresa, mas em recurso
         próprio: quem cuida do timbre não é quem responde pelo regime. */
      { rotulo: 'Identidade Fiscal', rota: '/sistema/identidade-fiscal', icone: Receipt, etapa: 18, recurso: 'fiscal' },
      { rotulo: 'Configurações', rota: '/sistema/configuracoes', icone: Settings2, etapa: 1, recurso: null },
    ],
  },
]

function achatarItens(itens: ItemMenu[]): ItemMenu[] {
  return itens.flatMap((item) => [item, ...(item.subitens ? achatarItens(item.subitens) : [])])
}

export const TODOS_ITENS: ItemMenu[] = NAVEGACAO.flatMap((g) => achatarItens(g.itens))

export function itemPorRota(rota: string): ItemMenu | undefined {
  return TODOS_ITENS.find((i) => i.rota === rota)
}

/** Item da tela aberta, valendo também para endereços abaixo dele. */
export function itemDaTela(pathname: string): ItemMenu | undefined {
  return TODOS_ITENS.filter((i) => pathname === i.rota || pathname.startsWith(`${i.rota}/`)).sort(
    (a, b) => b.rota.length - a.rota.length,
  )[0]
}

export function grupoDaRota(rota: string): GrupoMenu | undefined {
  return NAVEGACAO.find((g) => achatarItens(g.itens).some((i) => i.rota === rota))
}
