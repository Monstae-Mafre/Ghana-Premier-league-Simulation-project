CREATE TYPE "bet_status" AS ENUM('pending', 'won', 'lost', 'cashed_out');--> statement-breakpoint
CREATE TYPE "bet_type" AS ENUM('home_win', 'away_win', 'draw', 'over_2_5', 'under_2_5');--> statement-breakpoint
CREATE TYPE "match_status" AS ENUM('scheduled', 'live', 'finished');--> statement-breakpoint
CREATE TABLE "bets" (
	"id" serial PRIMARY KEY,
	"user_id" integer NOT NULL,
	"match_id" integer NOT NULL,
	"bet_type" "bet_type" NOT NULL,
	"amount" numeric(12,2) NOT NULL,
	"odds" numeric(6,2) NOT NULL,
	"status" "bet_status" DEFAULT 'pending'::"bet_status" NOT NULL,
	"potential_win" numeric(12,2) NOT NULL,
	"settled_at" timestamp,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "matches" (
	"id" serial PRIMARY KEY,
	"home_team_id" integer NOT NULL,
	"away_team_id" integer NOT NULL,
	"status" "match_status" DEFAULT 'scheduled'::"match_status" NOT NULL,
	"home_score" integer,
	"away_score" integer,
	"events" jsonb,
	"stats" jsonb,
	"scheduled_at" timestamp DEFAULT now(),
	"simulated_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "teams" (
	"id" serial PRIMARY KEY,
	"name" text NOT NULL UNIQUE,
	"rating" numeric(4,1) NOT NULL,
	"attack_rating" numeric(4,1) NOT NULL,
	"defense_rating" numeric(4,1) NOT NULL,
	"home_advantage" numeric(4,2) NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY,
	"username" text NOT NULL UNIQUE,
	"email" text NOT NULL UNIQUE,
	"balance" numeric(12,2) DEFAULT '0.00' NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "bets" ADD CONSTRAINT "bets_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "bets" ADD CONSTRAINT "bets_match_id_matches_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id");--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_home_team_id_teams_id_fkey" FOREIGN KEY ("home_team_id") REFERENCES "teams"("id");--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_away_team_id_teams_id_fkey" FOREIGN KEY ("away_team_id") REFERENCES "teams"("id");