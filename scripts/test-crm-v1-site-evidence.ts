import assert from 'node:assert/strict';
import {readDomainEvidence,saveDomainEvidence} from '../lib/workflows/site-evidence';
const legacy=readDomainEvidence('Existing registrar note');assert.equal(legacy.notes,'Existing registrar note');assert.equal(legacy.autoRenew,'UNKNOWN');
const recorded={...legacy,autoRenew:'ENABLED' as const,source:'Registrar dashboard reviewed by fictional owner',verifiedAt:'2026-12-03',renewalOwner:'Fictional owner'};
assert.deepEqual(readDomainEvidence(saveDomainEvidence(recorded)),recorded);
assert.throws(()=>saveDomainEvidence({...recorded,verifiedAt:'2026-02-30'}));
console.log('PASS domain evidence: unknown remains unknown, verification round-trip, legacy notes retained, invalid date rejected.');
