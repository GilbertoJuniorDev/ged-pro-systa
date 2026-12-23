import { anoNoFusoDaInstancia, prefixoDoCodigoDeArquivo } from '@ged/utils';
import { useActiveDepartment } from '@/hooks/use-active-department';
import { useDepartmentDetails } from '@/hooks/use-departments';
import { ReadOnlyField } from '@/components/ui/read-only-field';

/**
 * Prévia do código de um novo Arquivo, pela mesma regra da API. Para no ano: o número só existe
 * ao gravar, e outra pessoa pode criar um Arquivo antes.
 */
export function CodigoPrevisto() {
  const { departmentId } = useActiveDepartment();
  const sigla = useDepartmentDetails()(departmentId)?.sigla;

  return (
    <ReadOnlyField
      label="Código a ser gerado"
      value={
        sigla
          ? `${prefixoDoCodigoDeArquivo(sigla, anoNoFusoDaInstancia())}…`
          : 'Sigla do departamento, ano e número'
      }
      hint="O número é dado ao criar o Arquivo."
    />
  );
}
