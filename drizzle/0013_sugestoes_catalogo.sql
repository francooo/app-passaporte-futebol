CREATE TABLE "catalog_images" (
	"id" text PRIMARY KEY NOT NULL,
	"data" "bytea" NOT NULL,
	"mime" text NOT NULL,
	"source_url" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "catalog_suggestions" (
	"id" text PRIMARY KEY NOT NULL,
	"target_kind" text NOT NULL,
	"target_id" text NOT NULL,
	"field" text NOT NULL,
	"value" text NOT NULL,
	"author" text,
	"license" text,
	"license_url" text,
	"licensed" boolean DEFAULT false NOT NULL,
	"source_url" text,
	"origin" text NOT NULL,
	"status" text DEFAULT 'pendente' NOT NULL,
	"decided_by" text,
	"decided_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "catalog_suggestions" ADD CONSTRAINT "catalog_suggestions_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "catalog_suggestions_value_idx" ON "catalog_suggestions" USING btree ("target_kind","target_id","field","value");--> statement-breakpoint
CREATE INDEX "catalog_suggestions_status_idx" ON "catalog_suggestions" USING btree ("status","created_at");