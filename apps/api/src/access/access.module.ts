import { Module } from '@nestjs/common';
import { AccessController } from './access.controller';
import { AccessService } from './access.service';
import { AuditService } from '../common/audit.service';

@Module({ controllers: [AccessController], providers: [AccessService, AuditService], exports: [AccessService] })
export class AccessModule {}
