-- Phoenix ONE exclusivo: edição administrativa de expediente e trilha de auditoria.
-- Aplicado via Supabase Management Migration: phoenix_one_calendar_overrides_20261214.
create table if not exists phoenix_one.calendar_overrides (
 day date primary key,
 kind text not null check (kind in ('open','closed')),
 starts_at time without time zone,
 ends_at time without time zone,
 reason text not null check (char_length(btrim(reason)) between 3 and 140),
 updated_by uuid not null,
 updated_at timestamptz not null default now(),
 constraint phoenix_calendar_window_valid check (
  (kind='closed' and starts_at is null and ends_at is null)
  or (kind='open' and starts_at is not null and ends_at is not null and starts_at < ends_at)
 )
);
comment on table phoenix_one.calendar_overrides is 'Calendário operacional Phoenix ONE, sem acesso direto pelo Data API';
alter table phoenix_one.calendar_overrides enable row level security;
revoke all on phoenix_one.calendar_overrides from public,anon,authenticated;
create table if not exists phoenix_one.calendar_override_audit (
 id bigint generated always as identity primary key,
 day date not null,
 action text not null check (action in ('insert','update','delete')),
 before_value jsonb,
 after_value jsonb,
 changed_at timestamptz not null default now()
);
alter table phoenix_one.calendar_override_audit enable row level security;
revoke all on phoenix_one.calendar_override_audit from public,anon,authenticated;
create or replace function phoenix_one.log_calendar_override()
returns trigger language plpgsql security definer
set search_path = pg_catalog,phoenix_one
as $$
begin
 if tg_op='INSERT' then
  insert into phoenix_one.calendar_override_audit(day,action,before_value,after_value)
  values(new.day,'insert',null,to_jsonb(new));
  return new;
 elsif tg_op='UPDATE' then
  insert into phoenix_one.calendar_override_audit(day,action,before_value,after_value)
  values(new.day,'update',to_jsonb(old),to_jsonb(new));
  return new;
 else
  insert into phoenix_one.calendar_override_audit(day,action,before_value,after_value)
  values(old.day,'delete',to_jsonb(old),null);
  return old;
 end if;
end; $$;
revoke all on function phoenix_one.log_calendar_override() from public,anon,authenticated;
drop trigger if exists trg_calendar_override_audit on phoenix_one.calendar_overrides;
create trigger trg_calendar_override_audit after insert or update or delete
on phoenix_one.calendar_overrides for each row
execute function phoenix_one.log_calendar_override();
