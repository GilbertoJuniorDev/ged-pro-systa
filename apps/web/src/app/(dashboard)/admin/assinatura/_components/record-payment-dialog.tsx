'use client';

import { useState } from 'react';
import { hojeNoFusoDaInstancia } from '@ged/utils';
import type { SubscriptionDto } from '@/types';
import { useRecordPayment } from '@/hooks/use-subscription';
import { DatePicker } from '@/components/ui/date-picker';
import { Dialog } from '@/components/ui/dialog';

interface Props {
  readonly subscription: SubscriptionDto;
  readonly onClose: () => void;
}

export function RecordPaymentDialog({ subscription, onClose }: Props) {
  const recordPayment = useRecordPayment();
  const [inicial] = useState(() => ({
    paidAt: hojeNoFusoDaInstancia(),
    nextBillingDate: subscription.nextBillingDate ?? '',
  }));
  const [paidAt, setPaidAt] = useState(inicial.paidAt);
  const [nextBillingDate, setNextBillingDate] = useState(inicial.nextBillingDate);

  const handleSubmit = () => {
    recordPayment.mutate(
      {
        paidAt,
        nextBillingDate: nextBillingDate || null,
      },
      { onSuccess: () => onClose() },
    );
  };

  return (
    <Dialog
      title="Registrar Pagamento"
      onClose={onClose}
      onSubmit={handleSubmit}
      submitLabel="Registrar"
      pendingLabel="Salvando..."
      isPending={recordPayment.isPending}
      isDirty={paidAt !== inicial.paidAt || nextBillingDate !== inicial.nextBillingDate}
    >
      <div className="flex flex-col gap-1">
        <label htmlFor="pagamento-data" className="text-xs font-medium text-muted-foreground">
          Data do pagamento *
        </label>
        <DatePicker id="pagamento-data" value={paidAt || undefined} onChange={setPaidAt} />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="pagamento-vencimento" className="text-xs font-medium text-muted-foreground">
          Próximo vencimento
        </label>
        <DatePicker
          id="pagamento-vencimento"
          value={nextBillingDate || undefined}
          onChange={setNextBillingDate}
        />
      </div>
    </Dialog>
  );
}
