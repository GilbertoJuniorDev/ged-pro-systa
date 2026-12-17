import type { Metadata } from 'next';
import { ClassificarDocumentosPageClient } from './_components/classificar-documentos-page-client';

export const metadata: Metadata = {
  title: 'Classificar documentos — GED Pro',
};

export default function ClassificarDocumentosPage() {
  return <ClassificarDocumentosPageClient />;
}
