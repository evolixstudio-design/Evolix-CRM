import { NextResponse } from 'next/server';
import { requireCoFounder } from '@/lib/permissions';
import { prisma } from '@/lib/db/prisma';
import { handleApiError } from '@/lib/errors';
import { lookupQuerySchema, LookupItem } from '@/lib/validation/lookup';

export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  try {
    await requireCoFounder(undefined, request);
    const { kind, search, cursor, clientId, projectId, limit } = lookupQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    const paging = { take: limit + 1, orderBy: { id: 'asc' as const }, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) };
    const name = search ? { contains: search, mode: 'insensitive' as const } : undefined;
    let items: LookupItem[];
    if(kind==='contacts')items=(await prisma.contact.findMany({...paging,where:name?{OR:[{name},{email:name},{phone:name}]}:{},select:{id:true,name:true,email:true}})).map(contact=>({id:contact.id,label:[contact.name,contact.email].filter(Boolean).join(' · '),email:contact.email}));
    else if(kind==='leads')items=(await prisma.lead.findMany({...paging,where:{isArchived:false,...(name?{OR:[{name},{companyName:name},{email:name}]}:{})},select:{id:true,name:true,email:true,companyName:true}})).map(item=>({id:item.id,label:[item.name,item.companyName,item.email].filter(Boolean).join(' · '),email:item.email}));
    else if (kind === 'clients') items = (await prisma.client.findMany({ ...paging, where: { isArchived: false, ...(name ? { OR: [{ name }, { companyName: name }] } : {}) }, select: { id: true, name: true, companyName: true,email:true } })).map(item => ({ id: item.id, label: item.companyName ? `${item.name} · ${item.companyName}` : item.name,email:item.email }));
    else if (kind === 'projects') items = (await prisma.project.findMany({ ...paging, where: { isArchived: false, name, ...(clientId ? { clientId } : {}) }, select: { id: true, name: true, clientId: true } })).map(item => ({ id: item.id, label: item.name, clientId: item.clientId }));
    else if(kind==='invoices')items=(await prisma.invoice.findMany({...paging,where:{isArchived:false,isReversed:false,status:{not:'CANCELLED'},invoiceNumber:name,...(clientId?{clientId}:{}),...(projectId?{projectId}:{})},select:{id:true,invoiceNumber:true,clientId:true,projectId:true}})).map(item=>({id:item.id,label:item.invoiceNumber,clientId:item.clientId,projectId:item.projectId}));
    else if (kind === 'sites') items = (await prisma.site.findMany({ ...paging, where: { isArchived: false, name, ...(clientId ? { clientId } : {}) }, select: { id: true, name: true } })).map(item => ({ id: item.id, label: item.name }));
    else if (kind === 'accounts') items = (await prisma.credentialRegistry.findMany({ ...paging, where: { isArchived: false, accountTitle: name }, select: { id: true, accountTitle: true, providerName: true, loginUsernameOrEmail: true } })).map(item => ({ id: item.id, label: [item.accountTitle, item.providerName, item.loginUsernameOrEmail].filter(Boolean).join(' · ') }));
    else items = (await prisma.user.findMany({ ...paging, where: { isActive: true, name }, select: { id: true, name: true } })).map(item => ({ id: item.id, label: item.name }));
    const hasMore = items.length > limit; items = items.slice(0, limit);
    return NextResponse.json({ success: true, data: { items, nextCursor: hasMore ? items.at(-1)!.id : null } }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) { return handleApiError(error); }
}
