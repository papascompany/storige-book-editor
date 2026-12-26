import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import * as Sentry from '@sentry/node';
import { ConfigService } from '@nestjs/config';
import { FilesService } from './files.service';
import { StorageConfigService } from '../settings/storage-config.service';
import { FileEntity } from './entities/file.entity';
import { resolveFileEnvNumber } from './file-cron-env';

/**
 * FileOrphanService — 고아 파일 누적방어 cron.
 *
 * 미참조(주문/세션/워커잡 무연결) 업로드 잔재를 보수적으로 강등.
 *  - 후보: FilesService.findOrphanCandidates (다중 NOT EXISTS AND, grace 경과).
 *  - 처리: softDeleteWithExpiry → expires_at=now + deleted_at=now.
 *          → 기존 FileRetentionService.purge(@Cron 47분, 48h grace)가 hardDelete.
 *  - cron: 매시 :07 (sweep:17 / purge:47 과 다른 분 → DB 경합 회피).
 *  - dryRun: storageConfig.retention.dryRun OR env FILE_ORPHAN_DRY_RUN=1. **첫 배포 ON 권장**.
 *  - enabled: storageConfig.retention.enabled (보존정책 OFF면 고아정리도 OFF) AND env FILE_ORPHAN_ENABLED.
 *  - 재진입 가드 + 배치 limit(FILE_RETENTION_BATCH 공유).
 *
 * ⚠️ 데이터손실 방지: 즉시 hardDelete 안 함. soft+expiry 로 48h 복구창 부여(restore API).
 */
@Injectable()
export class FileOrphanService {
  private readonly logger = new Logger(FileOrphanService.name);
  private readonly batchLimit: number;
  private readonly pendingGraceHours: number;
  private readonly readyGraceDays: number;
  private readonly envEnabled: boolean;
  private readonly envDryRun: boolean;
  private running = false;

  constructor(
    private readonly filesService: FilesService,
    private readonly config: ConfigService,
    private readonly storageConfig: StorageConfigService,
  ) {
    // 배치는 FILE_RETENTION_BATCH 공유(1~1000 정수, 범위 밖이면 200 또는 1000 — file-cron-env.ts).
    this.batchLimit = resolveFileEnvNumber(this.config, 'FILE_RETENTION_BATCH', this.logger);
    // grace 하한 강제(즉시강등 사고 방지): pending/failed 1h 미만이면 기본 24h, ready 1d 미만이면 기본 30d.
    this.pendingGraceHours = resolveFileEnvNumber(
      this.config,
      'FILE_ORPHAN_GRACE_PENDING_HOURS',
      this.logger,
    );
    // ready 고아 grace 기본 30일(보수적) — 외부 통합의 '업로드→주문' 지연이 길 수 있어
    // 정상 파일이 주문 연결 전 강등되지 않게 넉넉히. env 로 하향 가능. 하한 1일.
    this.readyGraceDays = resolveFileEnvNumber(this.config, 'FILE_ORPHAN_GRACE_READY_DAYS', this.logger);
    this.envEnabled = this.config.get<string>('FILE_ORPHAN_ENABLED', 'true') !== 'false';
    // ⚠️ 첫 배포 안전: env 미설정이면 dryRun ON 으로 기본. 검증 후 명시적으로 '0' 설정.
    this.envDryRun = this.config.get<string>('FILE_ORPHAN_DRY_RUN', '1') !== '0';
  }

  /** 기동 스냅샷용 — env 계층 값(관리자 보존정책 합성 전). */
  getEnvFlags(): { enabled: boolean; dryRun: boolean } {
    return { enabled: this.envEnabled, dryRun: this.envDryRun };
  }

  /** 매시 :07 — 고아 후보 강등(soft+expiry). 잔여는 다음 tick. */
  @Cron('7 * * * *')
  async sweepOrphans(): Promise<void> {
    if (!this.envEnabled) return;
    if (this.running) {
      this.logger.warn('[orphan] 이전 실행 진행 중 — 이번 사이클 skip');
      return;
    }
    this.running = true;
    try {
      const retention = (await this.storageConfig.getEffectiveConfig()).retention;
      if (!retention.enabled) {
        this.logger.debug('[orphan] 보존정책 비활성(admin) — 스킵');
        return;
      }
      // env dryRun(첫 배포 ON) OR admin dryRun — 어느 쪽이든 ON 이면 dry.
      const dryRun = this.envDryRun || retention.dryRun;

      let candidates: FileEntity[];
      try {
        candidates = await this.filesService.findOrphanCandidates(
          this.pendingGraceHours,
          this.readyGraceDays,
          this.batchLimit,
        );
      } catch (err) {
        // ⚠️ 침묵장애 방지(2026-08-13): 여기서 던지면 sweep 이 매시 조용히 no-op 이 된다.
        //   판정 쿼리는 MariaDB JSON 함수(JSON_VALUE/JSON_CONTAINS/JSON_SEARCH)에 의존하고
        //   레거시 행의 비정상 options·collation 조합에서 실패할 여지가 있는데, 로그 한 줄만
        //   남으면 고아 누적 방어가 무기한 정지된 사실을 아무도 모른다("로그 초록인데 미적용").
        //   삭제가 아니라 미삭제 방향이라 데이터손실은 없으나 반드시 알람으로 승격한다.
        const msg = `[orphan] findOrphanCandidates 실패: ${(err as Error).message}`;
        this.logger.error(msg);
        Sentry.withScope((scope) => {
          scope.setLevel('error');
          scope.setTag('alert.type', 'orphan-query-failed');
          Sentry.captureException(err);
        });
        return;
      }
      if (!candidates.length) return;

      this.logger.log(
        `[orphan]${dryRun ? '[dry-run]' : ''} 고아 후보 ${candidates.length}건 ${dryRun ? '점검' : '강등'} 시작 ` +
          `(dryRun=${dryRun}, batch=${this.batchLimit}, ` +
          `graceP=${this.pendingGraceHours}h, graceR=${this.readyGraceDays}d)`,
      );

      let ok = 0,
        failed = 0,
        skipped = 0;
      for (const f of candidates) {
        if (dryRun) {
          this.logger.log(
            `[orphan][dry-run] 강등대상 ${f.id} status=${f.status} ` +
              `backend=${f.storageBackend} created_at=${f.createdAt?.toISOString?.() ?? f.createdAt} ` +
              `member=${f.memberSeqno ?? 'null'} key=${f.storageKey ?? 'null'}`,
          );
          ok++;
          continue;
        }
        try {
          const did = await this.filesService.softDeleteWithExpiry(f.id);
          if (did) ok++;
          else skipped++;
        } catch (err) {
          failed++;
          this.logger.warn(`[orphan] ${f.id} 강등 실패: ${(err as Error).message}`);
        }
      }
      if (dryRun) {
        this.logger.log(`[orphan][dry-run] 완료 — 강등 대상 ${ok}건(시험 모드 — 실제로 바꾸거나 지운 파일 없음)`);
        return;
      }
      this.logger.log(
        `[orphan] 완료 — 강등 ${ok} / skip ${skipped} / 실패 ${failed} ` +
          `(48h 후 purge 가 영구삭제, restore API 로 복구가능)`,
      );
    } finally {
      this.running = false;
    }
  }
}
