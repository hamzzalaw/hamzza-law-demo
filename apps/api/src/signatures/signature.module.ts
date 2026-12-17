import { Module } from '@nestjs/common';
import { SignatureController } from './signature.controller';
import { SignatureService } from './signature.service';
import { StorageService } from '../storage/storage.service';
import { AuditService } from '../common/audit.service';

@Module({ controllers: [SignatureController], providers: [SignatureService, StorageService, AuditService] })
export class SignatureModule {}
