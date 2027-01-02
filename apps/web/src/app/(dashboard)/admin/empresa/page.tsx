import type { Metadata } from 'next';
import { CompanyPageClient } from './_components/company-page-client';

export const metadata: Metadata = {
  title: 'Empresa e modo de uso',
};

interface Props {
  readonly searchParams: Promise<{ readonly aba?: string | string[] }>;
}

export default async function AdminCompanyPage({ searchParams }: Props) {
  const { aba } = await searchParams;
  return <CompanyPageClient aba={aba === 'modo-uso' || aba === 'comissao' ? aba : 'dados'} />;
}
