import { Tabs } from '@/components/ui/tabs';

const TABS = [
  { value: 'sistema', label: 'Sistema', href: '/admin/aparencia-sistema' },
  { value: 'portal', label: 'Portal', href: '/admin/aparencia-portal' },
] as const;

/** Liga as duas telas de Aparência, que no menu são um item só, até virarem uma (#74). */
export function AparenciaTabs({ active }: { readonly active: (typeof TABS)[number]['value'] }) {
  return <Tabs items={TABS} active={active} className="mb-6" />;
}
