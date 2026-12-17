import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ClientsService } from './clients.service';
import { CurrentUser, Meta, Permissions } from '../common/decorators';
import { AuthUser, RequestMeta } from '../common/types';

@Controller('clients')
export class ClientsController {
  constructor(private clients: ClientsService) {}

  @Get()
  @Permissions('client:read')
  list(@CurrentUser() user: AuthUser, @Query('q') q?: string) {
    return this.clients.list(user, q);
  }

  @Post()
  @Permissions('client:create')
  create(@CurrentUser() user: AuthUser, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.clients.create(user, body, meta);
  }

  @Get(':id')
  @Permissions('client:read')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.clients.get(user, id);
  }

  @Patch(':id')
  @Permissions('client:update')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.clients.update(user, id, body, meta);
  }

  @Post(':id/notes')
  @Permissions('client:update')
  addNote(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.clients.addNote(user, id, body);
  }
}
