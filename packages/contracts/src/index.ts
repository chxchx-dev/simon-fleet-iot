export type Role = 'Admin' | 'Operator';
export interface Session { token:string; userId:string; role:Role }
export interface Telemetry { id:string; vehicleId:string; recordedAt:string; latitude:number; longitude:number; speedKmh:number; fuelLiters:number; temperatureCelsius:number }
export interface Vehicle { id:string; plate:string; deviceId:string; latest:Telemetry|null }
export interface Alert { id:string; vehicleId:string; autonomyMinutes:number; createdAt:string; resolvedAt:string|null }
export interface Snapshot { vehicles:Vehicle[]; alerts:Alert[]; serverTime:string }
