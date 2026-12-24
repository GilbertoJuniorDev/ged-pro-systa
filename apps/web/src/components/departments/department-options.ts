import {
  Archive,
  BarChart3,
  BookOpen,
  Briefcase,
  Calculator,
  CalendarDays,
  Camera,
  Car,
  Coins,
  Contact,
  CreditCard,
  Factory,
  FileSignature,
  FileText,
  FolderOpen,
  Gavel,
  Globe,
  GraduationCap,
  Handshake,
  HardHat,
  Headset,
  HeartPulse,
  Key,
  Landmark,
  Leaf,
  Lightbulb,
  Lock,
  Mail,
  MapPin,
  Megaphone,
  Monitor,
  Package,
  Palette,
  Phone,
  Plane,
  Receipt,
  Scale,
  Server,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Stethoscope,
  Truck,
  Users,
  Utensils,
  Warehouse,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { DEPARTMENT_ICONS, type DepartmentColor, type DepartmentIcon } from '@ged/types';
import { normalizeText } from '@/lib/utils';

export interface DepartmentIconOption {
  readonly Icon: LucideIcon;
  readonly label: string;
  /** Assuntos que também o encontram na busca. */
  readonly termos: string;
}

export const ICON_OPTIONS: Readonly<Record<DepartmentIcon, DepartmentIconOption>> = {
  calculadora: { Icon: Calculator, label: 'Calculadora', termos: 'contabilidade contas fiscal' },
  moedas: { Icon: Coins, label: 'Moedas', termos: 'financeiro tesouraria dinheiro' },
  cartao: { Icon: CreditCard, label: 'Cartão', termos: 'pagamento financeiro' },
  recibo: { Icon: Receipt, label: 'Recibo', termos: 'faturamento nota fiscal' },
  banco: { Icon: Landmark, label: 'Banco', termos: 'governo prefeitura institucional' },
  grafico: { Icon: BarChart3, label: 'Gráfico', termos: 'planejamento indicadores controladoria' },
  pessoas: { Icon: Users, label: 'Pessoas', termos: 'rh recursos humanos pessoal equipe' },
  cracha: { Icon: Contact, label: 'Crachá', termos: 'rh recursos humanos cadastro contato' },
  acordo: { Icon: Handshake, label: 'Aperto de mão', termos: 'comercial vendas parceria acordo' },
  capelo: { Icon: GraduationCap, label: 'Capelo', termos: 'treinamento ensino educação escola' },
  estetoscopio: { Icon: Stethoscope, label: 'Estetoscópio', termos: 'saúde medicina clínica' },
  coracao: { Icon: HeartPulse, label: 'Coração', termos: 'saúde bem-estar assistência social' },
  balanca: { Icon: Scale, label: 'Balança', termos: 'jurídico justiça direito' },
  martelo: { Icon: Gavel, label: 'Martelo', termos: 'jurídico licitação leilão' },
  contrato: { Icon: FileSignature, label: 'Contrato', termos: 'assinatura convênio' },
  documento: { Icon: FileText, label: 'Documento', termos: 'secretaria protocolo' },
  pasta: { Icon: FolderOpen, label: 'Pasta', termos: 'administrativo projetos' },
  arquivo: { Icon: Archive, label: 'Caixa-arquivo', termos: 'acervo gestão documental' },
  caixa: { Icon: Package, label: 'Pacote', termos: 'almoxarifado expedição estoque caixa' },
  carrinho: { Icon: ShoppingCart, label: 'Carrinho', termos: 'compras suprimentos' },
  caminhao: { Icon: Truck, label: 'Caminhão', termos: 'logística transporte frota' },
  armazem: { Icon: Warehouse, label: 'Armazém', termos: 'estoque depósito almoxarifado' },
  fabrica: { Icon: Factory, label: 'Fábrica', termos: 'produção indústria' },
  capacete: { Icon: HardHat, label: 'Capacete', termos: 'obras engenharia segurança do trabalho' },
  ferramenta: { Icon: Wrench, label: 'Ferramenta', termos: 'manutenção serviços' },
  engrenagem: { Icon: Settings, label: 'Engrenagem', termos: 'operações processos' },
  computador: { Icon: Monitor, label: 'Computador', termos: 'ti tecnologia informática' },
  servidor: { Icon: Server, label: 'Servidor', termos: 'ti infraestrutura dados' },
  escudo: { Icon: ShieldCheck, label: 'Escudo', termos: 'qualidade compliance segurança auditoria' },
  cadeado: { Icon: Lock, label: 'Cadeado', termos: 'segurança sigilo' },
  chave: { Icon: Key, label: 'Chave', termos: 'patrimônio acesso imóveis' },
  megafone: { Icon: Megaphone, label: 'Megafone', termos: 'marketing comunicação imprensa' },
  paleta: { Icon: Palette, label: 'Paleta', termos: 'design criação cultura arte' },
  camera: { Icon: Camera, label: 'Câmera', termos: 'mídia fotografia comunicação' },
  atendimento: { Icon: Headset, label: 'Fone de ouvido', termos: 'atendimento suporte sac' },
  telefone: { Icon: Phone, label: 'Telefone', termos: 'atendimento contato ouvidoria' },
  envelope: { Icon: Mail, label: 'Envelope', termos: 'correspondência e-mail correio' },
  calendario: { Icon: CalendarDays, label: 'Calendário', termos: 'agenda eventos' },
  maleta: { Icon: Briefcase, label: 'Maleta', termos: 'diretoria negócios executivo' },
  livro: { Icon: BookOpen, label: 'Livro', termos: 'biblioteca pesquisa ensino' },
  globo: { Icon: Globe, label: 'Globo', termos: 'internacional comércio exterior' },
  mapa: { Icon: MapPin, label: 'Localização', termos: 'filial unidade regional mapa' },
  folha: { Icon: Leaf, label: 'Folha', termos: 'meio ambiente sustentabilidade' },
  lampada: { Icon: Lightbulb, label: 'Lâmpada', termos: 'inovação ideias pesquisa' },
  raio: { Icon: Zap, label: 'Raio', termos: 'energia elétrica' },
  talheres: { Icon: Utensils, label: 'Talheres', termos: 'refeitório alimentação cozinha' },
  aviao: { Icon: Plane, label: 'Avião', termos: 'viagens turismo' },
  carro: { Icon: Car, label: 'Carro', termos: 'frota veículos trânsito' },
};

export const COLOR_LABELS: Readonly<Record<DepartmentColor, string>> = {
  violeta: 'Violeta',
  azul: 'Azul',
  ciano: 'Ciano',
  verde: 'Verde',
  oliva: 'Oliva',
  ambar: 'Âmbar',
  vermelho: 'Vermelho',
  magenta: 'Magenta',
};

/** Fundo de cada cor. O que vai por cima usa `text-department-foreground`. */
export const COLOR_CLASSES: Readonly<Record<DepartmentColor, string>> = {
  violeta: 'bg-department-violeta',
  azul: 'bg-department-azul',
  ciano: 'bg-department-ciano',
  verde: 'bg-department-verde',
  oliva: 'bg-department-oliva',
  ambar: 'bg-department-ambar',
  vermelho: 'bg-department-vermelho',
  magenta: 'bg-department-magenta',
};

const palavrasDe = (texto: string): readonly string[] =>
  normalizeText(texto).split(/[\s-]+/).filter(Boolean);

/** Ícones em cujo nome ou assunto começa cada palavra buscada; sem busca, todos. */
export function searchDepartmentIcons(
  busca: string,
): readonly (DepartmentIconOption & { readonly value: DepartmentIcon })[] {
  const buscadas = palavrasDe(busca);
  return DEPARTMENT_ICONS.map((value) => ({ value, ...ICON_OPTIONS[value] })).filter(
    ({ label, termos }) => {
      const palavras = palavrasDe(`${label} ${termos}`);
      return buscadas.every((buscada) => palavras.some((palavra) => palavra.startsWith(buscada)));
    },
  );
}
