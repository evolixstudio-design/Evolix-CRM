import assert from 'node:assert/strict';
import { evaluateReadiness, projectChecklist } from '../lib/workflows/project-readiness';
const checklist=projectChecklist('WEBSITE');
assert.equal(evaluateReadiness({requiredAdvance:'500.01',paid:'500',checklist,ownerActive:true,teamAssigned:true}).remainingAdvance,'0.01');
assert.equal(evaluateReadiness({requiredAdvance:0,paid:0,checklist,ownerActive:true,teamAssigned:true}).canStart,false);
assert.equal(evaluateReadiness({requiredAdvance:500,paid:0,checklist,ownerActive:true,teamAssigned:true,overrideReason:'Founder approved exception'}).canStart,true);
assert.equal(evaluateReadiness({requiredAdvance:500,paid:0,checklist,ownerActive:false,teamAssigned:true,overrideReason:'Founder approved exception'}).canStart,false);
assert.equal(evaluateReadiness({requiredAdvance:500,paid:500,checklist:checklist.map(item=>({...item,done:true})),ownerActive:true,teamAssigned:true}).canStart,true);
console.log('PASS 5 project readiness and Decimal boundary assertions');
