/** Keep callback navigation on this application's origin, including backslash normalization. */
export function safeLoginRedirect(callback:string|null,origin:string){
 if(!callback?.startsWith('/'))return '/dashboard';
 try{const target=new URL(callback,origin);if(target.origin===origin)return target.pathname+target.search+target.hash}catch{}
 return '/dashboard';
}
