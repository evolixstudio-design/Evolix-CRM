import assert from 'node:assert/strict';
import { crmLeadCreateSchema, crmLeadUpdateSchema } from '../lib/validation/crm';

const created = crmLeadCreateSchema.parse({ email: ' PERSON@Example.com ' });
assert.equal(created.email, 'person@example.com');
assert.equal(created.phone, null);
assert.equal(created.campaignId, undefined);
assert.equal(crmLeadCreateSchema.safeParse({}).success, false);
assert.equal(crmLeadCreateSchema.safeParse({ email: 'invalid', phone: '+919876543210' }).success, false);
assert.equal(crmLeadCreateSchema.safeParse({ phone: '+919876543210' }).success, true);
assert.equal(crmLeadCreateSchema.safeParse({ phone: '12', email: 'person@example.com' }).success, false);
assert.equal(crmLeadUpdateSchema.parse({ email: ' NEW@Example.com ' }).email, 'new@example.com');
assert.equal(crmLeadUpdateSchema.parse({ email: '' }).email, null);
assert.equal(crmLeadUpdateSchema.parse({ phone: '' }).phone, null);
assert.equal(crmLeadUpdateSchema.safeParse({ email: 'not-an-email' }).success, false);
assert.equal(crmLeadUpdateSchema.parse({ priority: 'HIGH' }).companyName, undefined);
assert.equal(crmLeadUpdateSchema.parse({ priority: 'HIGH' }).receivedAmountInr, undefined);
console.log('PASS 13 connected lead validation assertions');
