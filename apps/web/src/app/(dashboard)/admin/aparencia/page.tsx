import type { Metadata } from 'next';
import { AppearancePageClient } from './_components/appearance-page-client';

export const metadata: Metadata = {
  title: 'Aparência',
};

interface Props {
  readonly searchParams: Promise<{ readonly aba?: string | string[] }>;
}

export default async function AppearancePage({ searchParams }: Props) {
  const { aba } = await searchParams;
  return <AppearancePageClient scope={aba === 'portal' ? 'portal' : 'system'} />;
}
