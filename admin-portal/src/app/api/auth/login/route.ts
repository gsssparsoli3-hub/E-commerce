import { NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { json, badRequest, serverError, isEmail, unauthorized, tooManyRequests } from "@/lib/api-helpers";
import { signToken, setAuthCookie } from "@/lib/auth";
import { checkRateLimit, clientKey, resetRateLimit } from "@/lib/rate-limit";
import { logAdmin } from "@/lib/audit";

// 10 attempts / 60s per (ip, email) — brute-force guard (mirrors user-portal).
const LOGIN_LIMIT = 10;
const LOGIN_WINDOW_MS = 60_000;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");

    if (!isEmail(email) || !password) return badRequest("Enter a valid email and password");

    // Keyed by ip + email: one window per target account per client.
    const key = `${clientKey(req, "admin-login")}:${email}`;
    const rl = checkRateLimit(key, LOGIN_LIMIT, LOGIN_WINDOW_MS);
    if (!rl.ok) {
      return tooManyRequests("Too many attempts. Please try again in a minute.", rl.retryAfterSec);
    }

    const user = await db.user.findUnique({ where: { email } });
    if (!user || !bcrypt.compareSync(password, user.password)) {
      return unauthorized("Incorrect email or password");
    }
    if (user.status === "BLOCKED") {
      return unauthorized("Your account has been blocked. Contact support.");
    }
    // The admin console authenticates ADMINS only — customers have no business
    // getting a session minted on this origin (they keep their store session).
    if (user.role !== "ADMIN") {
      return unauthorized("Admin access only");
    }

    // Success — reset the window for this key (password proven, not brute force).
    resetRateLimit(key);

    const safeUser = {
      id: user.id, name: user.name, email: user.email,
      phone: user.phone, role: user.role, avatar: user.avatar,
    };
    const token = await signToken({ sub: user.id, role: user.role, ver: user.tokenVersion });
    await setAuthCookie(token);
    // Audit admin sign-ins (fire-and-forget — a logging failure never blocks login)
    void logAdmin(user, "admin.login", "User", user.id, `Admin ${user.email} signed in to the console`);
    return json({ user: safeUser, token }); // token returned for mobile clients
  } catch (error) {
    return serverError(error);
  }
}
