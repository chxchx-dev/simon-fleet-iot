import {HubConnectionBuilder,HttpTransportType,LogLevel} from '@microsoft/signalr';
export function createFleetConnection(base:string,token:string,onUpdate:()=>void,onStatus:(connected:boolean)=>void){
 const hub=new HubConnectionBuilder().withUrl(`${base}/hubs/fleet`,{accessTokenFactory:()=>token,transport:HttpTransportType.WebSockets,skipNegotiation:true}).withAutomaticReconnect([0,2000,5000,10000]).configureLogging(LogLevel.None).build();
 hub.on('TelemetryUpdated',onUpdate); hub.on('AlertsChanged',onUpdate);
 hub.onreconnecting(()=>onStatus(false)); hub.onclose(()=>onStatus(false)); hub.onreconnected(()=>{onStatus(true);onUpdate()});
 return hub;
}
