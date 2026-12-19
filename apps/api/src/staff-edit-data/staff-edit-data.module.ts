import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EditSessionEntity } from '../edit-sessions/entities/edit-session.entity';
import { EditSessionVersionEntity } from '../edit-sessions/entities/edit-session-version.entity';
import { Site } from '../sites/entities/site.entity';
import { UserSiteRole } from '../auth/entities/user-site-role.entity';
import { WorkerJob } from '../worker-jobs/entities/worker-job.entity';
import { FileEntity } from '../files/entities/file.entity';
import { EditSessionsModule } from '../edit-sessions/edit-sessions.module';
import { WorkerJobsModule } from '../worker-jobs/worker-jobs.module';
import { FilesModule } from '../files/files.module';
import { AuthModule } from '../auth/auth.module';
import { StaffEditDataController } from './staff-edit-data.controller';
import { StaffEditDataService } from './staff-edit-data.service';
import { StaffDeletePurgeService } from './staff-delete-purge.service';

/**
 * Storige 관리자 편집데이터 관리 (2026-09-29, ADDITIVE) — /api/admin/edit-data.
 * PartnerSessionsModule 이 세션 즉시 파기(2026-12-19)에 StaffDeletePurgeService 를 쓰려고 import 한다
 * (이 모듈은 PartnerSessionsModule 을 import 하지 않으므로 순환 없음). AuthModule 은 PartnerOperatorGrantService·
 * PartnerOperatorAuditWriter 를 export 한다.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([EditSessionEntity, EditSessionVersionEntity, Site, UserSiteRole, WorkerJob, FileEntity]),
    EditSessionsModule,
    WorkerJobsModule,
    FilesModule,
    AuthModule,
  ],
  controllers: [StaffEditDataController],
  providers: [StaffEditDataService, StaffDeletePurgeService],
  exports: [StaffDeletePurgeService],
})
export class StaffEditDataModule {}
