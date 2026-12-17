import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { DocumentsService } from './documents.service';
import { CaseExportService } from './case-export.service';
import { CurrentUser, Meta, Permissions } from '../common/decorators';
import { AuthUser, RequestMeta } from '../common/types';

@Controller('documents')
export class DocumentsController {
  constructor(private documents: DocumentsService, private caseExport: CaseExportService) {}

  @Post()
  @Permissions('document:upload')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 20 * 1024 * 1024 } }))
  upload(@CurrentUser() user: AuthUser, @UploadedFile() file: any, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.documents.upload(user, file, body, meta);
  }

  @Get('case/:caseId')
  @Permissions('document:read')
  list(@CurrentUser() user: AuthUser, @Param('caseId') caseId: string) {
    return this.documents.listForCase(user, caseId);
  }

  @Get(':id/link')
  @Permissions('document:read')
  link(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.documents.link(user, id);
  }

  @Get(':id/download')
  async download(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query('exp') exp: string,
    @Query('sig') sig: string,
    @Res() res: Response,
  ) {
    const file = await this.documents.download(user, id, exp, sig);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(file.buffer);
  }

  @Get('case/:caseId/export')
  @Permissions('document:read')
  async exportCase(@CurrentUser() user: AuthUser, @Param('caseId') caseId: string, @Res() res: Response) {
    await this.caseExport.exportCase(user, caseId, res);
  }

  @Patch(':id/visibility')
  @Permissions('document:read')
  visibility(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.documents.setVisibility(user, id, body?.visible === true, meta);
  }

  @Post(':id/version')
  @Permissions('document:upload')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 20 * 1024 * 1024 } }))
  addVersion(@CurrentUser() user: AuthUser, @Param('id') id: string, @UploadedFile() file: any, @Meta() meta: RequestMeta) {
    return this.documents.addVersion(user, id, file, meta);
  }

  @Get(':id/versions')
  @Permissions('document:read')
  versions(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.documents.versions(user, id);
  }

  @Post(':id/versions/:versionId/restore')
  @HttpCode(200)
  @Permissions('document:upload')
  restoreVersion(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Meta() meta: RequestMeta,
  ) {
    return this.documents.restoreVersion(user, id, versionId, meta);
  }

  @Delete(':id')
  @Permissions('document:delete')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string, @Meta() meta: RequestMeta) {
    return this.documents.softDelete(user, id, meta);
  }
}
