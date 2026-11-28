import type {Alert,Session,Snapshot,Telemetry} from '@simon/contracts';
export class ApiError extends Error { constructor(public status:number){super(`HTTP ${status}`)} }
export function createApi(base:string,token?:string){
 async function request<T>(path:string,init:RequestInit={}):Promise<T>{
   const response=await fetch(`${base}/api/v1${path}`,{...init,headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},cache:'no-store'});
   if(!response.ok) throw new ApiError(response.status);
   return response.json() as Promise<T>;
 }
 return {login:(email:string,password:string)=>request<Session>('/auth/login',{method:'POST',body:JSON.stringify({email,password})}),snapshot:()=>request<Snapshot>('/fleet/snapshot'),history:(id:string,opts:{from?:string;to?:string;limit?:number}={})=>{const q=new URLSearchParams();if(opts.from)q.set('from',opts.from);if(opts.to)q.set('to',opts.to);if(opts.limit)q.set('limit',String(opts.limit));const qs=q.toString();return request<Telemetry[]>(`/vehicles/${encodeURIComponent(id)}/telemetry${qs?`?${qs}`:''}`)},alerts:()=>request<Alert[]>('/alerts')};
}
