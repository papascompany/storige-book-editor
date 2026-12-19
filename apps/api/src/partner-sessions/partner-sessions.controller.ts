import { Body, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { CurrentSite, CurrentSitePayload } from '../auth/decorators/current-site.decorator';
import { PartnerV1Controller } from '../partner-api/partner-v1.decorator';
import { PartnerRateLimitBucket } from '../partner-api/guards/partner-rate-limit.decorator';
import { PartnerRequest, ensureRequestId } from '../partner-api/http/request-context';
import { PartnerSessionsService } from './partner-sessions.service';
import { PartnerSessionLaunchDto, PartnerSessionLaunchView } from './dto/partner-session-launch.dto';
import {
  PartnerSessionDeliverablesView,
  PartnerSessionLockView,
  PartnerSessionSynthesizeView,
} from './dto/partner-session-deliverables.dto';
import { PartnerSessionLockDto } from './dto/partner-session-lock.dto';
import {
  PartnerSessionPurgeDto,
  PartnerSessionPurgeStatusView,
  PartnerSessionPurgeView,
} from './dto/partner-session-purge.dto';
import { PartnerSessionPurgeService } from './partner-session-purge.service';

/**
 * Partner API v1 — 1-call 런처 컨트롤러.
 * 정본: docs/PRODUCT_MODE_ARCHITECTURE_DESIGN_2026-10-16.md §8.1
 * 글로벌 prefix 'api' → 최종 경로 /api/v1/sessions/* (v1 모듈 배치 규약).
 *
 * v1 표준 스택 — @PartnerV1Controller 조합 데코레이터가 일괄 바인딩:
 *   @Public + PartnerApiKeyGuard(Bearer/X-API-Key) + PartnerRateLimitGuard(per-Key) + 에러 필터
 *   + 감사→멱등(POST + Idempotency-Key)→봉투 인터셉터. 핸들러는 data 만 반환(봉투 수동 래핑 금지).
 *
 * 등재: partner-v1-guarded.spec V1_CONTROLLERS · scripts/partner-openapi-surface.ts(컨트롤러·스텁·REQUIRED_PATHS).
 * 파일명은 `*.controller.ts` 규약을 지킨다(testing/v1-controller-scan 전수 스캔 대상).
 */
@ApiTags('partner-v1')
@ApiSecurity('api-key')
@PartnerV1Controller('sessions')
export class PartnerSessionsController {
  constructor(
    private readonly partnerSessionsService: PartnerSessionsService,
    private readonly partnerSessionPurgeService: PartnerSessionPurgeService,
  ) {}

  @Post('launch')
  @PartnerRateLimitBucket('heavy')
  @ApiOperation({
    summary: '1-call 런처 — 편집 세션 생성 + 편집기 토큰 발급(캘린더·낱장)',
    description:
      '템플릿셋(시스템 공유 또는 자기 사이트·활성)으로 세션을 만들고 편집기 임베드용 shop 세션 JWT 를 돌려준다. ' +
      '사이트 편집기 키만 호출 가능. test 키로 만든 세션은 test 키로만 조회·재합성된다(env 스코프).',
  })
  @ApiResponse({ status: 201, description: '{success,message,data} 봉투 — {sessionId, accessToken, refreshToken, expiresIn, embed}' })
  @ApiResponse({ status: 400, description: 'ERR_VALIDATION_FAILED — member/templateSetId 누락·형식 오류·허용되지 않는 mode' })
  @ApiResponse({ status: 403, description: 'ERR_FORBIDDEN — 사이트 편집기 키가 아님(worker 키 등)' })
  @ApiResponse({ status: 404, description: 'ERR_NOT_FOUND — 템플릿셋 없음/비활성/타 사이트' })
  @ApiResponse({ status: 422, description: 'ERR_WEBHOOK_URL_FORBIDDEN — callbackUrl 이 공개 https 호스트가 아님' })
  @ApiResponse({ status: 503, description: 'ERR_SERVICE_UNAVAILABLE — PARTNER_SESSION_LAUNCH_ENABLED=off' })
  async launch(
    @CurrentSite() site: CurrentSitePayload,
    @Req() req: PartnerRequest,
    @Body() dto: PartnerSessionLaunchDto,
  ): Promise<PartnerSessionLaunchView> {
    return this.partnerSessionsService.launch(site, dto, ensureRequestId(req));
  }

  @Get(':id/deliverables')
  @ApiOperation({
    summary: '세션 산출물 조회 — 상태·회차·파일(편집기 PDF/썸네일 api-key, 잡 산출물 서명 URL)·상품 요약',
  })
  @ApiResponse({ status: 200, description: '{success,message,data} 봉투 — {sessionId,status,revision,orderSeqno,product,calendar,files,production?}' })
  @ApiResponse({ status: 403, description: 'ERR_FORBIDDEN — 사이트 편집기 키가 아님' })
  @ApiResponse({ status: 404, description: 'ERR_NOT_FOUND — 없음/타 사이트/런처 세션 아님/env 불일치' })
  @ApiResponse({ status: 503, description: 'ERR_SERVICE_UNAVAILABLE — 킬스위치 off 또는 서명 URL 시크릿 미설정' })
  async getDeliverables(
    @CurrentSite() site: CurrentSitePayload,
    @Param('id') id: string,
  ): Promise<PartnerSessionDeliverablesView> {
    return this.partnerSessionsService.getDeliverables(site, id);
  }

  @Post(':id/lock')
  @HttpCode(200)
  @ApiOperation({
    summary: '세션 잠금 — 고객 저장·편집완료·삭제·버전 복원을 막는다(주문 처리 시작 시점에 호출)',
    description:
      '잠긴 세션에 고객이 저장·완료하면 409 SESSION_LOCKED. 편집 상태와 무관하게 걸 수 있고, 이미 잠긴 세션은 ' +
      '최초 잠금 기록을 그대로 돌려준다(멱등). 산출물 조회·재합성은 잠금과 무관하다.',
  })
  @ApiResponse({ status: 200, description: '{success,message,data} 봉투 — {sessionId, locked:true, lockedAt, reason}' })
  @ApiResponse({ status: 400, description: 'ERR_VALIDATION_FAILED — reason 이 문자열이 아니거나 200자 초과' })
  @ApiResponse({ status: 403, description: 'ERR_FORBIDDEN — 사이트 편집기 키가 아님' })
  @ApiResponse({ status: 404, description: 'ERR_NOT_FOUND — 없음/타 사이트/런처 세션 아님/env 불일치' })
  @ApiResponse({ status: 503, description: 'ERR_SERVICE_UNAVAILABLE — PARTNER_SESSION_LAUNCH_ENABLED=off' })
  async lock(
    @CurrentSite() site: CurrentSitePayload,
    @Param('id') id: string,
    @Body() dto: PartnerSessionLockDto,
  ): Promise<PartnerSessionLockView> {
    return this.partnerSessionsService.setLock(site, id, true, dto?.reason ?? null);
  }

  @Post(':id/unlock')
  @HttpCode(200)
  @ApiOperation({
    summary: '세션 잠금 해제 — 고객이 다시 저장·편집완료할 수 있다(주문 취소·재작업 요청 등)',
    description: '잠기지 않은 세션도 그대로 성공(멱등).',
  })
  @ApiResponse({ status: 200, description: '{success,message,data} 봉투 — {sessionId, locked:false, lockedAt:null, reason:null}' })
  @ApiResponse({ status: 403, description: 'ERR_FORBIDDEN — 사이트 편집기 키가 아님' })
  @ApiResponse({ status: 404, description: 'ERR_NOT_FOUND — 없음/타 사이트/런처 세션 아님/env 불일치' })
  @ApiResponse({ status: 503, description: 'ERR_SERVICE_UNAVAILABLE — PARTNER_SESSION_LAUNCH_ENABLED=off' })
  async unlock(
    @CurrentSite() site: CurrentSitePayload,
    @Param('id') id: string,
  ): Promise<PartnerSessionLockView> {
    return this.partnerSessionsService.setLock(site, id, false);
  }

  @Post(':id/synthesize')
  @PartnerRateLimitBucket('heavy')
  @ApiOperation({
    summary: 'duplex-split 재합성 요청 — revision +1, 완료 웹훅 payload 에 revision 포함',
  })
  @ApiResponse({ status: 201, description: '{success,message,data} 봉투 — {jobId, revision}' })
  @ApiResponse({ status: 403, description: 'ERR_FORBIDDEN — 사이트 편집기 키가 아님' })
  @ApiResponse({ status: 404, description: 'ERR_NOT_FOUND — 없음/타 사이트/런처 세션 아님/env 불일치' })
  @ApiResponse({ status: 409, description: 'ERR_SESSION_NOT_COMPLETE — 편집 미완료 또는 편집기 산출 PDF 없음' })
  @ApiResponse({ status: 422, description: "ERR_OUTPUT_MODE_UNSUPPORTED — 템플릿셋 pdfOutputMode 가 'duplex-split' 아님" })
  @ApiResponse({ status: 503, description: 'ERR_SERVICE_UNAVAILABLE — PARTNER_SESSION_LAUNCH_ENABLED=off' })
  async synthesize(
    @CurrentSite() site: CurrentSitePayload,
    @Param('id') id: string,
  ): Promise<PartnerSessionSynthesizeView> {
    return this.partnerSessionsService.synthesize(site, id);
  }

  @Post(':id/purge')
  @HttpCode(200)
  @PartnerRateLimitBucket('heavy')
  @ApiOperation({
    summary: '세션 즉시 파기 — 세션·버전·잡·세션 파일·업로드 사진을 영구 삭제한다(복구 불가)',
    description:
      '사이트 편집기 키. 본문 memberSeqno 가 세션 회원과 같아야 한다(다르면 404, 게스트 세션 404). 이미 지운(soft-delete) ' +
      '세션도 파기한다. 다른 세션·잡·책 자산·편집 데이터가 함께 쓰는 파일은 남기고 sharedKept 로 센다. 같은 세션을 다시 ' +
      '부르면 alreadyPurged 와 처음 건수를 돌려준다. 잠금·완료 상태와 무관하다. 기능 스위치와 사이트 허용 목록에 없으면 503.',
  })
  @ApiResponse({ status: 200, description: '{success,message,data} 봉투 — {sessionId, state, purgedAt, counts, pendingObjects}' })
  @ApiResponse({ status: 400, description: 'ERR_VALIDATION_FAILED — memberSeqno 가 양의 정수가 아님·reason 200자 초과' })
  @ApiResponse({ status: 403, description: 'ERR_FORBIDDEN — 사이트 편집기 키가 아님' })
  @ApiResponse({ status: 404, description: 'ERR_NOT_FOUND — 없음/타 사이트/env 불일치/회원 불일치/게스트 세션' })
  @ApiResponse({ status: 409, description: 'ERR_SESSION_PURGE_BLOCKED — 책에 연결된 세션 또는 처리 중인 잡이 있는 세션' })
  @ApiResponse({ status: 503, description: 'ERR_SERVICE_UNAVAILABLE — PARTNER_SESSION_PURGE_ENABLED off 또는 허용 목록에 없는 사이트' })
  async purge(
    @CurrentSite() site: CurrentSitePayload,
    @Req() req: PartnerRequest,
    @Param('id') id: string,
    @Body() dto: PartnerSessionPurgeDto,
  ): Promise<PartnerSessionPurgeView> {
    return this.partnerSessionPurgeService.purge(site, id, dto, ensureRequestId(req));
  }

  @Get(':id/purge')
  @ApiOperation({
    summary: '세션 파기 조회 — 이 사이트의 파기 기록(none | purged)과 건수',
  })
  @ApiResponse({ status: 200, description: '{success,message,data} 봉투 — {sessionId, state, purgedAt?, counts?, pendingObjects?}' })
  @ApiResponse({ status: 403, description: 'ERR_FORBIDDEN — 사이트 편집기 키가 아님' })
  @ApiResponse({ status: 503, description: 'ERR_SERVICE_UNAVAILABLE — PARTNER_SESSION_PURGE_ENABLED off 또는 허용 목록에 없는 사이트' })
  async purgeStatus(
    @CurrentSite() site: CurrentSitePayload,
    @Param('id') id: string,
  ): Promise<PartnerSessionPurgeStatusView> {
    return this.partnerSessionPurgeService.status(site, id);
  }
}
