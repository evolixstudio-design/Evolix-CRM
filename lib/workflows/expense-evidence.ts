import {z} from 'zod';
export const reimbursementStatusSchema=z.enum(['NOT_RECORDED','NOT_APPLICABLE','PENDING','REIMBURSED']);
const schema=z.object({kind:z.literal('EVOLIX_EXPENSE_EVIDENCE_V1'),notes:z.string().max(6000),payerName:z.string().max(200),reimbursementStatus:reimbursementStatusSchema}).strict();
export type ExpenseEvidence=z.infer<typeof schema>;
export function readExpenseEvidence(value?:string|null):ExpenseEvidence{try{return schema.parse(JSON.parse(value||''));}catch{return {kind:'EVOLIX_EXPENSE_EVIDENCE_V1',notes:value||'',payerName:'',reimbursementStatus:'NOT_RECORDED'};}}
export function expenseEvidenceNotes(input:{notes?:string|null;payerName?:string;reimbursementStatus?:z.infer<typeof reimbursementStatusSchema>},previous?:string|null){const existing=readExpenseEvidence(previous);return JSON.stringify(schema.parse({...existing,...(input.notes!==undefined?{notes:input.notes||''}:{}),...(input.payerName!==undefined?{payerName:input.payerName}:{}),...(input.reimbursementStatus!==undefined?{reimbursementStatus:input.reimbursementStatus}:{})}));}
