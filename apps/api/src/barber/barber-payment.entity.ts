import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('barber_payment_methods')
export class BarberPaymentMethod {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column('uuid', { name: 'organization_id' }) organizationId!: string;
  @Column('text', { nullable: true }) code!: string | null;
  @Column('varchar', { length: 80 }) name!: string;
  @Column('boolean') active!: boolean;
  @Column('integer', { name: 'sort_order' }) sortOrder!: number;
}

@Entity('barber_payment_movements')
export class BarberPaymentMovement {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column('uuid', { name: 'organization_id' }) organizationId!: string;
  @Column('uuid', { name: 'appointment_id' }) appointmentId!: string;
  @Column('uuid', { name: 'client_id', nullable: true }) clientId!:
    string | null;
  @Column('uuid', { name: 'professional_id', nullable: true }) professionalId!:
    string | null;
  @Column('integer', { name: 'amount_cents' }) amountCents!: number;
  @Column('integer', { name: 'due_cents' }) dueCents!: number;
  @Column('char', { length: 3 }) currency!: string;
  @Column('uuid', { name: 'method_id' }) methodId!: string;
  @Column('varchar', { name: 'method_name', length: 80 }) methodName!: string;
  @Column('text') kind!: 'PAYMENT' | 'REFUND';
  @Column('text') status!: 'CONFIRMED';
  @Column('timestamptz', { name: 'effective_at' }) effectiveAt!: Date;
  @Column('timestamptz', { name: 'recorded_at' }) recordedAt!: Date;
  @Column('uuid', { name: 'actor_id' }) actorId!: string;
  @Column('varchar', { length: 120, nullable: true }) reference!: string | null;
  @Column('varchar', { length: 500, nullable: true }) notes!: string | null;
  @Column('varchar', { name: 'refund_reason', length: 500, nullable: true })
  refundReason!: string | null;
  @Column('uuid', { name: 'original_id', nullable: true }) originalId!:
    string | null;
  @Column('uuid', { name: 'idempotency_key' }) idempotencyKey!: string;
  @Column('char', { name: 'request_hash', length: 64 }) requestHash!: string;
}
