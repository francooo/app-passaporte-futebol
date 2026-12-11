CREATE TABLE "country_leagues" (
	"country" text PRIMARY KEY NOT NULL,
	"league_qid" text,
	"name" text,
	"source" text,
	"competition_code" text,
	"status" text DEFAULT 'sem-liga' NOT NULL,
	"club_count" integer DEFAULT 0 NOT NULL,
	"published_at" timestamp,
	"last_synced_at" timestamp,
	"sync_error" text
);
--> statement-breakpoint
CREATE TABLE "league_clubs" (
	"id" text PRIMARY KEY NOT NULL,
	"country" text NOT NULL,
	"club_key" text NOT NULL,
	"team_id" text,
	"name" text NOT NULL,
	"short_name" text,
	"crest_url" text,
	"crest_author" text,
	"crest_license" text,
	"crest_page_url" text,
	"stadium_id" text,
	"first_seen_at" timestamp DEFAULT now() NOT NULL,
	"last_seen_at" timestamp,
	"override" text,
	"stadium_locked" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "country_leagues" ADD CONSTRAINT "country_leagues_country_countries_iso3_fk" FOREIGN KEY ("country") REFERENCES "public"."countries"("iso3") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_clubs" ADD CONSTRAINT "league_clubs_country_countries_iso3_fk" FOREIGN KEY ("country") REFERENCES "public"."countries"("iso3") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_clubs" ADD CONSTRAINT "league_clubs_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_clubs" ADD CONSTRAINT "league_clubs_stadium_id_stadiums_id_fk" FOREIGN KEY ("stadium_id") REFERENCES "public"."stadiums"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "league_clubs_key_idx" ON "league_clubs" USING btree ("country","club_key");--> statement-breakpoint
CREATE INDEX "league_clubs_stadium_idx" ON "league_clubs" USING btree ("stadium_id");