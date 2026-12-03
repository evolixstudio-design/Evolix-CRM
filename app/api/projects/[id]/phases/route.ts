import { NextResponse } from "next/server";
import { requireAuth,requireCoFounder } from "@/lib/permissions";
import { getProjectById,createProjectPhase } from "@/lib/services/project.service";
import { projectPhaseCreateSchema } from "@/lib/validation/project";
import { handleApiError, AppError } from "@/lib/errors";

export const dynamic = "force-dynamic";
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){
  try{const actor=await requireAuth(undefined,request);const project=await getProjectById(actor,(await params).id);return NextResponse.json({success:true,data:(project.phases||[]).map(phase=>({id:phase.id,name:phase.name}))},{headers:{'Cache-Control':'private, no-store'}});}catch(error){return handleApiError(error);}
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireCoFounder();
    const body = await req.json();

    const validation = projectPhaseCreateSchema.safeParse(body);
    if (!validation.success) {
      throw AppError.unprocessableEntity(
        "Invalid phase payload",
        validation.error.flatten().fieldErrors as Record<string, string[]>
      );
    }

    const updatedProject = await createProjectPhase(user, (await params).id, validation.data);

    return NextResponse.json(
      {
        success: true,
        data: updatedProject,
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
