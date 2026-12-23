import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { ClasseDto } from '@/types';
import { vazioParaNull } from './plano-classificacao-labels';

const schema = z.object({
  codigo: z.string().min(1, 'Código é obrigatório').max(30, 'Máximo 30 caracteres'),
  nome: z.string().min(2, 'Mínimo 2 caracteres').max(150, 'Máximo 150 caracteres'),
  descricao: z.string().max(500, 'Máximo 500 caracteres'),
  classeMaeId: z.string(),
  departamentoIds: z.array(z.string()),
});

export type ClasseFormData = z.infer<typeof schema>;

export function valoresDaClasse(classe?: ClasseDto): ClasseFormData {
  return {
    codigo: classe?.codigo ?? '',
    nome: classe?.nome ?? '',
    descricao: classe?.descricao ?? '',
    classeMaeId: classe?.classeMaeId ?? '',
    departamentoIds: [...(classe?.departamentoIds ?? [])],
  };
}

/** Formulário de criação (sem `classe`) e de edição. Os prazos ficam na Tabela de Temporalidade. */
export function useClasseForm(classe?: ClasseDto) {
  return useForm<ClasseFormData>({ resolver: zodResolver(schema), defaultValues: valoresDaClasse(classe) });
}

export type ClasseForm = ReturnType<typeof useClasseForm>;

/** Os dados como a API os recebe; o vazio opcional vira `null`. */
export function paraEnvio({ codigo, nome, descricao, classeMaeId, departamentoIds }: ClasseFormData) {
  return { codigo, nome, descricao: vazioParaNull(descricao), classeMaeId: vazioParaNull(classeMaeId), departamentoIds };
}
