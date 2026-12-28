import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ROLE, User, type Address, type PhysicalPerson, type Phone } from '@ged/database';
import { comDuplicidadeTraduzida } from '../../common/database/duplicidade';
import { lerAcesso, temNaEmpresa } from '../acesso/acesso';
import type {
  IPhysicalPersonRepository,
  CreatePhysicalPersonData,
  UpdatePhysicalPersonData,
} from './interfaces/physical-person-repository.interface';
import type {
  IAddressRepository,
  CreateAddressData,
  UpdateAddressData,
} from './interfaces/address-repository.interface';
import type {
  IPhoneRepository,
  CreatePhoneData,
  UpdatePhoneData,
} from './interfaces/phone-repository.interface';

const REPETIDO = {
  cpf: 'CPF já cadastrado',
  user_id: 'Este usuário já tem dados pessoais cadastrados',
} as const;

export const PHYSICAL_PERSON_REPOSITORY = 'PHYSICAL_PERSON_REPOSITORY';
export const ADDRESS_REPOSITORY = 'ADDRESS_REPOSITORY';
export const PHONE_REPOSITORY = 'PHONE_REPOSITORY';

@Injectable()
export class PhysicalPersonService {
  constructor(
    @Inject(PHYSICAL_PERSON_REPOSITORY)
    private readonly pfRepository: IPhysicalPersonRepository,
    @Inject(ADDRESS_REPOSITORY)
    private readonly addressRepository: IAddressRepository,
    @Inject(PHONE_REPOSITORY)
    private readonly phoneRepository: IPhoneRepository,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  // ── PhysicalPerson ────────────────────────────────────────────────

  async findByUserId(requesterId: string, userId: string): Promise<PhysicalPerson> {
    const { alvoId } = await this.exigirAcesso(requesterId, userId);
    return this.dadosDe(alvoId);
  }

  async create(
    requesterId: string,
    userId: string,
    data: CreatePhysicalPersonData,
  ): Promise<PhysicalPerson> {
    const { alvoId, gerencia } = await this.exigirAcesso(requesterId, userId);
    this.exigirPoderAlterarCpf(gerencia, null, data.cpf);

    const existsByUser = await this.pfRepository.findByUserId(alvoId);
    if (existsByUser) {
      throw new ConflictException(REPETIDO.user_id);
    }

    await this.assertCpfLivre(data.cpf);

    return comDuplicidadeTraduzida(REPETIDO, () => this.pfRepository.create({ ...data, userId: alvoId }));
  }

  async update(
    requesterId: string,
    userId: string,
    data: UpdatePhysicalPersonData,
  ): Promise<PhysicalPerson> {
    const { alvoId, gerencia } = await this.exigirAcesso(requesterId, userId);
    const pf = await this.dadosDe(alvoId);
    this.exigirPoderAlterarCpf(gerencia, pf.cpf, data.cpf);
    await this.assertCpfLivre(data.cpf, pf.id);
    return comDuplicidadeTraduzida(REPETIDO, () => this.pfRepository.update(pf.id, data));
  }

  // ── Addresses ────────────────────────────────────────────────────

  async findAddresses(
    requesterId: string,
    userId: string,
  ): Promise<Address[]> {
    const { alvoId } = await this.exigirAcesso(requesterId, userId);
    const pf = await this.dadosDe(alvoId);
    return this.addressRepository.findByPhysicalPersonId(pf.id);
  }

  async createAddress(
    requesterId: string,
    userId: string,
    data: Omit<CreateAddressData, 'physicalPersonId'>,
  ): Promise<Address> {
    const { alvoId } = await this.exigirAcesso(requesterId, userId);
    const pf = await this.dadosDe(alvoId);
    return this.addressRepository.create({ ...data, physicalPersonId: pf.id });
  }

  async updateAddress(
    requesterId: string,
    userId: string,
    addressId: string,
    data: UpdateAddressData,
  ): Promise<Address> {
    const { alvoId } = await this.exigirAcesso(requesterId, userId);
    await this.assertAddressOwnership(alvoId, addressId);
    return this.addressRepository.update(addressId, data);
  }

  async removeAddress(
    requesterId: string,
    userId: string,
    addressId: string,
  ): Promise<void> {
    const { alvoId } = await this.exigirAcesso(requesterId, userId);
    await this.assertAddressOwnership(alvoId, addressId);
    return this.addressRepository.remove(addressId);
  }

  // ── Phones ────────────────────────────────────────────────────────

  async findPhones(
    requesterId: string,
    userId: string,
  ): Promise<Phone[]> {
    const { alvoId } = await this.exigirAcesso(requesterId, userId);
    const pf = await this.dadosDe(alvoId);
    return this.phoneRepository.findByPhysicalPersonId(pf.id);
  }

  async createPhone(
    requesterId: string,
    userId: string,
    data: Omit<CreatePhoneData, 'physicalPersonId'>,
  ): Promise<Phone> {
    const { alvoId } = await this.exigirAcesso(requesterId, userId);
    const pf = await this.dadosDe(alvoId);
    return this.phoneRepository.create({ ...data, physicalPersonId: pf.id });
  }

  async updatePhone(
    requesterId: string,
    userId: string,
    phoneId: string,
    data: UpdatePhoneData,
  ): Promise<Phone> {
    const { alvoId } = await this.exigirAcesso(requesterId, userId);
    await this.assertPhoneOwnership(alvoId, phoneId);
    return this.phoneRepository.update(phoneId, data);
  }

  async removePhone(
    requesterId: string,
    userId: string,
    phoneId: string,
  ): Promise<void> {
    const { alvoId } = await this.exigirAcesso(requesterId, userId);
    await this.assertPhoneOwnership(alvoId, phoneId);
    return this.phoneRepository.remove(phoneId);
  }

  // ── Private helpers ───────────────────────────────────────────────

  // Sem CPF não há o que repetir. `excetoId`: a própria pessoa, ao editar.
  private async assertCpfLivre(cpf: string | null | undefined, excetoId?: string): Promise<void> {
    if (!cpf) return;
    const existsByCpf = await this.pfRepository.findByCpf(cpf);
    if (existsByCpf && existsByCpf.id !== excetoId) {
      throw new ConflictException(REPETIDO.cpf);
    }
  }

  private async dadosDe(userId: string): Promise<PhysicalPerson> {
    const pf = await this.pfRepository.findByUserId(userId);
    if (!pf) throw new NotFoundException('Dados pessoais não encontrados');
    return pf;
  }

  /**
   * Só a própria pessoa ou quem gerencia usuários e perfis; a conta do Super Admin, só outro.
   * Use o `alvoId` devolvido: o do pedido pode vir em maiúsculas, que o banco também acha.
   */
  private async exigirAcesso(
    requesterId: string,
    userId: string,
  ): Promise<{ readonly alvoId: string; readonly gerencia: boolean }> {
    const { manager } = this.dataSource;
    const acesso = await lerAcesso(manager, requesterId);
    const alvo = await manager.findOne(User, { where: { id: userId } });
    const gerencia = acesso !== null && acesso.ativo && temNaEmpresa(acesso, 'GERENCIAR_USUARIOS_PERFIS');
    if (acesso?.ativo && alvo?.id === acesso.usuarioId) return { alvoId: alvo.id, gerencia };
    if (!gerencia) throw new ForbiddenException('Acesso negado');
    if (!alvo || (alvo.role === ROLE.SUPER_ADMIN && !acesso.superAdmin)) {
      throw new NotFoundException('Usuário não encontrado');
    }
    return { alvoId: alvo.id, gerencia };
  }

  /** Vale para o próprio CPF também. Reenviar o mesmo não é alterar. */
  private exigirPoderAlterarCpf(gerencia: boolean, atual: string | null, novo: string | null | undefined): void {
    if (gerencia || novo === undefined || novo === atual) return;
    throw new ForbiddenException('Só quem gerencia usuários e perfis altera o CPF');
  }

  private async assertAddressOwnership(
    userId: string,
    addressId: string,
  ): Promise<void> {
    const pf = await this.dadosDe(userId);
    const address = await this.addressRepository.findById(addressId);
    if (!address || address.pessoaFisicaId !== pf.id) {
      throw new NotFoundException('Endereço não encontrado');
    }
  }

  private async assertPhoneOwnership(
    userId: string,
    phoneId: string,
  ): Promise<void> {
    const pf = await this.dadosDe(userId);
    const phone = await this.phoneRepository.findById(phoneId);
    if (!phone || phone.pessoaFisicaId !== pf.id) {
      throw new NotFoundException('Telefone não encontrado');
    }
  }
}

