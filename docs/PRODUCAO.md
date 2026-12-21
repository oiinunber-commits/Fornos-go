# Checklist para colocar FORNOS GO em produção

- [x] Criar projeto Supabase em São Paulo (`gohrwjkaxjlqsqfahshn`).
- [x] Executar migrações SQL e revisar as policies RLS.
- [x] Configurar administrador.
- [ ] Trocar o Mercado Pago para produção: token novo e assinatura nova.
- [x] Criar bucket privado para documentos.
- [ ] Definir por quanto tempo guardar documentos (LGPD).
- [x] Implementar RPC segura para aceitar corrida sem duplicidade.
- [x] Implementar transições de corrida e trilha de auditoria.
- [x] Integrar provedor Pix (criação de cobrança, webhook assinado, conciliação e estorno).
- [ ] Testar o Pix com uma conta real do Mercado Pago.
- [ ] Definir o repasse aos motoristas: o Pix cai na conta da plataforma; `rides.driver_net` guarda quanto cabe a cada um, mas o pagamento a eles não é automático.
- [ ] Definir provedor de mapas/rotas, tiles, geocoding e limites.
- [x] Atualizar o Expo (SDK 57).
- [x] Implementar GPS em segundo plano com consentimento e notificação.
- [ ] Testar o GPS em aparelhos reais com a tela apagada (Xiaomi, Samsung e Motorola podem exigir liberar a bateria).
- [ ] Contratar um servidor de mapas (`EXPO_PUBLIC_TILE_URL`); o do OpenStreetMap serve só para testes.
- [ ] Configurar push notifications.
- [ ] Criar termos de uso, política de privacidade e canal de suporte.
- [ ] Testar segurança, carga, rede ruim, GPS falso, cancelamentos e disputas.
- [ ] Gerar APK/AAB assinado, testar em aparelhos e publicar na Play Store.

O backend está publicado; faltam as credenciais do Mercado Pago. A operação real começa depois desses itens.
