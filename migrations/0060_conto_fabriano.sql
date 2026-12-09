-- Il conto della Compagnia degli Arcieri di Fabriano, già scritto: lo ha dato il fondatore dell'app.
-- Un conto già salvato a mano non si tocca (si riempie solo se manca o è vuoto).
insert into company_bank (company_id, holder, iban, updated_by)
select id, 'A.S.D. COMPAGNIA ARCIERI FABRIANO', 'IT24R0306921103100000007119', 'fondatore'
from companies
where slug = 'fabriano'
on conflict (company_id) do update
  set holder = excluded.holder, iban = excluded.iban, updated_by = excluded.updated_by, updated_at = now()
  where company_bank.iban = '';
