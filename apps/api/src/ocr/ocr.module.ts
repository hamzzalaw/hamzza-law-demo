import { Module } from '@nestjs/common';
import { OcrController } from './ocr.controller';
import { OcrService } from './ocr.service';
import { StorageService } from '../storage/storage.service';
import { AuditService } from '../common/audit.service';

@Module({ controllers: [OcrController], providers: [OcrService, StorageService, AuditService], exports: [OcrService] })
export class OcrModule {}
