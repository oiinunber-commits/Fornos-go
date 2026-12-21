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
const NAME = ['coalesce', ['get', 'name:pt'], ['get', 'name']];
const halo = { 'text-halo-color': '#0c0e10', 'text-halo-width': 1.6 };

export const MAP_STYLE = {
  version: 8,
  glyphs: `${T}/fonts/{fontstack}/{range}.pbf`,
  sources: { omt: { type: 'vector', url: `${T}/planet`, attribution: '© OpenMapTiles © OpenStreetMap' } },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': '#15181b' } },
    { id: 'green', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: cls('wood', 'grass'), paint: { 'fill-color': '#17251d', 'fill-opacity': 0.8 } },
    { id: 'park', type: 'fill', source: 'omt', 'source-layer': 'park', paint: { 'fill-color': '#1a2c21' } },
    { id: 'places', type: 'fill', source: 'omt', 'source-layer': 'landuse', filter: cls('school', 'hospital', 'stadium', 'university'), paint: { 'fill-color': '#222428' } },
    { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': '#16303f' } },
    { id: 'river', type: 'line', source: 'omt', 'source-layer': 'waterway', paint: { 'line-color': '#1b3b4e', 'line-width': zoom(10, 1, 18, 8) } },
    line('path', cls('path'), '#3a4046', zoom(14, 0.6, 19, 5), { minzoom: 14 }),
    line('minor-edge', MINOR, '#0c0e10', zoom(13, 1.6, 16, 11, 19, 42), { minzoom: 13 }),
    line('mid-edge', MID, '#0c0e10', zoom(10, 1.2, 14, 7, 16, 16, 19, 54)),
    line('main-edge', MAIN, '#0c0e10', zoom(6, 1, 12, 5, 16, 20, 19, 64)),
    line('minor', MINOR, '#4a5259', zoom(12.5, 0.5, 14, 2.4, 16, 8.5, 19, 36), { minzoom: 12.5 }),
    line('mid', MID, '#66707a', zoom(9, 0.6, 14, 4.6, 16, 13, 19, 46)),
    line('main', MAIN, '#8b7355', zoom(5, 0.6, 12, 3.4, 16, 16, 19, 54)),
    { id: 'house', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 14, maxzoom: 15.5, paint: { 'fill-color': '#2b3035' } },
    { id: 'house3d', type: 'fill-extrusion', source: 'omt', 'source-layer': 'building', minzoom: 15.5,
      paint: { 'fill-extrusion-color': '#343a40', 'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 5],
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': 0.92 } },
    { id: 'street-name', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 13.5,
      layout: { 'symbol-placement': 'line', 'text-field': NAME, 'text-font': ['Noto Sans Bold'], 'text-size': zoom(13.5, 11, 16, 14, 19, 20) },
      paint: { 'text-color': '#f2f2f2', ...halo } },
    { id: 'poi', type: 'symbol', source: 'omt', 'source-layer': 'poi', minzoom: 15,
      filter: ['all', ['has', 'name'], ['<=', ['get', 'rank'], ['step', ['zoom'], 6, 16, 20, 17, 200]]],
      layout: { 'text-field': ['concat', '●\n', NAME], 'text-font': ['Noto Sans Regular'], 'text-size': 12.5, 'text-max-width': 8, 'text-anchor': 'top', 'text-padding': 6 },
      paint: { 'text-color': ['match', ['get', 'class'], ['hospital', 'doctors', 'pharmacy'], '#ff8f8f', ['school', 'college', 'library'], '#9fe0a4',
        ['restaurant', 'fast_food', 'cafe', 'bar', 'beer', 'bakery'], '#ffbf73', ['shop', 'grocery', 'clothing_store', 'mall'], '#9ad4ee', '#d0cbc3'], ...halo } },
    { id: 'area-name', type: 'symbol', source: 'omt', 'source-layer': 'place', filter: cls('suburb', 'quarter', 'neighbourhood'), minzoom: 12, maxzoom: 16,
      layout: { 'text-field': NAME, 'text-font': ['Noto Sans Regular'], 'text-size': 13, 'text-transform': 'uppercase', 'text-letter-spacing': 0.08 }, paint: { 'text-color': '#a9b0b6', ...halo } },
    { id: 'city-name', type: 'symbol', source: 'omt', 'source-layer': 'place', filter: cls('city', 'town', 'village', 'state'), maxzoom: 14,
      layout: { 'text-field': NAME, 'text-font': ['Noto Sans Bold'], 'text-size': zoom(3, 10, 12, 18) }, paint: { 'text-color': '#ffffff', ...halo } },
  ],
};
