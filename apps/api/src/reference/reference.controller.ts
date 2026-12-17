import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ReferenceService } from './reference.service';
import { CurrentUser, Meta, Permissions } from '../common/decorators';
import { AuthUser, RequestMeta } from '../common/types';

@Controller('reference')
export class ReferenceController {
  constructor(private reference: ReferenceService) {}

  @Post('branches')
  @Permissions('settings:manage')
  createBranch(@CurrentUser() user: AuthUser, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.reference.createBranch(user, body, meta);
  }

  @Patch('branches/:id')
  @HttpCode(200)
  @Permissions('settings:manage')
  updateBranch(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.reference.updateBranch(user, id, body, meta);
  }

  @Delete('branches/:id')
  @HttpCode(200)
  @Permissions('settings:manage')
  deleteBranch(@CurrentUser() user: AuthUser, @Param('id') id: string, @Meta() meta: RequestMeta) {
    return this.reference.deleteBranch(user, id, meta);
  }

  @Get('branches')
  branches(@CurrentUser() user: AuthUser) {
    return this.reference.branches(user);
  }

  @Get('bootstrap')
  bootstrap(@CurrentUser() user: AuthUser) {
    return this.reference.bootstrap(user);
  }
}
