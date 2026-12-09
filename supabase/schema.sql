-- รันทั้งไฟล์ใน Supabase > SQL Editor

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text,
  role text not null default 'user' check (role in ('user','tech','admin'))
);

create table tickets (
  id bigint generated always as identity primary key,
  category text not null check (category in ('IT','อาคาร')),
  title text not null,
  location text,
  reporter_name text,
  phone text,
  priority text not null default 'ปกติ',
  description text,
  status text not null default 'รอรับเรื่อง',
  assignee text,
  reporter_id uuid not null references auth.users default auth.uid(),
  created_at timestamptz not null default now()
);

create table pm_plans (
  id bigint generated always as identity primary key,
  category text not null check (category in ('IT','อาคาร')),
  asset text not null,
  task text not null,
  freq_days int not null check (freq_days > 0),
  last_done date not null,
  owner text
);

create table pm_logs (
  id bigint generated always as identity primary key,
  plan_id bigint not null references pm_plans on delete cascade,
  done_at date not null default current_date,
  done_by uuid default auth.uid()
);

-- สร้างโปรไฟล์อัตโนมัติเมื่อมีผู้ใช้สมัคร
create function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.email));
  return new;
end; $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

create function is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role in ('tech','admin'));
$$;

alter table profiles enable row level security;
alter table tickets  enable row level security;
alter table pm_plans enable row level security;
alter table pm_logs  enable row level security;

create policy "read own profile" on profiles for select using (id = auth.uid() or is_staff());

create policy "read tickets" on tickets for select using (reporter_id = auth.uid() or is_staff());
create policy "create ticket" on tickets for insert with check (reporter_id = auth.uid());
create policy "staff update ticket" on tickets for update using (is_staff()) with check (is_staff());

create policy "staff pm plans" on pm_plans for all using (is_staff()) with check (is_staff());
create policy "staff pm logs"  on pm_logs  for all using (is_staff()) with check (is_staff());

-- อัปเดตสถานะแบบเรียลไทม์
alter publication supabase_realtime add table tickets;

-- ตั้งผู้ดูแลระบบคนแรก (เปลี่ยนอีเมลก่อนรัน หลังจากสมัครผ่านหน้าเว็บแล้ว)
-- update profiles set role = 'admin' where id = (select id from auth.users where email = 'you@example.com');
-- ตั้งช่าง: เปลี่ยน role เป็น 'tech' ด้วยวิธีเดียวกัน
