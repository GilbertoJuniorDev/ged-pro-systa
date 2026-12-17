import type { Metadata } from 'next';
import { LixeiraPageClient } from './_components/lixeira-page-client';

export const metadata: Metadata = {
  title: 'Lixeira — GED Pro',
};

export default function LixeiraPage() {
  return <LixeiraPageClient />;
}
