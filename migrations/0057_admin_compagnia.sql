-- Admin di compagnia: una persona per compagnia, nominata dal fondatore, che gestisce solo quella compagnia.
-- Sta sulla compagnia (non sull'iscritto): così è una sola per forza, e chi cambia compagnia perde l'incarico.
alter table companies add column if not exists admin_user_id text;
