import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

@Entity('admins')
export class Admin {
  @PrimaryColumn('uuid') id!: string;
  @Column({ length: 254, unique: true }) email!: string;
  @Column({ name: 'password_hash', type: 'text', select: false }) passwordHash!: string;
  @Column({ default: true }) active!: boolean;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
}
