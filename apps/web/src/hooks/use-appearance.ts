'use client';

import { toast } from 'sonner';
import { useSession } from 'next-auth/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import type { LogoScope } from '@/lib/appearance';
import { useAppearanceRefresh } from '@/hooks/use-appearance-refresh';
import type {
  LogoBackground,
  PortalAppearanceAdminDto,
  SystemAppearanceAdminDto,
  UpdatePortalAppearanceInput,
  UpdateSystemAppearanceInput,
} from '@/types';

export type AdminAppearance = SystemAppearanceAdminDto | PortalAppearanceAdminDto;

/** O que mudou num Logo: o arquivo novo, ou `null` para remover. */
export type LogoChanges = Readonly<Partial<Record<LogoBackground, File | null>>>;

export interface AppearanceChanges {
  /** Cores e, no Portal, textos. Ausente quando nada disso mudou. */
  readonly settings?: UpdateSystemAppearanceInput | UpdatePortalAppearanceInput;
  readonly logos: LogoChanges;
}

/** Cada parte é um pedido próprio à API, então pode falhar sozinha. */
export type AppearancePart = 'settings' | LogoBackground;

export interface SaveOutcome {
  readonly saved: readonly AppearancePart[];
  readonly failed: readonly { readonly part: AppearancePart; readonly message: string }[];
}

const adminAppearanceKey = (scope: LogoScope) => ['admin-appearance', scope];

export function useAdminAppearance(scope: LogoScope) {
  const { data: session } = useSession();
  const token = session?.user?.accessToken;

  return useQuery<AdminAppearance>({
    queryKey: adminAppearanceKey(scope),
    queryFn: () => apiClient.get<AdminAppearance>(`/admin/appearance/${scope}`, { token }),
    enabled: !!token,
  });
}

/**
 * Salva tudo o que mudou numa aba. Uma parte que falha não impede as outras: o resultado diz o que
 * foi salvo e o que não foi, e a tela mantém o que falta para tentar de novo.
 */
export function useSaveAppearance(scope: LogoScope) {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  const refreshAppearance = useAppearanceRefresh(scope);

  return useMutation({
    mutationFn: async ({ settings, logos }: AppearanceChanges): Promise<SaveOutcome> => {
      const path = `/admin/appearance/${scope}`;
      const options = { token: session?.user?.accessToken };
      const saved: AppearancePart[] = [];
      const failed: { part: AppearancePart; message: string }[] = [];

      async function run(part: AppearancePart, request: () => Promise<AdminAppearance>): Promise<void> {
        try {
          // A resposta é o estado salvo: a tela já o mostra, mesmo que a releitura falhe.
          queryClient.setQueryData(adminAppearanceKey(scope), await request());
          saved.push(part);
        } catch (err) {
          failed.push({ part, message: err instanceof Error ? err.message : 'Erro inesperado.' });
        }
      }

      if (settings) await run('settings', () => apiClient.put<AdminAppearance>(path, settings, options));
      // Um de cada vez: a API soma a versão do Logo a partir da que está gravada.
      for (const background of ['light', 'dark'] as const) {
        const file = logos[background];
        if (file === undefined) continue;
        const logoPath = `${path}/logo?background=${background}`;
        await run(background, () => {
          if (file === null) return apiClient.delete<AdminAppearance>(logoPath, options);
          const body = new FormData();
          body.append('logo', file);
          return apiClient.post<AdminAppearance>(logoPath, body, options);
        });
      }

      if (saved.length > 0) {
        // Já está salvo: não conseguir atualizar a tela não é falha ao salvar.
        await refreshAppearance().catch(() => {
          toast.warning('Recarregue a página para ver a mudança.');
        });
      }
      return { saved, failed };
    },
  });
}
