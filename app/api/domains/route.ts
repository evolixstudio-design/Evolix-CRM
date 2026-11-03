import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { handleApiError, AppError } from "@/lib/errors";
import {
  listDomainRecords,
  createDomainRecord,
} from "@/lib/services/site.service";
import {
  domainQuerySchema,
  domainRecordCreateSchema,
} from "@/lib/validation/site";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const user = await getCurrentUser(req);
    if (!user) {
      throw AppError.unauthorized("Authentication required");
    }

    const { searchParams } = new URL(req.url);
    const rawQuery: Record<string, any> = {};
    searchParams.forEach((val, key) => {
      rawQuery[key] = val;
    });

    const parsedQuery = domainQuerySchema.safeParse(rawQuery);
    if (!parsedQuery.success) {
      throw AppError.unprocessableEntity(
        "Invalid query parameters",
        parsedQuery.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const result = await listDomainRecords(user, parsedQuery.data);

    return NextResponse.json({
      success: true,
      data: result.data,
      pagination: result.pagination,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser(req);
    if (!user) {
      throw AppError.unauthorized("Authentication required");
    }

    const body = await req.json();
    const validation = domainRecordCreateSchema.safeParse(body);

    if (!validation.success) {
      throw AppError.unprocessableEntity(
        "Validation error: Invalid domain parameters",
        validation.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const domain = await createDomainRecord(user, validation.data);

    return NextResponse.json(
      {
        success: true,
        data: domain,
        message: "Domain registered successfully.",
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
