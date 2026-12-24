#!/bin/sh
# Gera a versão do iPhone (abre no Safari). Uso: sh web/montar.sh PASTA_DE_SAIDA
set -e
app=$(cd "$(dirname "$0")/.." && pwd); out=$(mkdir -p "$1" && cd "$1" && pwd); tmp=${TMP_WEB:-$(mktemp -d)}
cp -r "$app/App.js" "$app/index.js" "$app/src" "$app/assets" "$app/package.json" "$tmp/"
[ -d "$tmp/node_modules/react-native-web" ] || (cd "$tmp" && npm i --no-audit --no-fund react-dom@19.2.3 react-native-web@^0.21.4 @expo/metro-runtime@~57.0.0)
node -e "const a=require('$app/app.json');a.expo.platforms=['web'];delete a.expo.plugins;a.expo.experiments={baseUrl:'/Fornos-go/app'};a.expo.web={bundler:'metro',output:'single'};require('fs').writeFileSync('$tmp/app.json',JSON.stringify(a))"
cd "$tmp" && rm -rf dist && npx expo export -p web --clear && rm -rf "$out"/* && cp -r dist/_expo dist/assets "$out/" && cp "$app/web/"*.webmanifest "$app/assets/icon.png" "$out/"
js=$(grep -o '/Fornos-go/app/_expo/[^"]*\.js' dist/index.html | head -1)
echo "<!doctype html><title>Mapa</title>" > "$out/vazio.html"
sed "s#__JS__#$js#" "$app/web/pagina.html" > "$out/index.html"
