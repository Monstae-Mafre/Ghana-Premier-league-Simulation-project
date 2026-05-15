import type { Config } from "@netlify/functions";
import { db } from "../../db/index.js";
import { users } from "../../db/schema.js";
import { eq } from "drizzle-orm";
import { corsHeaders, jsonResponse, errorResponse, toNum } from "../../lib/helpers.js";

export default async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/+|\/+$/g, "").split("/");
  // parts: ['api', 'users'] or ['api', 'users', ':id']
  const idSegment = parts[2];

  // GET /api/users/:id
  if (req.method === "GET" && idSegment) {
    const id = parseInt(idSegment, 10);
    if (isNaN(id)) return errorResponse("Invalid user id");
    const [user] = await db.select().from(users).where(eq(users.id, id));
    if (!user) return errorResponse("User not found", 404);
    return jsonResponse({ ...user, balance: toNum(user.balance) });
  }

  // GET /api/users
  if (req.method === "GET") {
    const all = await db.select().from(users);
    return jsonResponse(all.map((u) => ({ ...u, balance: toNum(u.balance) })));
  }

  // POST /api/users – create a new user with a starting balance of $100
  if (req.method === "POST") {
    const body = await req.json().catch(() => null);
    if (!body?.username || !body?.email) {
      return errorResponse("username and email are required");
    }

    const existing = await db
      .select()
      .from(users)
      .where(eq(users.email, body.email));
    if (existing.length > 0) return errorResponse("Email already registered", 409);

    const [user] = await db
      .insert(users)
      .values({
        username: String(body.username).trim(),
        email: String(body.email).trim().toLowerCase(),
        balance: "100.00",
      })
      .returning();

    return jsonResponse({ ...user, balance: toNum(user.balance) }, 201);
  }

  return errorResponse("Method not allowed", 405);
};

export const config: Config = {
  path: ["/api/users", "/api/users/:id"],
};
