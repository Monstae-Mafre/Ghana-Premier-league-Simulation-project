import type { Config } from "@netlify/functions";
import { db } from "../../db/index.js";
import { bets, matches, users, teams } from "../../db/schema.js";
import { eq, and, sql } from "drizzle-orm";
import { calculateOdds } from "../../lib/simulation.js";
import { corsHeaders, jsonResponse, errorResponse, toNum } from "../../lib/helpers.js";
import type { TeamData } from "../../lib/simulation.js";

const VALID_BET_TYPES = ["home_win", "away_win", "draw", "over_2_5", "under_2_5"] as const;
type BetType = (typeof VALID_BET_TYPES)[number];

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

function serializeBet(b: typeof bets.$inferSelect) {
  return {
    ...b,
    amount: toNum(b.amount),
    odds: toNum(b.odds),
    potentialWin: toNum(b.potentialWin),
  };
}

export default async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/+|\/+$/g, "").split("/");
  const idSegment = parts[2];
  const subAction = parts[3]; // 'cashout'

  // POST /api/bets/:id/cashout
  if (req.method === "POST" && idSegment && subAction === "cashout") {
    const betId = parseInt(idSegment, 10);
    if (isNaN(betId)) return errorResponse("Invalid bet id");

    const [bet] = await db.select().from(bets).where(eq(bets.id, betId));
    if (!bet) return errorResponse("Bet not found", 404);
    if (bet.status !== "pending") {
      return errorResponse(`Cannot cash out a bet with status '${bet.status}'`);
    }

    // Verify match is not yet finished
    const [match] = await db.select().from(matches).where(eq(matches.id, bet.matchId));
    if (match?.status === "finished") {
      return errorResponse("Match already finished – bet will be settled automatically");
    }

    // Cash-out returns 75% of potential winnings
    const cashoutAmount = parseFloat((toNum(bet.potentialWin) * 0.75).toFixed(2));

    await db
      .update(bets)
      .set({ status: "cashed_out", settledAt: new Date() })
      .where(eq(bets.id, betId));

    await db
      .update(users)
      .set({ balance: sql`balance + ${cashoutAmount.toFixed(2)}` })
      .where(eq(users.id, bet.userId));

    const [updatedUser] = await db.select().from(users).where(eq(users.id, bet.userId));

    return jsonResponse({
      message: "Bet cashed out successfully",
      betId,
      cashoutAmount,
      newBalance: toNum(updatedUser.balance),
    });
  }

  // GET /api/bets – list bets, optionally filtered by ?userId=X or ?matchId=Y
  if (req.method === "GET" && !idSegment) {
    const userId = url.searchParams.get("userId");
    const matchId = url.searchParams.get("matchId");

    let query = db.select().from(bets);
    const conditions = [];
    if (userId) conditions.push(eq(bets.userId, parseInt(userId, 10)));
    if (matchId) conditions.push(eq(bets.matchId, parseInt(matchId, 10)));

    const results =
      conditions.length > 0
        ? await query.where(and(...conditions))
        : await query;

    return jsonResponse(results.map(serializeBet));
  }

  // GET /api/bets/:id
  if (req.method === "GET" && idSegment && !subAction) {
    const betId = parseInt(idSegment, 10);
    if (isNaN(betId)) return errorResponse("Invalid bet id");
    const [bet] = await db.select().from(bets).where(eq(bets.id, betId));
    if (!bet) return errorResponse("Bet not found", 404);
    return jsonResponse(serializeBet(bet));
  }

  // POST /api/bets – place a new bet
  if (req.method === "POST" && !idSegment) {
    const body = await req.json().catch(() => null);
    if (!body?.userId || !body?.matchId || !body?.betType || !body?.amount) {
      return errorResponse("userId, matchId, betType, and amount are required");
    }

    const userId = parseInt(String(body.userId), 10);
    const matchId = parseInt(String(body.matchId), 10);
    const betType = String(body.betType) as BetType;
    const amount = parseFloat(String(body.amount));

    if (isNaN(userId) || isNaN(matchId) || isNaN(amount) || amount <= 0) {
      return errorResponse("Invalid userId, matchId, or amount");
    }
    if (!VALID_BET_TYPES.includes(betType)) {
      return errorResponse(
        `Invalid betType. Must be one of: ${VALID_BET_TYPES.join(", ")}`
      );
    }

    const [user] = await db.select().from(users).where(eq(users.id, userId));
    if (!user) return errorResponse("User not found", 404);
    if (toNum(user.balance) < amount) {
      return errorResponse(
        `Insufficient balance. Available: $${toNum(user.balance).toFixed(2)}, required: $${amount.toFixed(2)}`
      );
    }

    const [match] = await db.select().from(matches).where(eq(matches.id, matchId));
    if (!match) return errorResponse("Match not found", 404);
    if (match.status !== "scheduled") {
      return errorResponse("Bets can only be placed on scheduled matches");
    }

    const [homeTeamRow] = await db.select().from(teams).where(eq(teams.id, match.homeTeamId));
    const [awayTeamRow] = await db.select().from(teams).where(eq(teams.id, match.awayTeamId));
    if (!homeTeamRow || !awayTeamRow) return errorResponse("Teams not found", 404);

    const odds = calculateOdds(rowToTeamData(homeTeamRow), rowToTeamData(awayTeamRow));

    // Map betType to odds key
    const oddsMap: Record<BetType, number> = {
      home_win: odds.homeWin,
      away_win: odds.awayWin,
      draw: odds.draw,
      over_2_5: odds.over25,
      under_2_5: odds.under25,
    };
    const selectedOdds = oddsMap[betType];
    const potentialWin = parseFloat((amount * selectedOdds).toFixed(2));

    // Deduct stake from user balance
    await db
      .update(users)
      .set({ balance: sql`balance - ${amount.toFixed(2)}` })
      .where(eq(users.id, userId));

    const [newBet] = await db
      .insert(bets)
      .values({
        userId,
        matchId,
        betType,
        amount: amount.toFixed(2),
        odds: selectedOdds.toFixed(2),
        potentialWin: potentialWin.toFixed(2),
      })
      .returning();

    const [updatedUser] = await db.select().from(users).where(eq(users.id, userId));

    return jsonResponse(
      {
        bet: serializeBet(newBet),
        newBalance: toNum(updatedUser.balance),
      },
      201
    );
  }

  return errorResponse("Method not allowed", 405);
};

export const config: Config = {
  path: [
    "/api/bets",
    "/api/bets/:id",
    "/api/bets/:id/cashout",
  ],
};
