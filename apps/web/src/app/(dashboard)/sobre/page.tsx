import type { Metadata } from 'next';
import { COPYRIGHT_NOTICE, PRODUCT_NAME } from '@ged/types';
import { ReleaseNotes } from './_components/release-notes';
import { ServicesSection } from './_components/services-section';
import { VersionCard } from './_components/version-card';

export const metadata: Metadata = {
  title: 'Sobre',
};

export default function SobrePage() {
  return (
    <main className="flex-1 p-4 sm:p-6 lg:p-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-foreground">Sobre</h1>
        <p className="text-muted-foreground">Versão e novidades do {PRODUCT_NAME}.</p>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
        <VersionCard />
        <ReleaseNotes />
      </div>

      <ServicesSection />

      <footer className="mt-8 text-xs text-muted-foreground">{COPYRIGHT_NOTICE}</footer>
    </main>
  );
}
