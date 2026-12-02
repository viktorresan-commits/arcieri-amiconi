-- Frecce dichiarate: per un allenamento già fatto l'arciere può segnare solo quante frecce ha tirato,
-- senza metterle sul bersaglio. Contano in tutti i conteggi delle frecce tirate (esperienza, classifiche,
-- riepiloghi), mai nella media o nei punti. Vuoto = contano solo le frecce segnate.
alter table sessions add column if not exists arrows_declared integer
  check (arrows_declared is null or arrows_declared between 1 and 60000);
