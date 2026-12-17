import { Controller, Get, Header, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ReportsService } from './reports.service';
import { ReportsExportService } from './reports-export.service';
import { InsightsService } from './insights.service';
import { PdfRenderService } from './pdf-render.service';
import { CurrentUser, Permissions } from '../common/decorators';
import { AuthUser } from '../common/types';

@Controller('reports')
export class ReportsController {
  constructor(
    private reports: ReportsService,
    private exporter: ReportsExportService,
    private pdf: PdfRenderService,
    private insights: InsightsService,
  ) {}

  @Get('summary')
  @Permissions('report:read')
  summary(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.reports.summary(user, query);
  }

  @Get('financial')
  @Permissions('report:read')
  financial(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.insights.financial(user, query);
  }

  @Get('lawyers')
  @Permissions('report:read')
  lawyers(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.insights.lawyerPerformance(user, query);
  }

  @Get('hearing-roll')
  @Permissions('report:read')
  roll(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.reports.hearingRoll(user, query);
  }

  @Get('cases.xls')
  @Permissions('report:read')
  async xls(@CurrentUser() user: AuthUser, @Query() query: any, @Res() res: Response) {
    const xml = await this.exporter.casesXls(user, query);
    res.setHeader('Content-Type', 'application/vnd.ms-excel; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="cases.xls"; filename*=UTF-8''${encodeURIComponent('تقرير-القضايا.xls')}`);
    res.send(xml);
  }

  @Get('summary.pdf')
  @Permissions('report:read')
  async summaryPdf(@CurrentUser() user: AuthUser, @Query() query: any, @Res() res: Response) {
    const html = await this.exporter.summaryHtml(user, query);
    const pdf = await this.pdf.fromHtml(html);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="report.pdf"; filename*=UTF-8''${encodeURIComponent('تقرير-القضايا.pdf')}`);
    res.setHeader('Content-Length', String(pdf.length));
    res.end(pdf);
  }

  @Get('cases.csv')
  @Permissions('report:read')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async csv(@CurrentUser() user: AuthUser, @Query() query: any, @Res() res: Response) {
    const csv = await this.reports.casesCsv(user, query);
    res.setHeader('Content-Disposition', 'attachment; filename="hamzza-cases.csv"');
    res.send(csv);
  }
}
