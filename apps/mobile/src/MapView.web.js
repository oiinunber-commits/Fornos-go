import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

/** O mapa no navegador (iPhone): a mesma página, dentro de um iframe. */
export const WebView = forwardRef(({ source, onMessage }, ref) => {
  const frame = useRef(null), heard = useRef(onMessage); heard.current = onMessage;
  useImperativeHandle(ref, () => ({ injectJavaScript: (code) => frame.current?.contentWindow.eval(code), reload() {} }));
  useEffect(() => {
    const listen = (e) => { if (e.source === frame.current?.contentWindow && typeof e.data === 'string' && e.data[0] === '{') heard.current({ nativeEvent: { data: e.data } }); };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, []);
  // escreve a página em um arquivo do próprio site: o mapa carrega em segundo plano sem restrição
  const html = source.html.replace('<head>', '<head><script>window.ReactNativeWebView={postMessage:function(d){parent.postMessage(d,"*")}}</script>');
  const done = useRef(false);
  const fill = () => { if (done.current) return; done.current = true; const d = frame.current.contentWindow.document; d.open(); d.write(html); d.close(); };
  return <iframe ref={frame} title="Mapa" src="vazio.html" onLoad={fill} style={{ border: 0, position: 'absolute', width: '100%', height: '100%' }} />;
});
