// Mapa escuro detalhado próprio do AEL (fundo verde bem escuro, ruas claras, prédios e comércios com nome) sobre os dados do OpenStreetMap (esquema OpenMapTiles),
// servidos pelo OpenFreeMap: gratuito, sem chave e liberado para uso comercial.
const T = 'https://tiles.openfreemap.org';
const zoom = (...stops) => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops];
const cls = (...c) => ['in', ['get', 'class'], ['literal', c]];
const line = (id, filter, color, width, extra = {}) => ({
  id, type: 'line', source: 'omt', 'source-layer': 'transportation', filter,
  layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': width }, ...extra,
});
const MAIN = cls('motorway', 'trunk', 'primary'), MID = cls('secondary', 'tertiary'), MINOR = cls('minor', 'service', 'track');
// nomes que o OpenStreetMap tem errado e o IBGE tem certo
const NAME = ['match', ['get', 'name'], 'Rua Natal Pereira', 'Rua Natan Pereira', 'Travessa Natal Pereira', 'Travessa Natan Pereira', ['coalesce', ['get', 'name'], '']];
const halo = { 'text-halo-color': '#0b120e', 'text-halo-width': 1.6 };

export const MAP_STYLE = {
  version: 8,
  glyphs: `${T}/fonts/{fontstack}/{range}.pbf`,
  sources: { omt: { type: 'vector', url: `${T}/planet`, attribution: '© OpenMapTiles © OpenStreetMap' },
    ours: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': '#0e1713' } },
    { id: 'green', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: cls('wood', 'grass'), paint: { 'fill-color': '#16281c', 'fill-opacity': 0.9 } },
    { id: 'park', type: 'fill', source: 'omt', 'source-layer': 'park', paint: { 'fill-color': '#1b3322' } },
    { id: 'places', type: 'fill', source: 'omt', 'source-layer': 'landuse', filter: cls('school', 'hospital', 'stadium', 'university', 'residential', 'commercial', 'industrial'), paint: { 'fill-color': '#14201b' } },
    { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': '#12303f' } },
    { id: 'river', type: 'line', source: 'omt', 'source-layer': 'waterway', paint: { 'line-color': '#1c4256', 'line-width': zoom(10, 1, 18, 8) } },
    line('path', cls('path'), '#2c3f3a', zoom(14, 0.6, 19, 5), { minzoom: 14 }),
    line('minor-edge', MINOR, '#0a100d', zoom(13, 2.2, 16, 11, 19, 42), { minzoom: 13 }),
    line('mid-edge', MID, '#0a100d', zoom(10, 1.8, 14, 8, 16, 17, 19, 54)),
    line('main-edge', MAIN, '#0a100d', zoom(6, 1.4, 12, 6, 16, 20, 19, 64)),
    line('minor', MINOR, '#33505a', zoom(12.5, 0.8, 14, 2.6, 16, 8.5, 19, 36), { minzoom: 12.5 }),
    line('mid', MID, '#3d5f6b', zoom(9, 0.8, 14, 4.6, 16, 13, 19, 46)),
    line('main', MAIN, '#4c7358', zoom(5, 0.8, 12, 3.8, 16, 16, 19, 56)),
    { id: 'house', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 14, paint: { 'fill-color': '#22333b', 'fill-outline-color': '#31474f', 'fill-opacity': 0.95 } },
    { id: 'house-3d', type: 'fill-extrusion', source: 'omt', 'source-layer': 'building', minzoom: 15.5, paint: { 'fill-extrusion-color': '#263a42', 'fill-extrusion-height': zoom(15.5, 0, 17, 9, 19, 14), 'fill-extrusion-base': 0, 'fill-extrusion-opacity': 0.92 } },
    { id: 'street-name', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 13,
      layout: { 'symbol-placement': 'line', 'text-field': NAME, 'text-font': ['Noto Sans Bold'], 'text-size': zoom(13, 11.5, 16, 15, 19, 21) },
      paint: { 'text-color': '#e8f0e6', ...halo } },
    { id: 'poi', type: 'symbol', source: 'omt', 'source-layer': 'poi', minzoom: 14.5,
      filter: ['all', ['has', 'name'], ['<=', ['get', 'rank'], ['step', ['zoom'], 10, 15.5, 40, 16.5, 200]]],
      layout: { 'text-field': ['concat', '●\n', NAME], 'text-font': ['Noto Sans Regular'], 'text-size': 12.5, 'text-max-width': 8, 'text-anchor': 'top', 'text-padding': 6 },
      paint: { 'text-color': ['match', ['get', 'class'], ['hospital', 'doctors', 'pharmacy'], '#e88a8a', ['school', 'college', 'library'], '#9fd08a',
        ['restaurant', 'fast_food', 'cafe', 'bar', 'beer', 'bakery'], '#e0b36a', ['shop', 'grocery', 'clothing_store', 'mall'], '#8fc3d9', '#c9d6c4'], ...halo } },
    { id: 'ours', type: 'symbol', source: 'ours', minzoom: 14.5,
      layout: { 'text-field': ['concat', '●\n', ['get', 'n']], 'text-font': ['Noto Sans Regular'], 'text-size': 12.5, 'text-max-width': 8, 'text-anchor': 'top', 'text-padding': 5, 'symbol-sort-key': ['-', 0, ['get', 'q']] },
      paint: { 'text-color': ['get', 'c'], ...halo } },
    { id: 'area-name', type: 'symbol', source: 'omt', 'source-layer': 'place', filter: cls('suburb', 'quarter', 'neighbourhood'), minzoom: 12, maxzoom: 16,
      layout: { 'text-field': NAME, 'text-font': ['Noto Sans Regular'], 'text-size': 13, 'text-transform': 'uppercase', 'text-letter-spacing': 0.08 }, paint: { 'text-color': '#9db3a0', ...halo } },
    { id: 'city-name', type: 'symbol', source: 'omt', 'source-layer': 'place', filter: cls('city', 'town', 'village', 'state'), maxzoom: 14,
      layout: { 'text-field': NAME, 'text-font': ['Noto Sans Bold'], 'text-size': zoom(3, 10, 12, 18) }, paint: { 'text-color': '#f2f6ee', ...halo } },
  ],
};
