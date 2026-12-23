import { FileSearch } from 'lucide-react';

interface PortalHeroProps {
  readonly heroTitle: string;
  readonly heroSubtitle: string;
}

export function PortalHero({ heroTitle, heroSubtitle }: PortalHeroProps) {
  return (
    <section className="bg-brand-gradient text-brand-foreground">
      <div className="mx-auto max-w-6xl px-4 py-12 text-center sm:px-6 sm:py-20">
        <FileSearch className="mx-auto mb-5 size-10" strokeWidth={1.75} aria-hidden="true" />
        <h1 className="mx-auto max-w-2xl break-words text-3xl font-bold tracking-tight sm:text-4xl">
          {heroTitle}
        </h1>
        <p className="mx-auto mt-4 max-w-xl break-words text-base sm:text-lg">{heroSubtitle}</p>
      </div>
    </section>
  );
}
