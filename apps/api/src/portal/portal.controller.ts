import { Body, Controller, Get, HttpCode, Param, Post, Res } from '@nestjs/common';
import { Response } from 'express';
import { PortalService } from './portal.service';
import { CurrentUser, Meta, Permissions, Public } from '../common/decorators';
import { AuthUser, RequestMeta } from '../common/types';
import { StorageService } from '../storage/storage.service';

@Controller('portal')
export class PortalController {
  constructor(private portal: PortalService, private storage: StorageService) {}

  @Post('clients/:clientId/invite')
  @Permissions('client:read')
  invite(@CurrentUser() user: AuthUser, @Param('clientId') clientId: string, @Meta() meta: RequestMeta) {
    return this.portal.invite(user, clientId, meta);
  }

  @Get('clients/:clientId/invites')
  @Permissions('client:read')
  invites(@CurrentUser() user: AuthUser, @Param('clientId') clientId: string) {
    return this.portal.invites(user, clientId);
  }

  @Post('invites/:id/revoke')
  @HttpCode(200)
  @Permissions('client:update')
  revoke(@CurrentUser() user: AuthUser, @Param('id') id: string, @Meta() meta: RequestMeta) {
    return this.portal.revoke(user, id, meta);
  }

  @Public()
  @Get(':token')
  view(@Param('token') token: string) {
    return this.portal.view(token);
  }

  @Public()
  @Get(':token/documents/:documentId')
  async download(@Param('token') token: string, @Param('documentId') documentId: string, @Res() res: Response) {
    const doc = await this.portal.document(token, documentId);
    const buffer = await this.storage.read(doc.storageKey);
    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(doc.fileName)}`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }
}
