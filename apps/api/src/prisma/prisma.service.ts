import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

/**
 * One Prisma client for the process.
 * - Production/staging: real PostgreSQL through DATABASE_URL.
 * - Local dev + automated tests: embedded PostgreSQL (PGlite) when PGLITE_DIR is set,
 *   so the same schema, migrations and SQL run without a server install.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    const dir = process.env.PGLITE_DIR;
    if (dir) {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { PGlite } = require('@electric-sql/pglite');
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { PrismaPGlite } = require('pglite-prisma-adapter');
      super({ adapter: new PrismaPGlite(new PGlite(dir)) } as any);
    } else {
      super({ datasourceUrl: process.env.DATABASE_URL });
    }
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
