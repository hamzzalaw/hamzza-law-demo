import { Module } from '@nestjs/common';
import { DeliveryController } from './delivery.controller';
import { DeliveryService } from './delivery.service';
import { AuditService } from '../common/audit.service';

@Module({ controllers: [DeliveryController], providers: [DeliveryService, AuditService], exports: [DeliveryService] })
export class DeliveryModule {}
