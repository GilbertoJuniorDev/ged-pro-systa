import type { Metadata } from 'next';
import { TiposDocumentaisAdmin } from '@/components/admin/tipos-documentais/tipos-documentais-admin';

export const metadata: Metadata = {
  title: 'Tipos documentais — GED Pro',
};

export default function AdminTiposDocumentaisPage() {
  return <TiposDocumentaisAdmin />;
}
