import { Module } from '@nestjs/common';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';
import { ReportsExportService } from './reports-export.service';
import { PdfRenderService } from './pdf-render.service';
import { InsightsService } from './insights.service';

@Module({ controllers: [ReportsController], providers: [ReportsService, ReportsExportService, PdfRenderService, InsightsService] })
export class ReportsModule {}
