import { Column, CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm';

/** 파기 건수(응답·재조회 공용) */
export interface PartnerSessionPurgeCounts {
  versions: number;
  jobs: number;
  files: number;
  photos: number;
  thumbnails: number;
  sharedKept: number;
}

/**
 * 파트너 세션 파기 기록 (2026-12-19).
 *
 * 세션 행이 사라진 뒤에도 남는 파기 증명이다. 편집 내용·이름·연락처는 담지 않는다.
 * member_seqno 는 파트너가 넘긴 회원 식별자로, 다시 조회할 때 같은 사이트·회원인지 대조하는 데 쓴다.
 * pending_file_ids: 행은 지웠지만 저장소 객체 삭제에 실패한 파일 — 재시도 크론이 비운다.
 */
@Entity('partner_session_purges')
export class PartnerSessionPurgeEntity {
  @PrimaryColumn({ name: 'session_id', type: 'varchar', length: 36 })
  sessionId: string;

  @Index('idx_partner_session_purges_site')
  @Column({ name: 'site_id', type: 'varchar', length: 36 })
  siteId: string;

  @Column({ name: 'member_seqno', type: 'bigint' })
  memberSeqno: number;

  @CreateDateColumn({ name: 'requested_at', type: 'timestamp' })
  requestedAt: Date;

  @Index('idx_partner_session_purges_purged_at')
  @Column({ name: 'purged_at', type: 'timestamp' })
  purgedAt: Date;

  @Column({ type: 'varchar', length: 200, nullable: true })
  reason: string | null;

  @Column({ type: 'json' })
  counts: PartnerSessionPurgeCounts;

  @Column({ name: 'pending_file_ids', type: 'json', nullable: true })
  pendingFileIds: string[] | null;

  @Column({ name: 'request_id', type: 'varchar', length: 64, nullable: true })
  requestId: string | null;
}
