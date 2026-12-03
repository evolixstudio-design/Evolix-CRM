import assert from 'node:assert/strict';
import {prisma} from '../lib/db/prisma';
export async function assertLocalPacketDatabase(){
 assert.equal(process.env.APP_ENV,'staging');assert.notEqual(process.env.NODE_ENV,'production');
 const url=new URL(process.env.DATABASE_URL!);assert.equal(url.hostname,'127.0.0.1');assert.equal(url.port,'65439');
 assert.ok(['/evolix_packet_test','/evolix_packet_payroll_test'].includes(url.pathname));
 assert.equal(await prisma.user.count({where:{NOT:{email:{endsWith:'@example.invalid',mode:'insensitive'}}}}),0,'Refuse non-synthetic users');
}
