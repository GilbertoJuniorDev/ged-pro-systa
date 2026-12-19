import type { Metadata } from 'next';
import { ArquivosPageClient } from './_components/arquivos-page-client';

export const metadata: Metadata = {
  title: 'Arquivos',
};

export default function ArquivosPage() {
  return <ArquivosPageClient />;
}
