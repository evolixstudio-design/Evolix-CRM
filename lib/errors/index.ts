import { NextResponse } from "next/server";
import { ZodError } from "zod";

export type HttpStatusCode = 400 | 401 | 403 | 404 | 409 | 422 | 500 | 503;

export type ErrorCode =
  | "BAD_REQUEST"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "VALIDATION_ERROR"
  | "SERVICE_UNAVAILABLE"
  | "INTERNAL_SERVER_ERROR";

export class AppError extends Error {
  public readonly statusCode: HttpStatusCode;
  public readonly code: ErrorCode;
  public readonly fields?: Record<string, string[]>;

  constructor(
    message: string,
    statusCode: HttpStatusCode = 500,
    code: ErrorCode = "INTERNAL_SERVER_ERROR",
    fields?: Record<string, string[]>
  ) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.fields = fields;
    Object.setPrototypeOf(this, new.target.prototype);
  }

  static badRequest(message = "Invalid request"): AppError {
    return new AppError(message, 400, "BAD_REQUEST");
  }

  static unauthorized(message = "Authentication required"): AppError {
    return new AppError(message, 401, "UNAUTHORIZED");
  }

  static forbidden(message = "You do not have permission to perform this action."): AppError {
    return new AppError(message, 403, "FORBIDDEN");
  }

  static notFound(message = "Requested resource not found"): AppError {
    return new AppError(message, 404, "NOT_FOUND");
  }

  static conflict(message = "Resource state conflict"): AppError {
    return new AppError(message, 409, "CONFLICT");
  }

  static unprocessableEntity(message = "Invalid input data", fields?: Record<string, string[]>): AppError {
    return new AppError(message, 422, "VALIDATION_ERROR", fields);
  }

  static internal(message = "An unexpected error occurred"): AppError {
    return new AppError(message, 500, "INTERNAL_SERVER_ERROR");
  }

  static serviceUnavailable(message = "The service is temporarily unavailable."): AppError {
    return new AppError(message, 503, "SERVICE_UNAVAILABLE");
  }
}

export function handleApiError(error: unknown): NextResponse {
  if (error instanceof ZodError) {
    return NextResponse.json({
      success: false,
      error: { code: "VALIDATION_ERROR", message: "Invalid request data.", fields: error.flatten().fieldErrors },
    }, { status: 422 });
  }
  if (error instanceof AppError) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: error.code,
          message: error.message,
          ...(error.fields ? { fields: error.fields } : {}),
        },
      },
      { status: error.statusCode }
    );
  }

  // Handle known Prisma errors cleanly without exposing raw queries or stack traces
  const prismaErr = error as { code?: string; meta?: Record<string, unknown>; message?: string };
  if (["P1001", "P1002", "P2024"].includes(prismaErr?.code || "") ||
      (error instanceof Error && error.name === "PrismaClientInitializationError")) {
    return NextResponse.json({ success: false, error: {
      code: "SERVICE_UNAVAILABLE", message: "The database is temporarily unavailable. Try again shortly.",
    } }, { status: 503, headers: { "Retry-After": "5" } });
  }
  if (prismaErr && typeof prismaErr.code === "string") {
    if (prismaErr.code === "P2002") {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "CONFLICT",
            message: "A record with these unique details already exists.",
          },
        },
        { status: 409 }
      );
    }
    if (prismaErr.code === "P2003") {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "BAD_REQUEST",
            message: "A referenced record (client, project, site, or user) does not exist.",
          },
        },
        { status: 400 }
      );
    }
    if (prismaErr.code === "P2034") {
      return NextResponse.json({
        success: false,
        error: { code: "CONFLICT", message: "Another request changed this record. Refresh and try again." },
      }, { status: 409 });
    }
    if (prismaErr.code === "P2025") {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "NOT_FOUND",
            message: "The requested record could not be found.",
          },
        },
        { status: 404 }
      );
    }
  }

  // Catch database / Prisma or unknown unexpected errors
  // Do NOT expose raw database queries, stack traces, or internal error objects to users
  console.error("Unhandled Server Error", {
    name: error instanceof Error ? error.name : "UnknownError",
    code: prismaErr?.code,
  });

  return NextResponse.json(
    {
      success: false,
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "An internal error occurred. Please try again later.",
      },
    },
    { status: 500 }
  );
}
