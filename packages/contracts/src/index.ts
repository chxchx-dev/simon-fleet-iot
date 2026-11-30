export type Role = 'Admin' | 'Operator' | 'SuperAdmin';
export interface Session { token:string; userId:string; role:Role }
export interface Telemetry { id:string; vehicleId:string; recordedAt:string; latitude:number; longitude:number; speedKmh:number; fuelLiters:number; temperatureCelsius:number }
export interface Vehicle { id:string; plate:string; deviceId:string; latest:Telemetry|null }
export interface Alert { id:string; vehicleId:string; autonomyMinutes:number; createdAt:string; resolvedAt:string|null }
export type IncidentKind = 'Accident';
/** Admin-only (Admin, SuperAdmin): the API returns an empty list to operators. */
export interface Incident { id:string; vehicleId:string; kind:IncidentKind; createdAt:string; resolvedAt:string|null }
export interface Snapshot { vehicles:Vehicle[]; alerts:Alert[]; incidents:Incident[]; serverTime:string }
/** Body of a successful simulation command. */
export interface SimulationResult { status:'done'; vehicleId:string }
