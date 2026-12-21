# Backend FORNOS GO

O app não grava direto nas tabelas de corridas, motoristas ou pagamentos: chama funções do banco que conferem quem está pedindo e o estado atual.

## Publicar
Precisa de Node.js 20+ e contas no Supabase e no Mercado Pago.

1. Crie o projeto em supabase.com, na região São Paulo.
2. Na raiz do repositório:
   ```bash
   npx supabase login
   npx supabase link --project-ref SEU_PROJETO
   npx supabase db push          # migrações
   ```
   Se já rodou a 0001 pelo SQL Editor, rode antes `npx supabase migration repair --status applied 0001`.
3. No Mercado Pago, em **Suas integrações**, crie o aplicativo e copie o Access Token. Comece com o de teste.
4. Em **Webhooks**, cadastre `https://SEU_PROJETO.supabase.co/functions/v1/pix-webhook`, marque **Pagamentos** e copie a assinatura secreta.
5. Copie `functions/.env.example` para `functions/.env` e preencha. Depois:
   ```bash
   npx supabase secrets set --env-file supabase/functions/.env
   npx supabase functions deploy
   ```
6. Troque a URL em `cron.sql` e rode no SQL Editor. Sem isso, estornos e corridas expiradas não são processados.
7. Em **Authentication**, confira que a confirmação de e-mail está ligada, exija senha de 8+ caracteres e configure um SMTP próprio.
8. Crie sua conta pelo app e promova-a no SQL Editor:
   ```sql
   update public.profiles set role='admin' where email='voce@exemplo.com';
   ```
9. Faça uma corrida de valor baixo com Pix real, pague, cancele e confirme o estorno antes de abrir ao público.

## Regras adotadas
| Tema | Regra |
|---|---|
| Aceitação | Um motorista por corrida, uma corrida ativa por motorista e por passageiro |
| Solicitação | Expira em 20 minutos sem motorista |
| Preço | Base + km (linha reta x fator de rota), fixo desde o pedido |
| Pix | Liberado quando o motorista chega; a viagem só começa com ele pago (editável no painel) |
| Cancelamento | Até o início da viagem, com devolução integral do Pix e sem taxa |
| Motorista | CNH e CRLV obrigatórios; reenviar o cadastro exige nova aprovação |

## Testes
Precisa de um Postgres local vazio (o banco `fornos_test` é apagado e recriado).
```bash
cd supabase/tests && npm install
TEST_PG_URL=postgres://postgres@127.0.0.1:5432/postgres npm test
```
O Mercado Pago é simulado. As Edge Functions e o Postgres são reais.
