import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

/** POST /api/v1/sessions/:id/lock 요청 본문(선택) */
export class PartnerSessionLockDto {
  @ApiPropertyOptional({ description: '잠금 사유(파트너 기록용, 200자 이하)', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}
