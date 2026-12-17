import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { TasksService } from './tasks.service';
import { CurrentUser, Meta, Permissions } from '../common/decorators';
import { AuthUser, RequestMeta } from '../common/types';

@Controller('tasks')
export class TasksController {
  constructor(private tasks: TasksService) {}

  @Get()
  @Permissions('task:read')
  list(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.tasks.list(user, query);
  }

  @Post()
  @Permissions('task:create')
  create(@CurrentUser() user: AuthUser, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.tasks.create(user, body, meta);
  }

  @Patch(':id')
  @HttpCode(200)
  @Permissions('task:update')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any, @Meta() meta: RequestMeta) {
    return this.tasks.update(user, id, body, meta);
  }
}
