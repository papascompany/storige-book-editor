import {
  Entity,
  Column,
  PrimaryColumn,
  CreateDateColumn,
  BeforeInsert,
} from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

@Entity('library_fonts')
export class LibraryFont {
  @PrimaryColumn('varchar', { length: 36 })
  id: string;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ name: 'file_url', type: 'varchar', length: 500 })
  fileUrl: string;

  @Column({ name: 'file_format', type: 'varchar', length: 50, nullable: true })
  fileFormat: string | null;

  /**
   * 화면용 분할 WOFF2 목록. 첫 항목은 바로, 나머지는 해당 글자를 쓸 때만 받는다.
   * NULL 이면 편집기가 fileUrl 원본을 쓴다. PDF 외곽선은 항상 fileUrl 을 쓴다.
   */
  @Column({ name: 'web_sources', type: 'json', nullable: true })
  webSources: { url: string; unicodeRange?: string }[] | null;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  // 멀티테넌시 — 소속 site. NULL = 시스템공유(hybrid). additive nullable(비파괴).
  // 조회 스코핑은 QueryScope에서 적용. 인덱스는 마이그레이션 SQL에서 생성.
  @Column({ name: 'site_id', type: 'varchar', length: 36, nullable: true })
  siteId: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @BeforeInsert()
  generateId() {
    if (!this.id) {
      this.id = uuidv4();
    }
  }
}
