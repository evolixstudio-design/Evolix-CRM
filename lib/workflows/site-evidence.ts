import {z} from 'zod';
import {crmCalendarDateSchema} from '@/lib/validation/crm-import';
const schema=z.object({kind:z.literal('EVOLIX_DOMAIN_EVIDENCE_V1'),notes:z.string().max(6000),autoRenew:z.enum(['UNKNOWN','ENABLED','DISABLED']),renewalOwner:z.string().max(200),source:z.string().max(1000),verifiedAt:crmCalendarDateSchema.or(z.literal(''))}).strict();
export type DomainEvidence=z.infer<typeof schema>;
/** Versioned metadata uses the existing notes field; legacy free text is retained without claiming verification. */
export function readDomainEvidence(value?:string|null):DomainEvidence{
 try{return schema.parse(JSON.parse(value||''));}catch{return {kind:'EVOLIX_DOMAIN_EVIDENCE_V1',notes:value||'',autoRenew:'UNKNOWN',renewalOwner:'',source:'',verifiedAt:''};}
}
export function saveDomainEvidence(value:DomainEvidence){return JSON.stringify(schema.parse(value));}
