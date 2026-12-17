import { Module } from '@nestjs/common';
import { CasesController } from './cases.controller';
import { CasesService } from './cases.service';
import { AuditService } from '../common/audit.service';

@Module({ controllers: [CasesController], providers: [CasesService, AuditService] })
export class CasesModule {}
