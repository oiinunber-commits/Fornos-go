begin;
-- Taxa fixa do app baixada para R$ 0,50 por corrida (decisão do dono em
-- 2026-12-26, no lançamento em Paragominas). Continua cobrada do passageiro
-- dentro do preço total: o passageiro vê só o preço final, o motorista recebe
-- a corrida cheia e a plataforma fica com R$ 0,50.
-- Exemplo: corrida de R$ 10,00 -> passageiro paga R$ 10,50, motorista fica
-- com R$ 10,00 e a plataforma fica com R$ 0,50. Crédito de R$ 10,00 cobre
-- 20 corridas.
-- Corridas já pedidas não mudam: cada corrida guarda a taxa vigente quando
-- foi pedida (rides.app_fee).

alter table public.platform_settings alter column app_fee set default 0.50;
update public.platform_settings set app_fee = 0.50 where id = 1;

commit;
