import {
  pgTable,
  serial,
  text,
  timestamp,
  integer,
  numeric,
  jsonb,
  pgEnum,
} from "drizzle-orm/pg-core";

export const matchStatusEnum = pgEnum("match_status", [
  "scheduled",
  "live",
  "finished",
]);

export const betTypeEnum = pgEnum("bet_type", [
  "home_win",
  "away_win",
  "draw",
  "over_2_5",
  "under_2_5",
]);

export const betStatusEnum = pgEnum("bet_status", [
  "pending",
  "won",
  "lost",
  "cashed_out",
]);

export const users = pgTable("users", {
  id: serial().primaryKey(),
  username: text().notNull().unique(),
  email: text().notNull().unique(),
  balance: numeric("balance", { precision: 12, scale: 2 }).notNull().default("0.00"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const teams = pgTable("teams", {
  id: serial().primaryKey(),
  name: text().notNull().unique(),
  rating: numeric("rating", { precision: 4, scale: 1 }).notNull(),
  attackRating: numeric("attack_rating", { precision: 4, scale: 1 }).notNull(),
  defenseRating: numeric("defense_rating", { precision: 4, scale: 1 }).notNull(),
  homeAdvantage: numeric("home_advantage", { precision: 4, scale: 2 }).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const matches = pgTable("matches", {
  id: serial().primaryKey(),
  homeTeamId: integer("home_team_id")
    .notNull()
    .references(() => teams.id),
  awayTeamId: integer("away_team_id")
    .notNull()
    .references(() => teams.id),
  status: matchStatusEnum("status").notNull().default("scheduled"),
  homeScore: integer("home_score"),
  awayScore: integer("away_score"),
  events: jsonb("events"),
  stats: jsonb("stats"),
  scheduledAt: timestamp("scheduled_at").defaultNow(),
  simulatedAt: timestamp("simulated_at"),
});

export const bets = pgTable("bets", {
  id: serial().primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id),
  matchId: integer("match_id")
    .notNull()
    .references(() => matches.id),
  betType: betTypeEnum("bet_type").notNull(),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
  odds: numeric("odds", { precision: 6, scale: 2 }).notNull(),
  status: betStatusEnum("status").notNull().default("pending"),
  potentialWin: numeric("potential_win", { precision: 12, scale: 2 }).notNull(),
  settledAt: timestamp("settled_at"),
  createdAt: timestamp("created_at").defaultNow(),
});
