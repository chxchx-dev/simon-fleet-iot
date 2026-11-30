// HTML page for the in-app map: Leaflet over OpenStreetMap raster tiles (no API key needed).
// The React side sends `{type:'state', ...}` commands and receives `select`, `gesture` and `region` events.

export const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const OSM_ATTRIBUTION = '&copy; OpenStreetMap';

export function mapHtml(dark: boolean): string {
  return `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
<style>html,body,#m{height:100%;margin:0;background:${dark ? '#1a212c' : '#e8eaed'}}
${dark ? '.leaflet-tile-pane{filter:invert(1) hue-rotate(180deg) brightness(.85) contrast(.9)}' : ''}
.dot{border-radius:50%;border:3px solid #fff;box-sizing:border-box}.leaflet-control-attribution{font-size:9px}</style>
</head><body><div id="m"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
var post=function(o){window.ReactNativeWebView.postMessage(JSON.stringify(o))};
var map=L.map('m',{zoomControl:false,attributionControl:true}).setView([4.711,-74.0721],11);
L.tileLayer('${OSM_TILES}',{maxZoom:19,attribution:'${OSM_ATTRIBUTION}'}).addTo(map);
var markers={},layer=L.layerGroup().addTo(map),programmatic=0,fitted=false;
function prog(fn){programmatic++;fn();setTimeout(function(){programmatic--},900)}
function icon(color,size,ring){return L.divIcon({className:'',iconSize:[size,size],iconAnchor:[size/2,size/2],
 html:'<div class="dot" style="width:'+size+'px;height:'+size+'px;background:'+color+';border-color:'+(ring||'#fff')+'"></div>'})}
function bounds(){var b=map.getBounds();return{west:b.getWest(),east:b.getEast(),south:b.getSouth(),north:b.getNorth()}}
map.on('moveend',function(){post({type:'region',bounds:bounds()})});
map.on('dragstart',function(){post({type:'gesture'})});
map.on('zoomstart',function(){if(!programmatic)post({type:'gesture'})});
function apply(m){
  var ids={};
  m.markers.forEach(function(v){ids[v.id]=1;var mk=markers[v.id],ic=icon(v.color,v.selected?22:16);
    if(mk){mk.setLatLng([v.lat,v.lng]);mk.setIcon(ic)}
    else{mk=L.marker([v.lat,v.lng],{icon:ic,title:v.title}).addTo(map);mk.on('click',function(){post({type:'select',id:v.id})});markers[v.id]=mk}
    mk.setZIndexOffset(v.selected?1000:0)});
  Object.keys(markers).forEach(function(id){if(!ids[id]){map.removeLayer(markers[id]);delete markers[id]}});
  if(!fitted&&m.markers.length){fitted=true;prog(function(){map.fitBounds(m.markers.map(function(v){return[v.lat,v.lng]}),{padding:[60,60],animate:false,maxZoom:15})})}
}
function handle(e){var m=JSON.parse(e.data);
  if(m.type==='state')apply(m);
  else if(m.type==='center')prog(function(){m.animate?map.panTo([m.lat,m.lng],{animate:true,duration:.6}):map.setView([m.lat,m.lng],map.getZoom(),{animate:false})});
  else if(m.type==='zoomTo')prog(function(){map.setView([m.lat,m.lng],17,{animate:m.animate,duration:.6})});
  else if(m.type==='fit')prog(function(){map.fitBounds(m.points,{padding:[60,60],animate:m.animate,maxZoom:15})})}
document.addEventListener('message',handle);window.addEventListener('message',handle);
post({type:'ready'});
</script></body></html>`;
}
