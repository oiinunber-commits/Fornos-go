import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { LEAFLET_CSS, LEAFLET_JS } from './lib/leaflet';
import { C, s } from './ui';

// O servidor gratuito do OpenStreetMap serve para testes. Em produção, use um provedor contratado.
const TILES = process.env.EXPO_PUBLIC_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

// Só identifica o app para o servidor do mapa.
const ORIGIN = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://localhost';

const page = (tiles) => `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>${LEAFLET_CSS} html,body,#m{height:100%;margin:0;background:#222}
.p{width:16px;height:16px;border-radius:50%;border:3px solid #fff;box-shadow:0 1px 4px #000a}</style></head>
<body><div id="m"></div><script>${LEAFLET_JS}</script><script>
var m=L.map('m',{zoomControl:false,attributionControl:true});
L.tileLayer(${JSON.stringify(tiles)},{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(m);
var k={},fitted='';
function pin(id,c,p){if(!p){if(k[id]){k[id].remove();delete k[id]}return}
 if(k[id])k[id].setLatLng(p);else k[id]=L.marker(p,{icon:L.divIcon({className:'',html:'<div class="p" style="background:'+c+'"></div>',iconSize:[22,22]})}).addTo(m)}
window.show=function(d){pin('a','#25c982',d.pickup);pin('b','#e52332',d.dest);pin('c','#2f80ed',d.driver||(d.pickup?null:d.me));
 var ids=Object.keys(k).sort().join();var pts=Object.keys(k).map(function(i){return k[i].getLatLng()});
 if(!pts.length)return;
 if(ids!==fitted){fitted=ids;m.fitBounds(L.latLngBounds(pts).pad(0.25),{maxZoom:16})}
 else if(k.c&&!m.getBounds().contains(k.c.getLatLng()))m.panTo(k.c.getLatLng())};
m.attributionControl.setPrefix(false);
m.setView([-14.2,-51.9],3);
m.on('click',function(e){window.ReactNativeWebView.postMessage(JSON.stringify({lat:e.latlng.lat,lng:e.latlng.lng}))});
window.ReactNativeWebView.postMessage('ready');
</script></body></html>`;

export default function RideMap({ pickup, dest, driver, me, onPick, height = 240, legend = true }) {
  const web = useRef(null);
  const [ready, setReady] = useState(false);
  const html = useMemo(() => page(TILES), []);
  const data = JSON.stringify({ pickup, dest, driver, me });
  useEffect(() => { if (ready) web.current?.injectJavaScript(`window.show(${data});true`); }, [ready, data]);
  return (
    <View>
      <View style={{ height, borderRadius: 12, overflow: 'hidden', marginVertical: 10, borderWidth: 1, borderColor: C.line }}>
        <WebView ref={web} originWhitelist={['*']} source={{ html, baseUrl: ORIGIN }}
          onMessage={({ nativeEvent: { data: msg } }) => (msg === 'ready' ? setReady(true) : onPick?.(JSON.parse(msg)))} nestedScrollEnabled
          onShouldStartLoadWithRequest={(r) => r.url.startsWith(ORIGIN) || r.url.startsWith('about:') || r.url.startsWith('data:')} />
      </View>
      {legend && <Text style={s.muted}>Verde: embarque · Vermelho: destino · Azul: motorista</Text>}
    </View>
  );
}
