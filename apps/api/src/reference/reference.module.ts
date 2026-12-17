import { Module } from '@nestjs/common';
import { ReferenceController } from './reference.controller';
import { ReferenceService } from './reference.service';
import { AuditService } from '../common/audit.service';

@Module({ controllers: [ReferenceController], providers: [ReferenceService, AuditService] })
export class ReferenceModule {}
