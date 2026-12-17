import { Body, Controller, Get, HttpCode, Param, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { SignatureService } from './signature.service';
import { CurrentUser, Meta, Permissions } from '../common/decorators';
import { AuthUser, RequestMeta } from '../common/types';

@Controller('signatures')
export class SignatureController {
  constructor(private signatures: SignatureService) {}

  @Post(':documentId')
  @Permissions('document:upload')
  sign(@CurrentUser() user: AuthUser, @Param('documentId') documentId: string, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.signatures.sign(user, documentId, body, meta);
  }

  @Get('document/:documentId')
  @Permissions('document:read')
  list(@CurrentUser() user: AuthUser, @Param('documentId') documentId: string) {
    return this.signatures.list(user, documentId);
  }

  @Get(':id/verify')
  @Permissions('document:read')
  verify(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.signatures.verify(user, id);
  }

  @Get(':id/stamped')
  @Permissions('document:read')
  async stamped(@CurrentUser() user: AuthUser, @Param('id') id: string, @Res() res: Response) {
    const file = await this.signatures.stamped(user, id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(file.buffer);
  }
}
