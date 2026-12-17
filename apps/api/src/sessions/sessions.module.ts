import { Module } from '@nestjs/common';
import { SessionsController } from './sessions.controller';
import { SessionsService } from './sessions.service';
import { AuditService } from '../common/audit.service';

@Module({ controllers: [SessionsController], providers: [SessionsService, AuditService] })
export class SessionsModule {}
