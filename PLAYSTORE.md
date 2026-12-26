# AEL na Play Store — guia simples

O arquivo para lançar na Play Store já fica salvo aqui no GitHub, sempre atualizado:

**Baixar o arquivo da Play Store (.aab):**
https://github.com/oiinunber-commits/AEL-APP/releases/download/playstore/ael-playstore.aab

Esse arquivo é o **AAB assinado** do app AEL, gerado automaticamente toda vez que o app é atualizado (junto com o APK do site). A Play Store não aceita APK para app novo — ela pede esse arquivo `.aab`.

## Passo a passo para lançar

1. **Criar a conta de desenvolvedor** no Google Play Console: https://play.google.com/console
   - Custa **US$ 25 uma única vez** (não é mensalidade).
   - Precisa de documento de identidade para confirmar a conta.
2. **Baixar o arquivo `.aab`** no link acima.
3. No Play Console, tocar em **Criar app**:
   - Nome do app: **AEL** (ou AEL Corridas)
   - Idioma: Português (Brasil)
   - Tipo: App — Gratuito
4. **Enviar o arquivo**: em "Produção" (ou primeiro em "Teste interno" para testar), criar uma nova versão e enviar o `ael-playstore.aab`.
   - Aceite o **Play App Signing** (assinatura do Google) quando ele oferecer — é o padrão e é seguro.
5. **Preencher a ficha da loja** (página do app na Play Store):
   - Descrição curta e descrição completa (corrida de moto, carro e entrega em Paragominas, preço fechado, Pix ou dinheiro).
   - Ícone do app (o verde musgo com AEL) e imagem de destaque.
   - Capturas de tela do app (pelo menos 2, tiradas do celular).
   - Categoria: Mapas e navegação (ou Transporte).
   - E-mail de contato.
6. **Política de privacidade** (obrigatória): usar o link que já está no ar:
   https://oiinunber-commits.github.io/AEL-APP/privacidade.html
7. **Questionários obrigatórios** do Play Console: classificação de conteúdo, público-alvo, segurança dos dados (o app usa localização, foto/documentos do motorista e dados de conta) e declaração de permissões.
8. **Enviar para revisão** e aguardar a aprovação do Google (pode levar alguns dias na primeira vez).

## Avisos importantes

- **Guarde a chave de assinatura.** O app é assinado com a chave guardada no segredo `CHAVE_APP` deste repositório (alias `fornosgo`). Não apague esse segredo e guarde uma cópia da chave em lugar seguro. Sem ela, não dá para atualizar o app depois.
- **Não mude o pacote do app** (`br.com.fornosgo.app`). É o "CPF" do app na Play Store; se mudar, vira outro app.
- **Cada atualização nova** enviada para a Play Store precisa de um número de versão (`versionCode`) maior que o anterior. Isso já é feito a cada atualização do app aqui no GitHub — é só baixar o `.aab` novo no link fixo acima e enviar.
- Conta nova de pessoa física pode precisar de um **teste fechado com testadores por alguns dias** antes de liberar para todo mundo (regra atual do Google). O Play Console avisa na hora se precisar.
- O APK do site/QR Code continua funcionando do mesmo jeito; lançar na Play Store não quebra nada.
