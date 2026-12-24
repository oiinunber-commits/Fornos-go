// Mapa escuro próprio do FORNOS GO sobre os dados do OpenStreetMap (esquema OpenMapTiles),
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
const halo = { 'text-halo-color': '#0c0e10', 'text-halo-width': 1.6 };

export const MAP_STYLE = {
  version: 8,
  glyphs: `${T}/fonts/{fontstack}/{range}.pbf`,
  sources: { omt: { type: 'vector', url: `${T}/planet`, attribution: '© OpenMapTiles © OpenStreetMap' },
    ours: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': '#111214' } },
    { id: 'green', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: cls('wood', 'grass'), paint: { 'fill-color': '#11251a', 'fill-opacity': 0.8 } },
    { id: 'park', type: 'fill', source: 'omt', 'source-layer': 'park', paint: { 'fill-color': '#132d1f' } },
    { id: 'places', type: 'fill', source: 'omt', 'source-layer': 'landuse', filter: cls('school', 'hospital', 'stadium', 'university'), paint: { 'fill-color': '#18191c' } },
    { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': '#10203f' } },
    { id: 'river', type: 'line', source: 'omt', 'source-layer': 'waterway', paint: { 'line-color': '#10203f', 'line-width': zoom(10, 1, 18, 8) } },
    line('path', cls('path'), '#26282c', zoom(14, 0.6, 19, 5), { minzoom: 14 }),
    line('minor-edge', MINOR, '#0a0b0c', zoom(13, 1.4, 16, 8.5, 19, 35), { minzoom: 13 }),
    line('mid-edge', MID, '#0a0b0c', zoom(10, 1.2, 14, 5.6, 16, 13, 19, 45)),
    line('main-edge', MAIN, '#0a0b0c', zoom(6, 1, 12, 4.6, 16, 16, 19, 54)),
    line('minor', MINOR, '#363940', zoom(12.5, 0.6, 14, 2, 16, 6.5, 19, 30), { minzoom: 12.5 }),
    line('mid', MID, '#50545c', zoom(9, 0.6, 14, 3.6, 16, 10, 19, 38)),
    line('main', MAIN, '#777c86', zoom(5, 0.6, 12, 3, 16, 13, 19, 46)),
    { id: 'house', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 15, paint: { 'fill-color': '#1b1c1f' } },
    { id: 'street-name', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 13.5,
      layout: { 'symbol-placement': 'line', 'text-field': NAME, 'text-font': ['Noto Sans Bold'], 'text-size': zoom(13.5, 11, 16, 14, 19, 20) },
      paint: { 'text-color': '#e6e7ea', ...halo } },
    { id: 'poi', type: 'symbol', source: 'omt', 'source-layer': 'poi', minzoom: 15,
      filter: ['all', ['has', 'name'], ['<=', ['get', 'rank'], ['step', ['zoom'], 6, 16, 20, 17, 200]]],
      layout: { 'text-field': ['concat', '●\n', NAME], 'text-font': ['Noto Sans Regular'], 'text-size': 12.5, 'text-max-width': 8, 'text-anchor': 'top', 'text-padding': 6 },
      paint: { 'text-color': ['match', ['get', 'class'], ['hospital', 'doctors', 'pharmacy'], '#ff8f8f', ['school', 'college', 'library'], '#9fe0a4',
        ['restaurant', 'fast_food', 'cafe', 'bar', 'beer', 'bakery'], '#ffbf73', ['shop', 'grocery', 'clothing_store', 'mall'], '#9ad4ee', '#d0cbc3'], ...halo } },
    { id: 'ours', type: 'symbol', source: 'ours', minzoom: 15,
      layout: { 'text-field': ['concat', '●\n', ['get', 'n']], 'text-font': ['Noto Sans Regular'], 'text-size': 12.5, 'text-max-width': 8, 'text-anchor': 'top', 'text-padding': 5, 'symbol-sort-key': ['-', 0, ['get', 'q']] },
      paint: { 'text-color': ['get', 'c'], ...halo } },
    { id: 'area-name', type: 'symbol', source: 'omt', 'source-layer': 'place', filter: cls('suburb', 'quarter', 'neighbourhood'), minzoom: 12, maxzoom: 16,
      layout: { 'text-field': NAME, 'text-font': ['Noto Sans Regular'], 'text-size': 13, 'text-transform': 'uppercase', 'text-letter-spacing': 0.08 }, paint: { 'text-color': '#a9b0b6', ...halo } },
    { id: 'city-name', type: 'symbol', source: 'omt', 'source-layer': 'place', filter: cls('city', 'town', 'village', 'state'), maxzoom: 14,
      layout: { 'text-field': NAME, 'text-font': ['Noto Sans Bold'], 'text-size': zoom(3, 10, 12, 18) }, paint: { 'text-color': '#ffffff', ...halo } },
  ],
};
