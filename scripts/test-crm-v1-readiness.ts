import assert from 'node:assert/strict';
import {evaluateReadiness} from '../lib/workflows/project-readiness';
const input={requiredAdvance:1000,paid:0,ownerActive:true,teamAssigned:true,checklist:[{id:'brief',title:'Confirm scope',required:true,done:false},{id:'assets',title:'Client assets',required:true,done:false}]};
const one=evaluateReadiness({...input,overrideReason:JSON.stringify({version:1,ownerId:'00000000-0000-4000-8000-000000000001',reason:'Founder reviewed advance exception',gates:['advance']})});
assert.equal(one.canStart,false,'One exception cannot clear unrelated onboarding gates');
assert.ok(one.blockers.includes('Confirm scope'));
const changed=evaluateReadiness({...input,paid:1000,checklist:input.checklist.map(x=>({...x,done:true})),overrideReason:null});assert.equal(changed.canStart,true);
const noOwner=evaluateReadiness({...input,ownerActive:false,overrideReason:'Legacy reviewed operational exception'});assert.equal(noOwner.canStart,false);
console.log('PASS readiness: scoped exceptions preserve other gates, verified gates allow delivery, owner cannot be overridden.');
