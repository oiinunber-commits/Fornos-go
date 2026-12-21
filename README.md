# FORNOS GO — base de produção

Monorepo inicial para a plataforma de mobilidade urbana FORNOS GO, com:
- `apps/mobile`: aplicativo Expo/React Native para passageiro e motorista.
- `apps/admin`: painel administrativo web.
- `supabase`: esquema PostgreSQL, políticas RLS e função de cálculo de tarifa.

## Importante
Este repositório é uma base de implementação real, não um serviço já hospedado. Para operar com usuários reais, configure um projeto Supabase, as variáveis de ambiente, domínio, provedor Pix, mapas e processo de publicação Android. Não coloque chaves secretas no aplicativo.

## Requisitos
- Node.js 20+
- npm 10+
- Conta Supabase
- Android Studio/EAS Build para gerar APK/AAB

## 1. Backend
Siga `supabase/README.md`: banco, documentos, Pix e agendamentos.
Nos `.env` dos apps use a **Project URL** e a chave **publishable** (`sb_publishable_...`). A chave `sb_secret_...` nunca vai em app.

## 2. Aplicativo Android
```bash
cd apps/mobile
cp .env.example .env
npm install
npx expo start
```
Para gerar build Android:
```bash
npx eas-cli build:configure
npx eas-cli build --platform android --profile preview
```
O perfil `preview` gera APK instalável quando configurado no EAS.

## 3. Painel administrativo
```bash
cd apps/admin
cp .env.example .env
npm install
npm run dev
```
O primeiro usuário administrador deve ser promovido manualmente por um operador confiável no SQL Editor:
```sql
update public.profiles set role = 'admin' where id = '<UUID_DO_USUARIO>';
```
Nunca disponibilize cadastro público de administrador.

## 4. Integrações externas necessárias
- **Pix:** implementado com Mercado Pago nas Edge Functions. Falta a sua conta e os segredos.
- **Mapas:** o app encontra endereços pelo serviço do próprio Android e abre o Google Maps para navegar. A distância é linha reta x fator de rota (1,30, editável no painel), não a rota real.
- **GPS em segundo plano:** requer permissões Android, declaração de uso e testes em aparelhos reais.
- **Notificações:** configurar Expo Push Notifications e armazenar tokens.
- **Documentos:** bucket privado criado pela migração 0002.
- **Publicação:** política de privacidade, termos, suporte, conta Google Play e revisão de permissões.

## Modelo operacional inicial
O valor é sempre calculado no banco e confirmado pelo passageiro antes do pedido. O app consulta o andamento a cada 5 a 6 segundos. Para produção, implemente também antifraude, monitoramento, suporte e revisão jurídica/tributária.

## Perfis
- `passenger`: solicita e acompanha suas corridas.
- `driver`: envia cadastro e documentos, aguarda aprovação, fica online e aceita corridas.
- `admin`: aprova motoristas, configura tarifas e consulta operações.
