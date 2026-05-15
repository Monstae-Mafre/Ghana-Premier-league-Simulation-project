// Seeds the database with 5 Ghana Premier League teams and 3 demo users.
// Call POST /api/seed to initialize. Safe to call multiple times — skips existing records.

import type { Config } from "@netlify/functions";
import { db } from "../../db/index.js";
import { teams, users } from "../../db/schema.js";
import { eq } from "drizzle-orm";
import { corsHeaders, jsonResponse } from "../../lib/helpers.js";

const TEAMS = [
  {
    name: "Accra Hearts of Oak",
    rating: "8.5",
    attackRating: "8.0",
    defenseRating: "8.5",
    homeAdvantage: "1.25",
  },
  {
    name: "Kumasi Asante Kotoko",
    rating: "8.3",
    attackRating: "8.5",
    defenseRating: "7.8",
    homeAdvantage: "1.28",
  },
  {
    name: "Medeama SC",
    rating: "7.2",
    attackRating: "7.5",
    defenseRating: "7.0",
    homeAdvantage: "1.18",
  },
  {
    name: "Aduana Stars",
    rating: "7.0",
    attackRating: "6.8",
    defenseRating: "7.2",
    homeAdvantage: "1.20",
  },
  {
    name: "Legon Cities FC",
    rating: "6.5",
    attackRating: "6.5",
    defenseRating: "6.5",
    homeAdvantage: "1.12",
  },
];

const USERS = [
  { username: "kwame_bets", email: "kwame@example.com" },
  { username: "akosua_fan", email: "akosua@example.com" },
  { username: "kofi_punter", email: "kofi@example.com" },
];

export default async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405, headers: corsHeaders });
  }

  const insertedTeams: string[] = [];
  const insertedUsers: string[] = [];

  for (const team of TEAMS) {
    const existing = await db.select().from(teams).where(eq(teams.name, team.name));
    if (existing.length === 0) {
      await db.insert(teams).values(team);
      insertedTeams.push(team.name);
    }
  }

  for (const user of USERS) {
    const existing = await db.select().from(users).where(eq(users.email, user.email));
    if (existing.length === 0) {
      await db.insert(users).values({ ...user, balance: "500.00" });
      insertedUsers.push(user.username);
    }
  }

  return jsonResponse({
    message: "Seed complete",
    teamsInserted: insertedTeams,
    usersInserted: insertedUsers,
    note: "Users start with $500 balance. Use /api/teams and /api/users to view seeded data.",
  });
};

export const config: Config = {
  path: "/api/seed",
};
