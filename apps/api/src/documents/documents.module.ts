import { Module } from '@nestjs/common';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';
import { CaseExportService } from './case-export.service';
import { MalwareScanService } from './malware-scan.service';
import { StorageService } from '../storage/storage.service';
import { OcrModule } from '../ocr/ocr.module';

@Module({ imports: [OcrModule], controllers: [DocumentsController], providers: [DocumentsService, CaseExportService, StorageService, MalwareScanService] })
export class DocumentsModule {}
