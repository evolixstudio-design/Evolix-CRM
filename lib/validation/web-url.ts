import {z} from 'zod';

/** Browser links are not server fetch permission; health checks still require the separate SSRF guard. */
export const webUrlSchema=z.string().trim().max(2000).url().refine(value=>{
  const url=new URL(value);
  return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password;
},'Use an HTTP or HTTPS address without embedded credentials.');
