import { NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { json, badRequest, serverError, isEmail, tooManyRequests } from "@/lib/api-helpers";
import { signToken, setAuthCookie } from "@/lib/auth";
import { checkRateLimit, clientKey } from "@/lib/rate-limit";

// 5 sign-ups / hour per IP — account-farming guard.
const REGISTER_LIMIT = 5;
const REGISTER_WINDOW_MS = 60 * 60_000;

export async function POST(req: NextRequest) {
  try {
    const rl = checkRateLimit(clientKey(req, "register"), REGISTER_LIMIT, REGISTER_WINDOW_MS);
    if (!rl.ok) {
      return tooManyRequests("Too many sign-ups from this network. Please try again later.", rl.retryAfterSec);
    }

    const body = await req.json().catch(() => ({}));
    const name = String(body.name ?? "").trim();
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    const phone = body.phone ? String(body.phone).trim() : null;

    if (name.length < 2 || name.length > 100) return badRequest("Please enter your full name");
    if (!isEmail(email) || email.length > 254) return badRequest("Please enter a valid email address");
    if (password.length < 6) return badRequest("Password must be at least 6 characters");
    if (password.length > 128) return badRequest("Password must be at most 128 characters");
    if (phone && phone.length > 20) return badRequest("Enter a valid phone number");

    const existing = await db.user.findUnique({ where: { email } });
    if (existing) return badRequest("An account with this email already exists. Try signing in.");

    const user = await db.user.create({
      data: { name, email, password: bcrypt.hashSync(password, 10), phone },
    });

    const safeUser = {
      id: user.id, name: user.name, email: user.email,
      phone: user.phone, role: user.role, avatar: user.avatar,
    };
    const token = await signToken({ sub: user.id, role: user.role, ver: user.tokenVersion });
    await setAuthCookie(token);
    return json({ user: safeUser, token });
  } catch (error) {
    return serverError(error);
  }
}
