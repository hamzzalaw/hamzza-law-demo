import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { AuthGuard } from './common/auth.guard';
import { PermissionsGuard } from './common/permissions.guard';
import { AuditService } from './common/audit.service';
import { CommonModule } from './common/common.module';
import { ClientsModule } from './clients/clients.module';
import { CasesModule } from './cases/cases.module';
import { SessionsModule } from './sessions/sessions.module';
import { CalendarModule } from './calendar/calendar.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { BookmarksModule } from './bookmarks/bookmarks.module';
import { ReferenceModule } from './reference/reference.module';
import { TasksModule } from './tasks/tasks.module';
import { DeadlinesModule } from './deadlines/deadlines.module';
import { AuditModule } from './audit/audit.module';
import { DocumentsModule } from './documents/documents.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ReportsModule } from './reports/reports.module';
import { PushModule } from './push/push.module';
import { UsersModule } from './users/users.module';
import { HealthModule } from './health/health.module';
import { FinanceModule } from './finance/finance.module';
import { RolesModule } from './roles/roles.module';
import { ImportModule } from './import/import.module';
import { DeliveryModule } from './delivery/delivery.module';
import { PortalModule } from './portal/portal.module';
import { OcrModule } from './ocr/ocr.module';
import { SignatureModule } from './signatures/signature.module';
import { SyncModule } from './sync/sync.module';
import { AccessModule } from './access/access.module';

@Module({
  imports: [
    CommonModule,
    PrismaModule,
    AuthModule,
    ClientsModule,
    CasesModule,
    SessionsModule,
    CalendarModule,
    DashboardModule,
    BookmarksModule,
    ReferenceModule,
    TasksModule,
    DeadlinesModule,
    AuditModule,
    DocumentsModule,
    NotificationsModule,
    ReportsModule,
    PushModule,
    UsersModule,
    HealthModule,
    FinanceModule,
    RolesModule,
    ImportModule,
    DeliveryModule,
    PortalModule,
    OcrModule,
    SignatureModule,
    SyncModule,
    AccessModule,
  ],
  providers: [
    AuditService,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
})
export class AppModule {}
