'use client';
import {useEffect,useRef} from 'react';
import maplibregl from 'maplibre-gl';
import type {Vehicle} from '@simon/contracts';
export default function FleetMap({vehicles}:{vehicles:Vehicle[]}){
 const container=useRef<HTMLDivElement>(null); const map=useRef<maplibregl.Map|null>(null); const markers=useRef<maplibregl.Marker[]>([]);
 useEffect(()=>{if(!container.current)return;const m=new maplibregl.Map({container:container.current,style:'https://demotiles.maplibre.org/style.json',center:[-74.8,10.98],zoom:11});map.current=m;m.addControl(new maplibregl.NavigationControl());return()=>{m.remove();map.current=null}},[]);
 useEffect(()=>{const m=map.current;if(!m)return;markers.current.forEach(x=>x.remove());markers.current=vehicles.flatMap(v=>v.latest?[new maplibregl.Marker({color:'#2dd4bf'}).setLngLat([v.latest.longitude,v.latest.latitude]).setPopup(new maplibregl.Popup().setText(v.plate)).addTo(m)]:[]);return()=>{markers.current.forEach(x=>x.remove());markers.current=[]}},[vehicles]);
 return <div ref={container} style={{height:330,borderRadius:12}} aria-label="Mapa de vehículos"/>;
}
