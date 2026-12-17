import { Module } from '@nestjs/common';
import { SyncController } from './sync.controller';
import { SyncService } from './sync.service';
import { AuditService } from '../common/audit.service';

@Module({ controllers: [SyncController], providers: [SyncService, AuditService] })
export class SyncModule {}
