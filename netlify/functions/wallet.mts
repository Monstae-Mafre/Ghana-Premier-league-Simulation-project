import type { Config } from "@netlify/functions";
import { db } from "../../db/index.js";
import { users } from "../../db/schema.js";
import { eq, sql } from "drizzle-orm";
import { corsHeaders, jsonResponse, errorResponse, toNum } from "../../lib/helpers.js";

export default async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  if (req.method !== "POST") return errorResponse("Method not allowed", 405);

  const url = new URL(req.url);
  const action = url.pathname.split("/").pop(); // 'deposit' | 'withdraw'

  const body = await req.json().catch(() => null);
  if (!body?.userId || !body?.amount) {
    return errorResponse("userId and amount are required");
  }

  const userId = parseInt(String(body.userId), 10);
  const amount = parseFloat(String(body.amount));

  if (isNaN(userId) || isNaN(amount) || amount <= 0) {
    return errorResponse("userId must be a valid integer and amount must be a positive number");
  }

  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user) return errorResponse("User not found", 404);

  if (action === "deposit") {
    const [updated] = await db
      .update(users)
      .set({ balance: sql`balance + ${amount.toFixed(2)}` })
      .where(eq(users.id, userId))
      .returning();

    return jsonResponse({
      message: "Deposit successful",
      userId,
      deposited: amount,
      newBalance: toNum(updated.balance),
    });
  }

  if (action === "withdraw") {
    const currentBalance = toNum(user.balance);
    if (currentBalance < amount) {
      return errorResponse(
        `Insufficient funds. Available: $${currentBalance.toFixed(2)}, requested: $${amount.toFixed(2)}`
      );
    }

    const [updated] = await db
      .update(users)
      .set({ balance: sql`balance - ${amount.toFixed(2)}` })
      .where(eq(users.id, userId))
      .returning();

    return jsonResponse({
      message: "Withdrawal successful",
      userId,
      withdrawn: amount,
      newBalance: toNum(updated.balance),
    });
  }

  return errorResponse("Unknown wallet action. Use /api/wallet/deposit or /api/wallet/withdraw", 404);
};

export const config: Config = {
  path: ["/api/wallet/deposit", "/api/wallet/withdraw"],
};
