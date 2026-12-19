import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import type { PartnerSessionPurgeCounts } from '../entities/partner-session-purge.entity';

/** POST /api/v1/sessions/:id/purge 요청 본문 */
export class PartnerSessionPurgeDto {
  @ApiProperty({
    description: '세션 회원 번호 — 세션의 회원과 같아야 한다(다르면 404). 게스트 세션은 대상이 아니다',
    minimum: 1,
  })
  @IsInt()
  @Min(1)
  memberSeqno!: number;

  @ApiPropertyOptional({ description: '파기 사유(파트너 기록용, 200자 이하)', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}

/** 파기 응답 — 처음 파기(`purged`)와 다시 부른 경우(`alreadyPurged`)가 같은 건수를 돌려준다 */
export interface PartnerSessionPurgeView {
  sessionId: string;
  state: 'purged' | 'alreadyPurged';
  purgedAt: string;
  counts: PartnerSessionPurgeCounts;
  /** 행은 지웠지만 저장소 객체 삭제를 재시도 중인 파일 수(0 이면 전부 끝남) */
  pendingObjects: number;
}

/** 파기 조회 응답 — 이 사이트의 파기 기록이 없으면 `none` */
export interface PartnerSessionPurgeStatusView {
  sessionId: string;
  state: 'none' | 'purged';
  purgedAt?: string;
  counts?: PartnerSessionPurgeCounts;
  pendingObjects?: number;
}
