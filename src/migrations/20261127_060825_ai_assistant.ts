import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "ai_sessions" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"user_id" integer,
  	"user_email" varchar,
  	"collection_slug" varchar,
  	"doc_id" varchar,
  	"prompt" varchar,
  	"reply" varchar,
  	"proposal" jsonb,
  	"warnings" jsonb,
  	"error" varchar,
  	"provider" varchar,
  	"model" varchar,
  	"input_tokens" numeric,
  	"output_tokens" numeric,
  	"cost_usd" numeric,
  	"ms" numeric,
  	"applied" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "ai_settings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"enabled" boolean DEFAULT true,
  	"brand_voice" varchar,
  	"rules" varchar,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  ALTER TABLE "pages_blocks_html" ADD COLUMN "css" varchar;
  ALTER TABLE "_pages_v_blocks_html" ADD COLUMN "css" varchar;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "ai_sessions_id" integer;
  ALTER TABLE "ai_sessions" ADD CONSTRAINT "ai_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "ai_sessions_user_idx" ON "ai_sessions" USING btree ("user_id");
  CREATE INDEX "ai_sessions_doc_id_idx" ON "ai_sessions" USING btree ("doc_id");
  CREATE INDEX "ai_sessions_applied_idx" ON "ai_sessions" USING btree ("applied");
  CREATE INDEX "ai_sessions_updated_at_idx" ON "ai_sessions" USING btree ("updated_at");
  CREATE INDEX "ai_sessions_created_at_idx" ON "ai_sessions" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_ai_sessions_fk" FOREIGN KEY ("ai_sessions_id") REFERENCES "public"."ai_sessions"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_ai_sessions_id_idx" ON "payload_locked_documents_rels" USING btree ("ai_sessions_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "ai_sessions" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "ai_settings" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "ai_sessions" CASCADE;
  DROP TABLE "ai_settings" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_ai_sessions_fk";
  
  DROP INDEX "payload_locked_documents_rels_ai_sessions_id_idx";
  ALTER TABLE "pages_blocks_html" DROP COLUMN "css";
  ALTER TABLE "_pages_v_blocks_html" DROP COLUMN "css";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "ai_sessions_id";`)
}
