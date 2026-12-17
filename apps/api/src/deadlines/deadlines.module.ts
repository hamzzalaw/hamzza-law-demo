import { Module } from '@nestjs/common';
import { DeadlinesController } from './deadlines.controller';
import { DeadlinesService } from './deadlines.service';
import { AuditService } from '../common/audit.service';

@Module({ controllers: [DeadlinesController], providers: [DeadlinesService, AuditService] })
export class DeadlinesModule {}
