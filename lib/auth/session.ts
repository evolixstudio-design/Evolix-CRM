import { cookies } from "next/headers";
import { cache } from "react";
import { AuthUser } from "@/types";
import { verifySessionToken } from "./jwt";
import { prisma } from "@/lib/db/prisma";

export const SESSION_COOKIE_NAME = "evolix_session";

async function readCurrentUser(req?: Request): Promise<AuthUser | null> {
  try {
    let sessionToken: string | undefined;

    if (req && req.headers) {
      const cookieHeader = req.headers.get("cookie") || "";
      const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE_NAME}=([^;]*)`));
      if (match) {
        sessionToken = decodeURIComponent(match[1]);
      }
    }

    if (!sessionToken) {
      try {
        const cookieStore = await cookies();
        sessionToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
      } catch {
        // Outside Next.js request context
      }
    }

    if (!sessionToken) {
      return null;
    }

    const payload = await verifySessionToken(sessionToken);
    if (!payload || !payload.userId) {
      return null;
    }

    // Fetch user from DB to ensure status isActive and latest role
    const dbUser = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        avatarUrl: true,
        isActive: true,
      },
    });

    if (!dbUser || !dbUser.isActive) {
      return null;
    }

    return {
      id: dbUser.id,
      name: dbUser.name,
      email: dbUser.email,
      role: dbUser.role,
      avatarUrl: dbUser.avatarUrl,
      isActive: dbUser.isActive,
    };
  } catch (error) {
    console.error("Error reading current user session:", error);
    return null;
  }
}

// React invalidates this memoization for every server render; explicit API requests remain fresh.
const currentRenderUser = cache(() => readCurrentUser());
export function getCurrentUser(req?: Request): Promise<AuthUser | null> {
  return req ? readCurrentUser(req) : currentRenderUser();
}
