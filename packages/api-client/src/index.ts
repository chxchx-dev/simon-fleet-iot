import type {Alert,Session,SimulationResult,Snapshot,Telemetry} from '@simon/contracts';
/** Non-2xx response. `code` is the `status` or `error` field of a JSON error body, when present (e.g. 409 'accident-already-active'). */
export class ApiError extends Error { constructor(public status:number,public code?:string){super(`HTTP ${status}`)} }
async function errorCode(response:Response):Promise<string|undefined>{
 try{const body=await response.json() as {status?:unknown;error?:unknown};const code=body?.status??body?.error;return typeof code==='string'?code:undefined}catch{return undefined}
}
export function createApi(base:string,token?:string){
 async function request<T>(path:string,init:RequestInit={}):Promise<T>{
   const response=await fetch(`${base}/api/v1${path}`,{...init,headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},cache:'no-store'});
   if(!response.ok) throw new ApiError(response.status,await errorCode(response));
   return response.json() as Promise<T>;
 }
 const simPost=(id:string,action:string,query='')=>request<SimulationResult>(`/sim/vehicles/${encodeURIComponent(id)}/${action}${query}`,{method:'POST'});
 return {login:(email:string,password:string)=>request<Session>('/auth/login',{method:'POST',body:JSON.stringify({email,password})}),snapshot:()=>request<Snapshot>('/fleet/snapshot'),history:(id:string,opts:{from?:string;to?:string;limit?:number}={})=>{const q=new URLSearchParams();if(opts.from)q.set('from',opts.from);if(opts.to)q.set('to',opts.to);if(opts.limit)q.set('limit',String(opts.limit));const qs=q.toString();return request<Telemetry[]>(`/vehicles/${encodeURIComponent(id)}/telemetry${qs?`?${qs}`:''}`)},alerts:()=>request<Alert[]>('/alerts'),
  /** Test-only commands (SuperAdmin; 404 when the server disables them). POST without body. */
  sim:{
   lowFuel:(id:string,autonomyMinutes?:number)=>simPost(id,'low-fuel',autonomyMinutes===undefined?'':`?autonomyMinutes=${encodeURIComponent(String(autonomyMinutes))}`),
   refuel:(id:string)=>simPost(id,'refuel'),
   accident:(id:string)=>simPost(id,'accident'),
   clearAccident:(id:string)=>simPost(id,'accident/clear'),
  }};
}
