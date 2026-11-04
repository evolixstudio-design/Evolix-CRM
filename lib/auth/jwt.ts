import { SignJWT, jwtVerify } from "jose";

let cachedSecretKey: Uint8Array | null = null;

const getSecretKey = () => {
  if (cachedSecretKey) return cachedSecretKey;
  const secret = process.env.AUTH_SECRET || process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("CRITICAL SECURITY ERROR: AUTH_SECRET or SESSION_SECRET must be set to a secret of at least 32 characters in all environments.");
  }
  cachedSecretKey = new TextEncoder().encode(secret);
  return cachedSecretKey;
};

import { UserRole } from "@/types";

export interface SessionPayload {
  userId: string;
  email: string;
  role: UserRole;
  name: string;
}

export async function signSessionToken(payload: SessionPayload): Promise<string> {
  const secretKey = getSecretKey();
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(secretKey);
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const secretKey = getSecretKey();
    const { payload } = await jwtVerify(token, secretKey);
    return payload as unknown as SessionPayload;
  } catch (error) {
    return null;
  }
}
