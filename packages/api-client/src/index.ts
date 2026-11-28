import type {Session,Snapshot,Telemetry} from '@simon/contracts';
export class ApiError extends Error { constructor(public status:number){super(`HTTP ${status}`)} }
export function createApi(base:string,token?:string){
 async function request<T>(path:string,init:RequestInit={}):Promise<T>{
   const response=await fetch(`${base}/api/v1${path}`,{...init,headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},cache:'no-store'});
   if(!response.ok) throw new ApiError(response.status);
   return response.json() as Promise<T>;
 }
 return {login:(email:string,password:string)=>request<Session>('/auth/login',{method:'POST',body:JSON.stringify({email,password})}),snapshot:()=>request<Snapshot>('/fleet/snapshot'),history:(id:string)=>request<Telemetry[]>(`/vehicles/${encodeURIComponent(id)}/telemetry`)};
}
