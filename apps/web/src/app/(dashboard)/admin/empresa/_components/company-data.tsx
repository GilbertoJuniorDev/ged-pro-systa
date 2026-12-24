'use client';

import { Spinner } from '@/components/ui/spinner';
import { useCompany } from '@/hooks/use-company';
import { CompanyAddressList } from './company-address-list';
import { CompanyCnaeList } from './company-cnae-list';
import { CompanyEmailList } from './company-email-list';
import { CompanyForm } from './company-form';
import { CompanyPhoneList } from './company-phone-list';
import { DirtyForms } from './dirty-forms';

const LISTS = [
  ['enderecos', CompanyAddressList],
  ['telefones', CompanyPhoneList],
  ['emails', CompanyEmailList],
  ['cnaes', CompanyCnaeList],
] as const;

/** Aba Dados da empresa: cadastro, endereços, telefones, e-mails e CNAEs. */
export function CompanyData() {
  // `null` = ainda não cadastrada; `undefined` = carregando ou não carregou.
  const { data: company, isError } = useCompany();

  if (company === undefined) {
    return isError ? (
      <p className="py-4 text-sm text-danger">
        Não foi possível carregar os dados da empresa. Recarregue a página para tentar de novo.
      </p>
    ) : (
      <div className="flex items-center justify-center py-12">
        <Spinner />
      </div>
    );
  }

  return (
    <DirtyForms>
      <div className="max-w-5xl space-y-6">
        <CompanyForm company={company} />
        {company &&
          LISTS.map(([key, List]) => (
            <div key={key} className="rounded-card border border-border bg-surface p-6 shadow-sm">
              <List />
            </div>
          ))}
      </div>
    </DirtyForms>
  );
}
