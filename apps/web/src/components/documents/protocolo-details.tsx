import { formatCnpj, formatCpf } from '@ged/utils';
import type { DocumentDto, OrigemDocumento } from '@/types';

export const ORIGEM_LABEL: Record<OrigemDocumento, string> = {
  NATO_DIGITAL: 'Nato-digital',
  DIGITALIZADO: 'Digitalizado',
};

type ProtocoloDocument = Pick<
  DocumentDto,
  | 'numeroProtocolo'
  | 'hashSha256'
  | 'dataDocumento'
  | 'tipoDocumental'
  | 'origem'
  | 'interessadoNome'
  | 'interessadoDocumento'
>;

// 'YYYY-MM-DD' → 'DD/MM/AAAA' sem passar por Date (evita voltar um dia em fuso UTC-3).
function formatarDia(iso: string): string {
  const [ano, mes, dia] = iso.split('-');
  return `${dia}/${mes}/${ano}`;
}

function formatarCpfCnpj(digitos: string): string {
  return digitos.length === 14 ? formatCnpj(digitos) : formatCpf(digitos);
}

function NaoInformado({ children = 'Não informado' }: { children?: string }) {
  return <span className="italic text-muted-foreground">{children}</span>;
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{label}</dt>
      <dd className="mt-1 text-sm text-foreground">{children}</dd>
    </div>
  );
}

/** Campos do Protocolo no detalhe do Documento (itens de um `<dl>`). */
export function ProtocoloDetails({ document }: { document: ProtocoloDocument }) {
  return (
    <>
      <Item label="Número de protocolo">
        <span className="font-mono">{document.numeroProtocolo}</span>
      </Item>
      <Item label="Data do documento">{formatarDia(document.dataDocumento)}</Item>
      <Item label="Tipo documental">
        {document.tipoDocumental ? document.tipoDocumental.nome : <NaoInformado />}
      </Item>
      <Item label="Origem">
        {document.origem ? ORIGEM_LABEL[document.origem] : <NaoInformado />}
      </Item>
      <Item label="Interessado">
        {document.interessadoNome ? (
          <>
            <span>{document.interessadoNome}</span>
            {document.interessadoDocumento && (
              <span className="block text-xs text-muted-foreground">
                {formatarCpfCnpj(document.interessadoDocumento)}
              </span>
            )}
          </>
        ) : (
          <NaoInformado />
        )}
      </Item>
      <div className="sm:col-span-2 lg:col-span-3">
        <Item label="Hash SHA-256">
          {document.hashSha256 ? (
            <span className="font-mono text-xs break-all">{document.hashSha256}</span>
          ) : (
            <NaoInformado>Ainda não calculado</NaoInformado>
          )}
        </Item>
      </div>
    </>
  );
}
