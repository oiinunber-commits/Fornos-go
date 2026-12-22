import { Alert, Linking } from 'react-native';

// O navegador não tem o aviso com botões do celular: este faz o mesmo papel.
Alert.alert = (title, text, buttons) => {
  const el = (tag, css, content) => { const x = document.createElement(tag); x.style.cssText = css; if (content) x.textContent = content; return x; };
  const back = el('div', 'position:fixed;inset:0;background:#000a;display:flex;align-items:center;justify-content:center;z-index:9999;padding:24px;font-family:-apple-system,system-ui,sans-serif');
  const box = el('div', 'background:#222;color:#fff;border-radius:18px;padding:20px;max-width:360px;width:100%;box-sizing:border-box');
  box.setAttribute('role', 'alertdialog'); box.setAttribute('aria-label', title);
  box.append(el('div', 'font-weight:800;font-size:18px', title));
  if (text) box.append(el('div', 'color:#bbb;margin-top:8px;line-height:1.4;font-size:16px', text));
  (buttons?.length ? buttons : [{ text: 'OK' }]).forEach((b, i, all) => {
    const main = i === all.length - 1;
    const bt = el('button', `display:block;width:100%;margin-top:${i ? 8 : 18}px;padding:14px;border:0;border-radius:12px;font:700 16px system-ui;color:#fff;background:${main ? '#e52332' : '#3a3a3a'}`, b.text);
    bt.onclick = () => { back.remove(); b.onPress?.(); };
    box.append(bt);
  });
  back.append(box); document.body.append(back);
};
// Abrir em outra aba depois de uma espera é barrado pelo Safari; ir direto funciona.
Linking.openURL = async (url) => { window.location.href = url; };
