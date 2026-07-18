import "server-only";
import type { NextRequest } from "next/server";
import { getAdminAuth } from "@/lib/firebaseAdmin";

export interface VerifiedCaller {
  uid: string;
  email: string | null;
}

export class UnauthorizedError extends Error {
  constructor(message = "Missing or invalid authentication.") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

/**
 * Verifies the `Authorization: Bearer <Firebase ID token>` header
 * against Firebase Auth itself (cryptographic signature + expiry +
 * project audience check — not a decode-and-trust). This is the ONLY
 * source of truth for "who is making this request" anywhere in this
 * file's callers; a client-supplied uid/email in the request BODY is
 * never trusted for authorization decisions, only this verified
 * result is.
 */
export async function verifyRequest(request: NextRequest): Promise<VerifiedCaller> {
  const header = request.headers.get("authorization") ?? request.headers.get("Authorization");
  const token = header?.startsWith("Bearer ") ? header.slice("Bearer ".length).trim() : null;

  if (!token) throw new UnauthorizedError("Missing Authorization header.");

  try {
    const decoded = await getAdminAuth().verifyIdToken(token);
    return { uid: decoded.uid, email: decoded.email ?? null };
  } catch {
    throw new UnauthorizedError("Your session has expired. Please sign in again.");
  }
}
