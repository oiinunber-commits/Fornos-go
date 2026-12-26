import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { HOME_CITY } from './theme';
import * as Location from 'expo-location';
import { WebView } from './MapView';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MAP_CSS, MAP_JS } from './lib/maplibre';
import { MAP_STYLE } from './lib/mapStyle';
import { rpc } from './lib/supabase';

const ORIGIN = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://localhost'; // só identifica o app para o servidor do mapa

const MOTO = '<svg viewBox="0 0 48 48" width="44" height="44"><ellipse cx="24" cy="26" rx="9" ry="19" fill="#0006"/><rect x="21" y="3" width="6" height="12" rx="3" fill="#111"/><rect x="21" y="34" width="6" height="12" rx="3" fill="#111"/><path d="M12 14q12-6 24 0l-1 3q-11-5-22 0z" fill="#ddd"/><rect x="18" y="12" width="12" height="26" rx="6" fill="#556B2F"/><path d="M15 21q9-5 18 0l-2 11q-7 4-14 0z" fill="#2b2f33"/><circle cx="24" cy="23" r="6.5" fill="#fff" stroke="#556B2F" stroke-width="2"/></svg>';
const CAR = '<svg viewBox="0 0 48 48" width="48" height="48"><rect x="11" y="4" width="26" height="42" rx="10" fill="#0006"/><rect x="12" y="2" width="24" height="42" rx="9" fill="#556B2F"/><path d="M15 14q9-5 18 0l-2 7H17z" fill="#1a2329"/><rect x="17" y="22" width="14" height="10" rx="2" fill="#101c0d"/><path d="M17 33h14l1 5q-8 3-16 0z" fill="#1a2329"/><rect x="14" y="3" width="5" height="3" rx="1" fill="#ffe9a8"/><rect x="29" y="3" width="5" height="3" rx="1" fill="#ffe9a8"/></svg>';

const page = () => `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no">
<style>${MAP_CSS} html,body,#m{height:100%;margin:0;background:#f1efe4;overflow:hidden}
.me{width:20px;height:20px;border-radius:50%;background:#556B2F;border:4px solid #fff;box-shadow:0 0 0 16px #556B2F33,0 2px 6px #000a;box-sizing:border-box;width:26px;height:26px}
.pin{width:40px;height:54px}.pin b{position:absolute;left:0;top:0;width:40px;height:40px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);box-shadow:0 2px 8px #000a}
.pin i{position:absolute;left:12px;top:12px;width:16px;height:16px;border-radius:50%;background:#fff}
.a b{background:#556B2F}.b b{background:#101c0d}
.v svg{display:block}.pulse::before{content:'';position:absolute;left:50%;bottom:0;width:26px;height:26px;margin:0 0 -13px -13px;border-radius:50%;background:#556B2F55;animation:p 1.8s ease-out infinite}@keyframes p{from{transform:scale(.6);opacity:1}to{transform:scale(5);opacity:0}}.n{opacity:.95}
.pickpin{width:52px;height:66px;cursor:grab}.pickpin b{width:52px;height:52px;border:3px solid #f6f5ef;box-sizing:border-box}.pickpin i{left:16px;top:16px;width:20px;height:20px;background:#f6f5ef}
#m::after{content:'';position:absolute;left:0;right:0;top:0;height:130px;background:linear-gradient(#f6f5efcc,#f6f5ef00);pointer-events:none}
.maplibregl-ctrl-top-left{z-index:3}.maplibregl-ctrl-attrib{font-size:8px!important;opacity:.55;background:#f6f5efcc!important;color:#5f6656!important}.maplibregl-ctrl-attrib a{color:#5f6656!important}.maplibregl-ctrl-attrib-button{background-color:transparent!important;transform:scale(.8)}.maplibregl-ctrl-top-left{top:var(--t,30px)!important}</style></head>
<body><div id="m"></div><script>${MAP_JS}</script><script>
var send=function(o){window.ReactNativeWebView.postMessage(JSON.stringify(o))},map,k={},near=[],nearId='',lineId='',sent='',last={},fitted='',free=false,pad={top:60,bottom:60,left:0,right:0};
try{
map=new maplibregl.Map({container:'m',style:${JSON.stringify(MAP_STYLE)},center:[-47.3528,-2.9967],zoom:15,maxZoom:19,attributionControl:false,dragRotate:false,pitchWithRotate:false,fadeDuration:0,renderWorldCopies:false,maxTileCacheSize:30,pixelRatio:Math.min(window.devicePixelRatio||1,1.5)});
map.touchZoomRotate.disableRotation();map.addControl(new maplibregl.AttributionControl({compact:true}),'top-left');
}catch(e){send({t:'fail'})}
var ll=function(p){return [p[1],p[0]]},el=function(h,c){var d=document.createElement('div');d.className=c||'';d.innerHTML=h;return d};
var VEH={moto:${JSON.stringify(MOTO)},car:${JSON.stringify(CAR)}};
var dragging={};
function put(id,p,make,anchor,drag){if(!p){if(k[id]){k[id].remove();delete k[id]}return}
 if(!k[id]){k[id]=new maplibregl.Marker({element:make(),anchor:anchor||'center',draggable:!!drag}).setLngLat(ll(p)).addTo(map);
  if(drag){var lastSend=0,notify=function(){var c=k[id].getLngLat();send({t:'pin',src:id,lat:c.lat,lng:c.lng})};
   k[id].on('dragstart',function(){dragging[id]=1;free=true});
   k[id].on('drag',function(){var now=Date.now();if(now-lastSend>450){lastSend=now;notify()}});
   k[id].on('dragend',function(){delete dragging[id];notify()})}}
 else{if(k[id].setDraggable)k[id].setDraggable(!!drag);if(!dragging[id])k[id].setLngLat(ll(p))}}
function bearing(a,b){var y=(b.lng-a.lng)*Math.cos(a.lat*Math.PI/180),x=b.lat-a.lat;return Math.atan2(y,x)*180/Math.PI}
var anim;function drive(p){if(!k.v||!p)return;var a=k.v.getLngLat(),b=new maplibregl.LngLat(p[1],p[0]);
 if(a.distanceTo(b)<4)return;
 k.v.getElement().firstChild.style.transform='rotate('+bearing(a,b)+'deg)';
 if(a.distanceTo(b)>1500){k.v.setLngLat(b);return}
 cancelAnimationFrame(anim);var t0=performance.now();(function f(t){var q=Math.min(1,(t-t0)/2500);
  k.v&&k.v.setLngLat([a.lng+(b.lng-a.lng)*q,a.lat+(b.lat-a.lat)*q]);if(q<1)anim=requestAnimationFrame(f)})(t0)}
function fit(ms){var d=last,pts=[];if(d.picking)return;
 if(d.driver&&d.focus)pts=[d.driver,d.focus==='b'?d.dest:d.pickup];
 else if(d.pickup&&d.dest)pts=[d.pickup,d.dest];else if(d.me||d.pickup||d.driver)pts=[d.me||d.pickup||d.driver];
 if(d.searching&&d.pickup)pts=[d.pickup].concat((d.nearby||[]).map(function(n){return [n.lat,n.lng]}));
 if(!pts.length&&d.home)pts=[d.home];
 if(!pts.length)return;var o={duration:ms===undefined?700:ms};
 if(pts.length===1)map.easeTo(Object.assign({center:ll(pts[0]),zoom:d.nearby&&d.nearby.length?15.4:16.3},o));
 else{var b=new maplibregl.LngLatBounds();pts.forEach(function(p){b.extend(ll(p))});
  (d.route||[]).forEach(function(c){b.extend(c)});var H=innerHeight-d.top-d.bottom;
  map.fitBounds(b,Object.assign({padding:{top:Math.min(d.route?(d.driver?116:98):58,H*.28),bottom:Math.min(26,H*.1),left:34,right:34},maxZoom:16.5},o))}}
window.show=function(d){if(!map)return;var first=!last.seen,was=last.picking;last=d;d.seen=1;
 document.documentElement.style.setProperty('--t',d.top+'px');
 if(pad.top!==d.top||pad.bottom!==d.bottom){pad={top:d.top,bottom:d.bottom,left:0,right:0};map.setPadding(pad);fitted=''}
 put('u',d.me,function(){return el('','me')});
 put('a',d.picking?null:d.pickup,function(){return el('<b></b><i></i>','pin a')},'bottom',d.tapable);
 put('b',d.picking?null:d.dest,function(){return el('<b></b><i></i>','pin b')},'bottom',d.tapable);
 put('p',d.picking?null:d.pending,function(){return el('<b></b><i></i>','pin a pickpin')},'bottom',true);
 if(d.picking){if(!was||!k.pick)put('pick',d.center,function(){return el('<b></b><i></i>','pin a pickpin')},'bottom',true)}
 else put('pick',null);
 if(k.a)k.a.getElement().classList.toggle('pulse',!!d.searching);
 if(!d.driver)put('v',null);else if(!k.v)put('v',d.driver,function(){return el('<div>'+VEH[d.vehicle==='car'?'car':'moto']+'</div>','v')});else drive(d.driver);
 draw();var ni=JSON.stringify(d.nearby||[]);if(ni!==nearId){nearId=ni;near.forEach(function(x){x.remove()});near=(d.nearby||[]).map(function(n){return new maplibregl.Marker({element:el(VEH[n.category==='car'?'car':'moto'],'n')}).setLngLat([n.lng,n.lat]).addTo(map)})}
 if(d.picking){if(!was&&d.center){map.jumpTo({center:ll(d.center),zoom:16.5});send({t:'pin',src:'pick',lat:d.center[0],lng:d.center[1]})}fitted='pick';return}
 var id=JSON.stringify([!!d.me,d.home&&d.home.join(),!!d.searching,d.pickup,d.dest,!!d.driver,d.focus,!!d.route,Math.round(d.bottom/8),!!(d.nearby&&d.nearby.length)]);
 if(id!==fitted){fitted=id;if(!Object.keys(dragging).length){free=false;fit(first?0:700)}}
 else if(!free&&d.driver&&d.focus){var s=map.project(ll(d.driver));if(s.x<30||s.x>innerWidth-30||s.y<d.top+20||s.y>innerHeight-d.bottom-20)fit()}};
function line(){if(!map.getStyle()||!map.getLayer)return;var c=last.picking?[]:last.route||[],id=c.length+'|'+c[0]+'|'+c[c.length-1];if(id===lineId)return;var g={type:'Feature',properties:{},geometry:{type:'LineString',coordinates:c.length>1?c:[]}};
 var s=map.getSource('rota');if(s){s.setData(g);lineId=id;return}if(c.length<2)return;
 var top=(map.getStyle().layers.find(function(l){return l.type==='symbol'})||{}).id,L={'line-cap':'round','line-join':'round'};
 map.addSource('rota',{type:'geojson',data:g});
 map.addLayer({id:'rota-b',type:'line',source:'rota',layout:L,paint:{'line-color':'#f6f5ef','line-width':10}},top);
 map.addLayer({id:'rota',type:'line',source:'rota',layout:L,paint:{'line-color':'#556B2F','line-width':5}},top);lineId=id}
function draw(){try{line()}catch(e){map.once('idle',function(){try{line()}catch(e){}})}}
window.recenter=function(){free=false;if(last.picking&&last.me){map.easeTo({center:ll(last.me),zoom:16.5});if(k.pick)k.pick.setLngLat(ll(last.me));send({t:'pin',src:'pick',lat:last.me[0],lng:last.me[1]})}else fit()};
function hand(on){}
// nomes dos lugares da cidade: pede só quando a pessoa chega perto e sai do pedaço já carregado
var box=null,ask;function view(){clearTimeout(ask);ask=setTimeout(function(){if(map.getZoom()<14.6)return;var b=map.getBounds(),s=b.getSouth(),w=b.getWest(),n=b.getNorth(),e=b.getEast();
 if(box&&s>=box[0]&&w>=box[1]&&n<=box[2]&&e<=box[3])return;var y=Math.min((n-s)*.6,.02),x=Math.min((e-w)*.6,.02),q=[s-y,w-x,n+y,e+x];if(q[2]-q[0]<.12&&q[3]-q[1]<.12)send({t:'view',box:q})},250)}
var KIND=[[/hospital|cl[ií]nica|farm[aá]cia|drogaria|sa[uú]de|odonto|dent|laborat|upa\b|ubs\b/i,'#b03a3a'],[/escola|col[eé]gio|creche|eeem|emef|emei|faculdade|universidade|curso/i,'#3f7a34'],[/restaurante|lanch|pizz|burg|sushi|bar\b|boteco|padaria|a[cç]a[ií]|sorvet|espet|churrasc|caf[eé]|comida|pastel/i,'#9a6206'],[/academia|fitness|crossfit|muscula|gym/i,'#7a5aa0'],[/mercad|supermerc|loja|moda|material|atacad|shopping|store|variedades/i,'#2f6d8f']];
window.places=function(q,list){var go=function(){var s=map.getSource('ours');if(!s)return;box=q;s.setData({type:'FeatureCollection',features:list.map(function(p){var k=KIND.find(function(z){return z[0].test(p[0])});
 return {type:'Feature',properties:{n:p[0],q:p[3],c:k?k[1]:'#5f6656'},geometry:{type:'Point',coordinates:[p[1],p[2]]}}})});
 if(map.getLayer('poi'))map.setLayoutProperty('poi','visibility',list.length>20?'none':'visible')};try{go()}catch(e){map.once('idle',function(){try{go()}catch(e){}})}};
if(map){map.on('load',draw);map.on('moveend',function(){view()});map.on('dragstart',function(){free=true});map.on('zoomstart',function(e){if(e.originalEvent)free=true});map.on('click',function(e){if(!last.tapable&&!last.picking)return;var c=e.lngLat;if(last.picking){if(k.pick)k.pick.setLngLat(c);else put('pick',[c.lat,c.lng],function(){return el('<b></b><i></i>','pin a pickpin')},'bottom',true);send({t:'pin',src:'pick',lat:c.lat,lng:c.lng})}else if(last.dest){if(k.b)k.b.setLngLat(c);send({t:'pin',src:'b',lat:c.lat,lng:c.lng})}else{if(k.p)k.p.setLngLat(c);else put('p',[c.lat,c.lng],function(){return el('<b></b><i></i>','pin a pickpin')},'bottom',true);send({t:'pin',src:'p',lat:c.lat,lng:c.lng})}});
map.on('error',function(){});setTimeout(function(){var a=document.querySelector('.maplibregl-ctrl-attrib');if(a){a.classList.remove('maplibregl-compact-show');a.removeAttribute('open')}},5000);send({t:'ready'})}
</script></body></html>`;

const LAST = 'ultima-posicao';
/** Onde a pessoa estava da última vez: só serve para o mapa já abrir na cidade certa. */
export function useLastPosition(me) {
  const [home, setHome] = useState(null);
  useEffect(() => { AsyncStorage.getItem(LAST).then((v) => setHome(v ? JSON.parse(v) : [HOME_CITY.lat, HOME_CITY.lng])).catch(() => {}); }, []);
  const spot = me && me.map((n) => n.toFixed(3)).join();
  useEffect(() => { if (me) AsyncStorage.setItem(LAST, JSON.stringify(me)).catch(() => {}); }, [spot]);
  return home;
}

/** Posição da própria pessoa, só com o app aberto. GPS forte no começo e quando `precise`; fora disso, economiza bateria. */
export function useMyPosition(ask, precise) {
  const [me, setMe] = useState(null);
  useEffect(() => {
    let sub, alive = true;
    (async () => {
      const p = await (ask ? Location.requestForegroundPermissionsAsync() : Location.getForegroundPermissionsAsync());
      if (p.status !== 'granted' || !alive) return;
      const quick = await Location.getLastKnownPositionAsync().catch(() => null);
      if (quick && alive) setMe((m) => m || [quick.coords.latitude, quick.coords.longitude]);
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }).then((l) => alive && setMe([l.coords.latitude, l.coords.longitude]), () => {});
      const w = await Location.watchPositionAsync(precise ? { accuracy: Location.Accuracy.High, timeInterval: 4000, distanceInterval: 8 } : { accuracy: Location.Accuracy.Balanced, timeInterval: 15000, distanceInterval: 30 },
        (l) => alive && setMe([l.coords.latitude, l.coords.longitude]));
      alive ? (sub = w) : w.remove();
    })().catch(() => {});
    return () => { alive = false; sub?.remove(); };
  }, [precise]);
  return me;
}

/** `recenter`: mude o número para centralizar. `focus`: 'a' embarque ou 'b' destino. */
export default function RideMap({ data, recenter, onCenter, onPin }) {
  const web = useRef(null), [ready, setReady] = useState(false), [fail, setFail] = useState(false);
  const html = useMemo(page, []), json = JSON.stringify(data);
  useEffect(() => { if (ready) web.current?.injectJavaScript(`window.show(${json});true`); }, [ready, json]);
  const loadPlaces = async (b) => {
    const list = await rpc('map_places', { p_south: b[0], p_west: b[1], p_north: b[2], p_east: b[3] }).catch(() => null);
    if (list) web.current?.injectJavaScript(`window.places(${JSON.stringify(b)},${JSON.stringify(list)});true`);
  };
  useEffect(() => { if (ready && recenter) web.current?.injectJavaScript('window.recenter();true'); }, [recenter]);
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: '#f1efe4' }]}>
      <WebView ref={web} originWhitelist={['*']} source={{ html, baseUrl: ORIGIN }} style={{ backgroundColor: '#f1efe4' }} overScrollMode="never" nestedScrollEnabled scrollEnabled
        onRenderProcessGone={() => { setReady(false); web.current?.reload(); }}
        onMessage={({ nativeEvent }) => {
          const m = JSON.parse(nativeEvent.data);
          if (m.t === 'ready') setReady(true); else if (m.t === 'fail') setFail(true); else if (m.t === 'pin') { onPin?.({ lat: m.lat, lng: m.lng }, m.src); if (m.src === 'pick') onCenter?.({ lat: m.lat, lng: m.lng }); }
          else if (m.t === 'view') loadPlaces(m.box);
        }}
        onShouldStartLoadWithRequest={(r) => r.url.startsWith(ORIGIN) || r.url.startsWith('about:') || r.url.startsWith('data:')} />
      {fail && <Text style={{ position: 'absolute', top: 120, alignSelf: 'center', color: '#101c0d' }}>Este celular não conseguiu abrir o mapa.</Text>}
    </View>
  );
}
