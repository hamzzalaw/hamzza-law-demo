import { Module } from '@nestjs/common';
import { TasksController } from './tasks.controller';
import { TasksService } from './tasks.service';
import { AuditService } from '../common/audit.service';

@Module({ controllers: [TasksController], providers: [TasksService, AuditService] })
export class TasksModule {}
