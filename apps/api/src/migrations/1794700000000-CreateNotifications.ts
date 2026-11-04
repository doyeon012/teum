import { MigrationInterface, QueryRunner } from 'typeorm';

// 알림 큐 + 발송(#29, 11-04) — notifications · notification_prefs · push_subscriptions. generate 결과에서 이 세 표 줄만 남김
// (다른 표 FK·CHECK DROP·COMMENT 줄은 버림, 코드설계 2-6).
export class CreateNotifications1794700000000 implements MigrationInterface {
  name = 'CreateNotifications1794700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "notifications" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "user_id" uuid NOT NULL, "kind" text NOT NULL, "send_at" TIMESTAMP WITH TIME ZONE NOT NULL, "expires_at" TIMESTAMP WITH TIME ZONE, "status" text NOT NULL DEFAULT 'pending', "attempts" smallint NOT NULL DEFAULT '0', "record_id" uuid, "sent_at" TIMESTAMP WITH TIME ZONE, "last_error" text, "claimed_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "uq_notifications_user_kind_send_at" UNIQUE ("user_id", "kind", "send_at"), CONSTRAINT "ck_notifications_status" CHECK ("status" IN ('pending', 'sending', 'sent', 'canceled', 'failed')), CONSTRAINT "ck_notifications_kind" CHECK ("kind" IN ('sunday_review', 'monday_gap', 'timer_nag', 'sunday_group', 'midweek_nudge')), CONSTRAINT "pk_notifications" PRIMARY KEY ("id")); COMMENT ON COLUMN "notifications"."expires_at" IS '월요일 알림이 화요일에 가지 않게'; COMMENT ON COLUMN "notifications"."status" IS 'pending · sending · sent · canceled · failed'; COMMENT ON COLUMN "notifications"."record_id" IS '타이머 알림만'; COMMENT ON COLUMN "notifications"."last_error" IS '마지막 실패 이유: DeviceNotRegistered, 타임아웃…'; COMMENT ON COLUMN "notifications"."claimed_at" IS '''sending'' 으로 집은 시각 — 15분 넘게 그대로면 서버가 죽은 것'`,
    );
    await queryRunner.query(`CREATE INDEX "idx_notifications_record_id" ON "notifications"  ("record_id") `);
    await queryRunner.query(
      `CREATE INDEX "idx_notifications_status_send_at" ON "notifications"  ("status", "send_at") `,
    );
    await queryRunner.query(
      `CREATE TABLE "notification_prefs" ("user_id" uuid NOT NULL, "kind" text NOT NULL, "enabled" boolean NOT NULL, "weekday" smallint, "hour" smallint, CONSTRAINT "ck_notification_prefs_time" CHECK (("weekday" IS NULL OR "weekday" BETWEEN 0 AND 6) AND ("hour" IS NULL OR "hour" BETWEEN 0 AND 23)), CONSTRAINT "ck_notification_prefs_kind" CHECK ("kind" IN ('sunday_review', 'monday_gap', 'timer_nag', 'sunday_group', 'midweek_nudge')), CONSTRAINT "pk_notification_prefs" PRIMARY KEY ("user_id", "kind")); COMMENT ON COLUMN "notification_prefs"."weekday" IS '0=월 … 6=일(KST). 타이머는 null'; COMMENT ON COLUMN "notification_prefs"."hour" IS '정시 0~23(KST). 타이머는 null'`,
    );
    await queryRunner.query(
      `CREATE TABLE "push_subscriptions" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "user_id" uuid NOT NULL, "token" text NOT NULL, "platform" text NOT NULL, "last_seen_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "uq_push_subscriptions_token" UNIQUE ("token"), CONSTRAINT "ck_push_subscriptions_platform" CHECK ("platform" IN ('ios', 'android')), CONSTRAINT "pk_push_subscriptions" PRIMARY KEY ("id")); COMMENT ON COLUMN "push_subscriptions"."token" IS 'ExponentPushToken[…]'`,
    );
    await queryRunner.query(`CREATE INDEX "idx_push_subscriptions_user_id" ON "push_subscriptions"  ("user_id") `);
    await queryRunner.query(
      `ALTER TABLE "notifications" ADD CONSTRAINT "fk_notifications_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "notifications" ADD CONSTRAINT "fk_notifications_record_id" FOREIGN KEY ("record_id") REFERENCES "records"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "notification_prefs" ADD CONSTRAINT "fk_notification_prefs_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "push_subscriptions" ADD CONSTRAINT "fk_push_subscriptions_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "notifications"`);
    await queryRunner.query(`DROP TABLE "push_subscriptions"`);
    await queryRunner.query(`DROP TABLE "notification_prefs"`);
  }
}
