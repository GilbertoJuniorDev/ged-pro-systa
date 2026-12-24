import type { Metadata } from 'next';
import { DocumentDetailPageClient } from './_components/document-detail-page-client';

export const metadata: Metadata = {
  title: 'Detalhe do documento',
};

export default async function DocumentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <DocumentDetailPageClient id={id} />;
}
