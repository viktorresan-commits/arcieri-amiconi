-- La compagnia può avere anche un link PayPal.Me o Revolut.me: sulla scheda della gara compare «Paga con …».
alter table company_bank add column if not exists paypal text not null default '';
alter table company_bank add column if not exists revolut text not null default '';
