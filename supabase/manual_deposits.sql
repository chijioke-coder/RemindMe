-- PaBs Media: pay by normal bank transfer (owner approves) + mute buttons for the gateway and for bank transfer.
-- Run this once in Supabase -> SQL Editor. It is safe to run again.

-- 1. the two mute switches (true = on) ---------------------------------------------------
alter table app_settings add column if not exists gateway_enabled boolean not null default true;
alter table app_settings add column if not exists bank_transfer_enabled boolean not null default true;

-- 2. the bank accounts customers pay into (one is picked at random each time) --------------
create table if not exists manual_bank_accounts (
  id serial primary key,
  bank text not null,
  account_number text not null,
  account_name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table manual_bank_accounts enable row level security;   -- no policies: only the server can touch it
revoke all on manual_bank_accounts from anon, authenticated;

insert into manual_bank_accounts (bank, account_number, account_name)
select * from (values
  ('Moniepoint', '8132347793', 'Chima Chisom'),
  ('Opay',       '8132347793', 'Chima Chisom'),
  ('Kuda',       '2044660394', 'Chima Abraham')
) v(bank, account_number, account_name)
where not exists (select 1 from manual_bank_accounts);

-- 3. the deposits ---------------------------------------------------------------------------
create table if not exists manual_deposits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  amount_kobo bigint not null check (amount_kobo > 0),
  bank text not null,
  account_number text not null,
  account_name text not null,
  reference text not null unique,
  status text not null default 'awaiting' check (status in ('awaiting', 'processing', 'approved', 'rejected', 'cancelled')),
  created_at timestamptz not null default now(),
  paid_at timestamptz,          -- when the customer pressed "I have made the transfer"
  decided_at timestamptz,
  decided_by uuid references profiles(id) on delete set null
);
create index if not exists manual_deposits_status on manual_deposits (status, created_at desc);
create index if not exists manual_deposits_user on manual_deposits (user_id, created_at desc);
alter table manual_deposits enable row level security;       -- no policies: only the server can touch it
revoke all on manual_deposits from anon, authenticated;

-- 4. create a deposit: picks a random account, at most 3 open ones per customer ------------------
create or replace function public.create_manual_deposit(p_user uuid, p_amount bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a manual_bank_accounts; d manual_deposits; ref text; n int; tries int := 0;
begin
  if p_amount < 50000 or p_amount > 500000000 then raise exception 'bad_amount'; end if;
  select count(*) into n from manual_deposits where user_id = p_user and status in ('awaiting', 'processing');
  if n >= 3 then raise exception 'too_many_open'; end if;
  select * into a from manual_bank_accounts where is_active order by random() limit 1;
  if not found then raise exception 'no_account'; end if;
  loop
    ref := 'PB' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
    begin
      insert into manual_deposits (user_id, amount_kobo, bank, account_number, account_name, reference)
      values (p_user, p_amount, a.bank, a.account_number, a.account_name, ref) returning * into d;
      exit;
    exception when unique_violation then
      tries := tries + 1;
      if tries > 5 then raise; end if;
    end;
  end loop;
  return to_jsonb(d);
end $$;

-- 5. approve: credits the wallet once (re-using credit_topup, so history and reports stay right) ----
-- p_amount (kobo) is optional: use it when the customer really sent a different amount.
create or replace function public.approve_manual_deposit(p_id uuid, p_admin uuid, p_amount bigint default null)
returns boolean language plpgsql security definer set search_path = public as $$
declare d manual_deposits; ref text;
begin
  select * into d from manual_deposits where id = p_id for update;
  if not found then raise exception 'not_found'; end if;
  if d.status = 'approved' then return false; end if;          -- already done: never credit twice
  if p_amount is not null then
    if p_amount < 50000 or p_amount > 500000000 then raise exception 'bad_amount'; end if;
    d.amount_kobo := p_amount;
  end if;
  ref := 'manual_' || d.id::text;
  insert into topups (reference, user_id, amount_kobo) values (ref, d.user_id, d.amount_kobo)
    on conflict (reference) do nothing;
  perform credit_topup(ref, d.amount_kobo);
  update manual_deposits set status = 'approved', amount_kobo = d.amount_kobo, decided_at = now(), decided_by = p_admin where id = p_id;
  insert into activity_log (actor_id, action, meta)
    values (p_admin, 'deposit.approved', jsonb_build_object('deposit', d.id, 'user', d.user_id, 'amount_kobo', d.amount_kobo, 'reference', d.reference));
  return true;
end $$;

create or replace function public.reject_manual_deposit(p_id uuid, p_admin uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare d manual_deposits;
begin
  select * into d from manual_deposits where id = p_id for update;
  if not found then raise exception 'not_found'; end if;
  if d.status in ('approved', 'rejected') then return false; end if;
  update manual_deposits set status = 'rejected', decided_at = now(), decided_by = p_admin where id = p_id;
  insert into activity_log (actor_id, action, meta)
    values (p_admin, 'deposit.rejected', jsonb_build_object('deposit', d.id, 'user', d.user_id, 'amount_kobo', d.amount_kobo, 'reference', d.reference));
  return true;
end $$;

revoke all on function public.create_manual_deposit(uuid, bigint) from public, anon, authenticated;
revoke all on function public.approve_manual_deposit(uuid, uuid, bigint) from public, anon, authenticated;
revoke all on function public.reject_manual_deposit(uuid, uuid) from public, anon, authenticated;
grant execute on function public.create_manual_deposit(uuid, bigint) to service_role;
grant execute on function public.approve_manual_deposit(uuid, uuid, bigint) to service_role;
grant execute on function public.reject_manual_deposit(uuid, uuid) to service_role;
