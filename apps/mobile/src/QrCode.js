import React, { memo, useMemo } from 'react';
import { View } from 'react-native';
import qrcode from './lib/qrcode';

/** QR Code desenhado no próprio celular: funciona sem internet. */
export default memo(function QrCode({ text, size = 230 }) {
  const rows = useMemo(() => {
    const q = qrcode(0, 'M'); q.addData(text); q.make();
    const n = q.getModuleCount();
    return Array.from({ length: n }, (_, y) => { // junta quadradinhos vizinhos da mesma cor
      const runs = [];
      for (let x = 0; x < n; x++) { const d = q.isDark(y, x), last = runs[runs.length - 1]; last && last[0] === d ? last[1]++ : runs.push([d, 1]); }
      return runs;
    });
  }, [text]);
  const cell = Math.floor(size / (rows.length + 8)), side = cell * (rows.length + 8);
  return (
    <View accessibilityRole="image" accessibilityLabel="QR Code do Pix" style={{ width: side, height: side, padding: cell * 4, backgroundColor: '#fff', borderRadius: 10, alignSelf: 'center', marginVertical: 10 }}>
      {rows.map((runs, y) => <View key={y} style={{ flexDirection: 'row', height: cell }}>{runs.map(([d, w], i) => <View key={i} style={{ width: w * cell, height: cell, backgroundColor: d ? '#000' : '#fff' }} />)}</View>)}
    </View>
  );
});
