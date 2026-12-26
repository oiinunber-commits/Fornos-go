begin;
-- Corrige o erro "mime type image/webp is not supported" ao enviar documento.
--
-- Alguns celulares salvam a foto da CNH, do CRLV e da selfie em WEBP ou
-- HEIC/HEIF, mas o cofre de documentos (bucket driver-documents) só aceitava
-- JPG, PNG e PDF. Aqui a gente só libera esses formatos de foto no mesmo
-- cofre privado: quem pode enviar e quem pode ver continua igualzinho,
-- nenhuma regra de segurança muda.
--
-- O aplicativo novo também converte essas fotos para JPG no próprio celular
-- antes de enviar, então o envio funciona mesmo antes de rodar este arquivo.
-- Rodar este arquivo deixa o servidor aceitando os formatos novos também,
-- inclusive para versões antigas do aplicativo.

update storage.buckets
set allowed_mime_types = (
  select array_agg(distinct m)
  from unnest(coalesce(allowed_mime_types, array[]::text[])
    || array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf']) as m
)
where id = 'driver-documents';

commit;
