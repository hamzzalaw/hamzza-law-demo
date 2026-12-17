import { Controller, Get, Param, Query } from '@nestjs/common';
import { BookmarksService, BookmarkKey } from './bookmarks.service';
import { CurrentUser, Permissions } from '../common/decorators';
import { AuthUser } from '../common/types';

@Controller('bookmarks')
export class BookmarksController {
  constructor(private bookmarks: BookmarksService) {}

  @Get('counts')
  @Permissions('case:read')
  counts(@CurrentUser() user: AuthUser) {
    return this.bookmarks.counts(user);
  }

  @Get(':key')
  @Permissions('case:read')
  list(@CurrentUser() user: AuthUser, @Param('key') key: BookmarkKey, @Query() query: any) {
    return this.bookmarks.list(user, key, query);
  }
}
