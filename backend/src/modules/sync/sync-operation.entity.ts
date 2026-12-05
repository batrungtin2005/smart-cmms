import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { User } from "../auth/entities/user.entity";
export enum SyncStatus {
  SYNCED = "SYNCED",
  CONFLICT = "CONFLICT",
  FAILED = "FAILED",
  PENDING = "PENDING",
}
@Entity("sync_operations")
export class SyncOperation {
  @PrimaryGeneratedColumn("uuid") id: string;
  @Column({ name: "client_operation_uuid", type: "uuid", unique: true })
  operationUuid: string;
  @Column({ name: "user_id", type: "uuid" }) userId: string;
  @ManyToOne(() => User, { nullable: false, onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user: User;
  @Column({ name: "operation_type", length: 100 }) operationType: string;
  @Column({ name: "target_table", length: 100, nullable: true })
  targetTable: string;
  @Column({ name: "target_id", type: "uuid", nullable: true }) targetId: string;
  @Column({ type: "jsonb", default: {} }) payload: Record<string, unknown>;
  @Column({
    type: "enum",
    enum: SyncStatus,
    enumName: "sync_status_enum",
    default: SyncStatus.PENDING,
  })
  status: SyncStatus;
  @Column({ type: "jsonb", nullable: true, default: {} }) result: Record<
    string,
    unknown
  >;
  @Column({ name: "error_message", type: "text", nullable: true })
  errorMessage: string;
  @Column({ name: "conflict_detail", type: "jsonb", nullable: true })
  conflictDetail: Record<string, unknown>;
  @Column({ name: "client_created_at", type: "timestamptz" })
  clientCreatedAt: Date;
  @Column({ name: "processed_at", type: "timestamptz", nullable: true })
  processedAt: Date;
  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;
}
