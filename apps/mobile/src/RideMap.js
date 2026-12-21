import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import * as Location from 'expo-location';
import { WebView } from 'react-native-webview';
import { LEAFLET_CSS, LEAFLET_JS } from './lib/leaflet';
import { C } from './ui';

// O servidor gratuito do OpenStreetMap serve para testes. Em produção, use um provedor contratado.
const TILES = process.env.EXPO_PUBLIC_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

// Só identifica o app para o servidor do mapa.
const ORIGIN = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://localhost';

const page = (tiles) => `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no">
<style>${LEAFLET_CSS} html,body,#m{height:100%;margin:0;background:#222}
.p{width:16px;height:16px;border-radius:50%;border:3px solid #fff;box-shadow:0 1px 4px #000a}
.me{box-shadow:0 0 0 9px #2f80ed44,0 1px 4px #000a}
.v{width:38px;height:38px;border-radius:50%;background:#fff;border:3px solid #e52332;box-sizing:border-box;display:flex;align-items:center;justify-content:center;font-size:20px;box-shadow:0 2px 6px #000a}
.go{transition:transform 1.2s linear}
#c{position:absolute;right:10px;bottom:26px;z-index:1000;width:44px;height:44px;border-radius:50%;border:0;background:#fff;font-size:22px;box-shadow:0 1px 5px #0008}</style></head>
<body><div id="m"></div><button id="c" aria-label="Centralizar">◎</button><script>${LEAFLET_JS}</script><script>
var m=L.map('m',{zoomControl:false});m.attributionControl.setPrefix(false);
L.control.zoom({position:'topright'}).addTo(m);m.setView([-14.2,-51.9],3);
L.tileLayer(${JSON.stringify(tiles)},{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(m);
var send=function(x){window.ReactNativeWebView.postMessage(x)},k={},fitted='',free=false;
function pin(id,html,size,p){if(!p){if(k[id]){k[id].remove();delete k[id]}return}
 if(k[id]){k[id].setLatLng(p);return}
 k[id]=L.marker(p,{zIndexOffset:id==='v'?1000:0,icon:L.divIcon({className:'',html:html,iconSize:[size,size]})}).addTo(m)}
var dot=function(c,x){return '<div class="p '+(x||'')+'" style="background:'+c+'"></div>'};
function fit(){var pts=Object.keys(k).map(function(i){return k[i].getLatLng()});
 // com motorista a caminho, o que importa é ele e o ponto combinado
 if(k.v&&window.focusOn&&k[window.focusOn])pts=[k.v.getLatLng(),k[window.focusOn].getLatLng()];
 if(pts.length)m.fitBounds(L.latLngBounds(pts).pad(0.3),{maxZoom:16})}
window.show=function(d){window.focusOn=d.focus;
 pin('a',dot('#25c982'),22,d.pickup);pin('b',dot('#e52332'),22,d.dest);pin('u',dot('#2f80ed','me'),22,d.me);
 pin('v','<div class="v">'+(d.vehicle==='car'?'🚗':'🏍️')+'</div>',38,d.driver);
 if(k.v&&k.v._icon)k.v._icon.classList.toggle('go',!zooming);
 var ids=Object.keys(k).sort().join()+(d.focus||'')+JSON.stringify([d.pickup,d.dest]);
 if(ids!==fitted){fitted=ids;free=false;fit()}
 else if(!free&&k.v&&!m.getBounds().pad(-0.1).contains(k.v.getLatLng()))fit()};
var zooming=false; // sem isto o ícone "escorrega" ao dar zoom
m.on('zoomstart',function(){zooming=true;if(k.v&&k.v._icon)k.v._icon.classList.remove('go')});
m.on('zoomend',function(){zooming=false});
m.on('dragstart',function(){free=true});           // a pessoa mexeu: não puxa o mapa de volta
m.getContainer().addEventListener('touchstart',function(e){if(e.touches.length>1)free=true},{passive:true});
document.getElementById('c').onclick=function(e){e.stopPropagation();free=false;fit()};
m.on('click',function(e){send(JSON.stringify({lat:e.latlng.lat,lng:e.latlng.lng}))});
send('ready');
</script></body></html>`;

/** Enquanto o dedo está no mapa, a página não rola. */
export const ScrollLock = createContext(() => {});

/** Posição da própria pessoa, só com o app aberto e se ela já permitiu. */
export function useMyPosition() {
  const [me, setMe] = useState(null);
  useEffect(() => {
    let sub, alive = true;
    (async () => {
      if ((await Location.getForegroundPermissionsAsync()).status !== 'granted') return;
      const w = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: 4000, distanceInterval: 5 },
        (l) => alive && setMe([l.coords.latitude, l.coords.longitude]));
      alive ? (sub = w) : w.remove();
    })().catch(() => {});
    return () => { alive = false; sub?.remove(); };
  }, []);
  return me;
}

/** focus: 'a' (embarque) ou 'b' (destino), o ponto para onde o motorista está indo. */
export default function RideMap({ pickup, dest, driver, me, vehicle, focus, onPick, height = 300 }) {
  const web = useRef(null), lock = useContext(ScrollLock);
  const [ready, setReady] = useState(false);
  const html = useMemo(() => page(TILES), []);
  const data = JSON.stringify({ pickup, dest, driver, me, vehicle, focus });
  useEffect(() => { if (ready) web.current?.injectJavaScript(`window.show(${data});true`); }, [ready, data]);
  useEffect(() => () => lock(false), []);
  return (
    <View onTouchStart={() => lock(true)} onTouchEnd={() => lock(false)} onTouchCancel={() => lock(false)}
      style={{ height, borderRadius: 12, overflow: 'hidden', marginVertical: 10, borderWidth: 1, borderColor: C.line }}>
      <WebView ref={web} originWhitelist={['*']} source={{ html, baseUrl: ORIGIN }} nestedScrollEnabled
        onMessage={({ nativeEvent: { data: msg } }) => (msg === 'ready' ? setReady(true) : onPick?.(JSON.parse(msg)))}
        onShouldStartLoadWithRequest={(r) => r.url.startsWith(ORIGIN) || r.url.startsWith('about:') || r.url.startsWith('data:')} />
    </View>
  );
}
