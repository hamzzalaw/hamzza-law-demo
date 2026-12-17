import { Module } from '@nestjs/common';
import { PortalController } from './portal.controller';
import { PortalService } from './portal.service';
import { StorageService } from '../storage/storage.service';
import { AuditService } from '../common/audit.service';

@Module({ controllers: [PortalController], providers: [PortalService, StorageService, AuditService] })
export class PortalModule {}
