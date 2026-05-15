import type { Config } from "@netlify/functions";
import { db } from "../../db/index.js";
import { teams } from "../../db/schema.js";
import { eq } from "drizzle-orm";
import { corsHeaders, jsonResponse, errorResponse, toNum } from "../../lib/helpers.js";

function serializeTeam(t: typeof teams.$inferSelect) {
  return {
    ...t,
    rating: toNum(t.rating),
    attackRating: toNum(t.attackRating),
    defenseRating: toNum(t.defenseRating),
    homeAdvantage: toNum(t.homeAdvantage),
  };
}

export default async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/+|\/+$/g, "").split("/");
  const idSegment = parts[2];

  // GET /api/teams/:id
  if (req.method === "GET" && idSegment) {
    const id = parseInt(idSegment, 10);
    if (isNaN(id)) return errorResponse("Invalid team id");
    const [team] = await db.select().from(teams).where(eq(teams.id, id));
    if (!team) return errorResponse("Team not found", 404);
    return jsonResponse(serializeTeam(team));
  }

  // GET /api/teams
  if (req.method === "GET") {
    const all = await db.select().from(teams);
    return jsonResponse(all.map(serializeTeam));
  }

  return errorResponse("Method not allowed", 405);
};

export const config: Config = {
  path: ["/api/teams", "/api/teams/:id"],
};
