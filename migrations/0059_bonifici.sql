-- Bonifico alla compagnia già compilato: l'app prepara beneficiario, IBAN, importo e causale; il pagamento lo fa
-- l'arciere nella app della sua banca. Il conto lo scrive chi guida la compagnia (presidente o admin).
create table if not exists company_bank (
  company_id integer primary key references companies (id) on delete cascade,
  holder text not null default '',
  iban text not null default '',
  updated_by text not null default '',
  updated_at timestamptz not null default now()
);

-- Importi da versare alla compagnia: quota, iscrizione a una gara, evento
create table if not exists company_fees (
  id serial primary key,
  company_id integer not null references companies (id) on delete cascade,
  title text not null,
  amount_cents integer not null,
  due_on date,
  closed boolean not null default false,
  created_by text not null,
  created_at timestamptz not null default now()
);
create index if not exists company_fees_company on company_fees (company_id, closed);

-- Chi dice di aver pagato (declared_at) e chi è stato confermato da chi guida la compagnia (confirmed_at)
create table if not exists company_fee_payments (
  fee_id integer not null references company_fees (id) on delete cascade,
  user_id text not null,
  declared_at timestamptz,
  confirmed_at timestamptz,
  confirmed_by text,
  primary key (fee_id, user_id)
);
