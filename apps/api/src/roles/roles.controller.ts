import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { RolesService } from './roles.service';
import { CurrentUser, Meta, Permissions } from '../common/decorators';
import { AuthUser, RequestMeta } from '../common/types';

@Controller('roles')
export class RolesController {
  constructor(private roles: RolesService) {}

  @Get()
  @Permissions('role:manage')
  list(@CurrentUser() user: AuthUser) {
    return this.roles.list(user);
  }

  @Get('catalog')
  @Permissions('role:manage')
  catalog() {
    return this.roles.catalog();
  }

  @Post()
  @Permissions('role:manage')
  create(@CurrentUser() user: AuthUser, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.roles.create(user, body, meta);
  }

  @Patch(':id')
  @HttpCode(200)
  @Permissions('role:manage')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.roles.update(user, id, body, meta);
  }

  @Delete(':id')
  @HttpCode(200)
  @Permissions('role:manage')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string, @Meta() meta: RequestMeta) {
    return this.roles.remove(user, id, meta);
  }
}
