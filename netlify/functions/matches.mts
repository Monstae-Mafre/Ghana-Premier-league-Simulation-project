import type { Config } from "@netlify/functions";
import { db } from "../../db/index.js";
import { matches, teams, bets, users } from "../../db/schema.js";
import { eq, sql } from "drizzle-orm";
import { simulateMatch, calculateOdds, resolveBet } from "../../lib/simulation.js";
import { corsHeaders, jsonResponse, errorResponse, toNum } from "../../lib/helpers.js";
import type { TeamData } from "../../lib/simulation.js";

function rowToTeamData(t: typeof teams.$inferSelect): TeamData {
  return {
    id: t.id,
    name: t.name,
    rating: toNum(t.rating),
    attackRating: toNum(t.attackRating),
    defenseRating: toNum(t.defenseRating),
    homeAdvantage: toNum(t.homeAdvantage),
  };
}

function serializeMatch(m: typeof matches.$inferSelect) {
  return {
    ...m,
    homeScore: m.homeScore ?? null,
    awayScore: m.awayScore ?? null,
  };
}

export default async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/+|\/+$/g, "").split("/");
  // Possible: ['api','matches'] | ['api','matches',':id'] | ['api','matches',':id','simulate'] | ['api','matches',':id','odds']
  const idSegment = parts[2];
  const subAction = parts[3]; // 'simulate' | 'odds'

  // POST /api/matches/:id/simulate
  if (req.method === "POST" && idSegment && subAction === "simulate") {
    const matchId = parseInt(idSegment, 10);
    if (isNaN(matchId)) return errorResponse("Invalid match id");

    const [match] = await db.select().from(matches).where(eq(matches.id, matchId));
    if (!match) return errorResponse("Match not found", 404);
    if (match.status === "finished") return errorResponse("Match already simulated");

    const [homeTeamRow] = await db.select().from(teams).where(eq(teams.id, match.homeTeamId));
    const [awayTeamRow] = await db.select().from(teams).where(eq(teams.id, match.awayTeamId));
    if (!homeTeamRow || !awayTeamRow) return errorResponse("Teams not found", 404);

    const homeTeam = rowToTeamData(homeTeamRow);
    const awayTeam = rowToTeamData(awayTeamRow);
    const result = simulateMatch(homeTeam, awayTeam);

    // Update match with simulation result
    const [updatedMatch] = await db
      .update(matches)
      .set({
        status: "finished",
        homeScore: result.homeScore,
        awayScore: result.awayScore,
        events: result.events,
        stats: result.stats,
        simulatedAt: new Date(),
      })
      .where(eq(matches.id, matchId))
      .returning();

    // Settle all pending bets on this match
    const pendingBets = await db
      .select()
      .from(bets)
      .where(eq(bets.matchId, matchId));

    for (const bet of pendingBets) {
      if (bet.status !== "pending") continue;
      const won = resolveBet(bet.betType, result.homeScore, result.awayScore);
      await db
        .update(bets)
        .set({ status: won ? "won" : "lost", settledAt: new Date() })
        .where(eq(bets.id, bet.id));

      // Credit winnings to winner
      if (won) {
        await db
          .update(users)
          .set({ balance: sql`balance + ${bet.potentialWin}` })
          .where(eq(users.id, bet.userId));
      }
    }

    const settledCount = pendingBets.filter((b) => b.status === "pending").length;

    return jsonResponse({
      match: serializeMatch(updatedMatch),
      simulation: result,
      betsSettled: settledCount,
    });
  }

  // GET /api/matches/:id/odds
  if (req.method === "GET" && idSegment && subAction === "odds") {
    const matchId = parseInt(idSegment, 10);
    if (isNaN(matchId)) return errorResponse("Invalid match id");

    const [match] = await db.select().from(matches).where(eq(matches.id, matchId));
    if (!match) return errorResponse("Match not found", 404);
    if (match.status === "finished") return errorResponse("Match already finished, odds unavailable");

    const [homeTeamRow] = await db.select().from(teams).where(eq(teams.id, match.homeTeamId));
    const [awayTeamRow] = await db.select().from(teams).where(eq(teams.id, match.awayTeamId));
    if (!homeTeamRow || !awayTeamRow) return errorResponse("Teams not found", 404);

    const odds = calculateOdds(rowToTeamData(homeTeamRow), rowToTeamData(awayTeamRow));
    return jsonResponse({ matchId, homeTeam: homeTeamRow.name, awayTeam: awayTeamRow.name, odds });
  }

  // GET /api/matches/:id
  if (req.method === "GET" && idSegment && !subAction) {
    const matchId = parseInt(idSegment, 10);
    if (isNaN(matchId)) return errorResponse("Invalid match id");

    const [match] = await db.select().from(matches).where(eq(matches.id, matchId));
    if (!match) return errorResponse("Match not found", 404);
    return jsonResponse(serializeMatch(match));
  }

  // GET /api/matches
  if (req.method === "GET") {
    const all = await db.select().from(matches);
    return jsonResponse(all.map(serializeMatch));
  }

  // POST /api/matches – create a new match
  if (req.method === "POST" && !idSegment) {
    const body = await req.json().catch(() => null);
    if (!body?.homeTeamId || !body?.awayTeamId) {
      return errorResponse("homeTeamId and awayTeamId are required");
    }

    const homeId = parseInt(String(body.homeTeamId), 10);
    const awayId = parseInt(String(body.awayTeamId), 10);
    if (isNaN(homeId) || isNaN(awayId)) return errorResponse("Invalid team ids");
    if (homeId === awayId) return errorResponse("A team cannot play against itself");

    const homeExists = await db.select().from(teams).where(eq(teams.id, homeId));
    const awayExists = await db.select().from(teams).where(eq(teams.id, awayId));
    if (!homeExists.length || !awayExists.length) {
      return errorResponse("One or both teams not found", 404);
    }

    const [match] = await db
      .insert(matches)
      .values({ homeTeamId: homeId, awayTeamId: awayId })
      .returning();

    return jsonResponse(serializeMatch(match), 201);
  }

  return errorResponse("Method not allowed", 405);
};

export const config: Config = {
  path: [
    "/api/matches",
    "/api/matches/:id",
    "/api/matches/:id/simulate",
    "/api/matches/:id/odds",
  ],
};
