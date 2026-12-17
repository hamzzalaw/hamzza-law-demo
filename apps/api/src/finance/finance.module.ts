import { Module } from '@nestjs/common';
import { FinanceController } from './finance.controller';
import { FinanceService } from './finance.service';
import { AuditService } from '../common/audit.service';

@Module({ controllers: [FinanceController], providers: [FinanceService, AuditService] })
export class FinanceModule {}
