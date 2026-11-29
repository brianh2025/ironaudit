-- Ironaudit 公司通用版：改用 Google 帳號登入（取代公司存取碼／管理員碼）
-- 身分取自 Supabase Auth 登入的帳號（auth.users 中 email 已驗證者），再比對 ironaudit_members 名單。
-- 舊的 p_code／p_admin 版本函式暫時保留（其他未合併分支的預覽站仍在用），本版合併後另行移除。

create table if not exists ironaudit_members (
  email text primary key check (email = lower(email) and position('@' in email) > 1),
  role text not null check (role in ('member', 'admin')),
  added_at timestamptz not null default now(),
  added_by text not null default ''
);
alter table ironaudit_members enable row level security;
revoke all on ironaudit_members from public, anon, authenticated;

-- 目前登入者的已驗證 email（未登入回傳 null）
create or replace function ironaudit_email() returns text language sql stable security definer set search_path = public as $$
  select lower(email) from auth.users where id = auth.uid() and email_confirmed_at is not null
$$;

-- 驗證登入與名單，回傳 email；p_admin＝需要管理員
create or replace function ironaudit_auth(p_admin boolean default false) returns text language plpgsql stable security definer set search_path = public as $$
declare e text := ironaudit_email(); r text;
begin
  if e is null then raise exception 'not signed in' using errcode = '28000'; end if;
  select role into r from ironaudit_members where email = e;
  if r is null then raise exception 'not a member' using errcode = '28000'; end if;
  if p_admin and r <> 'admin' then raise exception 'not admin' using errcode = '28000'; end if;
  return e;
end $$;

create or replace function ironaudit_whoami() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare e text := ironaudit_email();
begin
  if e is null then return null; end if;
  return jsonb_build_object('email', e, 'role', (select role from ironaudit_members where email = e));
end $$;

create or replace function ironaudit_list() returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform ironaudit_auth();
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'version', version, 'updated_at', updated_at)) from ironaudit_projects), '[]'::jsonb);
end $$;

create or replace function ironaudit_pull(p_id text) returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  perform ironaudit_auth();
  select jsonb_build_object('doc', doc, 'version', version) into r from ironaudit_projects where id = p_id;
  if r is null then raise exception 'project not found'; end if;
  return r;
end $$;

create or replace function ironaudit_version(p_id text) returns integer language plpgsql security definer set search_path = public as $$
begin perform ironaudit_auth(); return (select version from ironaudit_projects where id = p_id); end $$;

create or replace function ironaudit_save(p_id text, p_name text, p_doc jsonb, p_base integer) returns jsonb language plpgsql security definer set search_path = public as $$
declare v integer;
begin
  perform ironaudit_auth();
  if p_base = 0 then
    insert into ironaudit_projects(id, name, doc, version) values (p_id, p_name, p_doc, 1) on conflict (id) do nothing returning version into v;
  else
    update ironaudit_projects set name = p_name, doc = p_doc, version = version + 1, updated_at = now() where id = p_id and version = p_base returning version into v;
  end if;
  if v is null then select version into v from ironaudit_projects where id = p_id; return jsonb_build_object('ok', false, 'version', v); end if;
  return jsonb_build_object('ok', true, 'version', v);
end $$;

create or replace function ironaudit_delete(p_id text) returns jsonb language plpgsql security definer set search_path = public as $$
declare e text := ironaudit_auth(); a bigint; n text;
begin
  insert into ironaudit_archive(project_id, name, doc, version, updated_at, reason, actor)
    select id, name, doc, version, updated_at, '刪除雲端備份', e from ironaudit_projects where id = p_id returning archive_id, name into a, n;
  if a is null then return jsonb_build_object('ok', false); end if;
  delete from ironaudit_projects where id = p_id;
  insert into ironaudit_log(action, archive_id, project_id, name, actor, detail) values ('建立封存', a, p_id, n, e, '刪除雲端備份');
  return jsonb_build_object('ok', true, 'archive_id', a);
end $$;

create or replace function ironaudit_archive_doc(p_id text, p_name text, p_doc jsonb, p_reason text) returns bigint language plpgsql security definer set search_path = public as $$
declare e text := ironaudit_auth(); a bigint;
begin
  insert into ironaudit_archive(project_id, name, doc, version, updated_at, reason, actor) values (p_id, coalesce(p_name, ''), p_doc, 0, now(), coalesce(p_reason, ''), e) returning archive_id into a;
  insert into ironaudit_log(action, archive_id, project_id, name, actor, detail) values ('建立封存', a, p_id, p_name, e, coalesce(p_reason, ''));
  return a;
end $$;

create or replace function ironaudit_settings_get() returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform ironaudit_auth();
  return coalesce((select value::jsonb from ironaudit_config where key = 'drive'), '{}'::jsonb);
end $$;

create or replace function ironaudit_settings_set(p_val jsonb) returns void language plpgsql security definer set search_path = public as $$
begin
  perform ironaudit_auth();
  insert into ironaudit_config(key, value) values ('drive', p_val::text) on conflict (key) do update set value = excluded.value;
end $$;

-- ===== 管理員 =====
create or replace function ironaudit_admin_list() returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform ironaudit_auth(true);
  return coalesce((select jsonb_agg(jsonb_build_object('archive_id', archive_id, 'project_id', project_id, 'name', name, 'version', version, 'updated_at', updated_at, 'archived_at', archived_at, 'reason', reason, 'actor', actor, 'size', pg_column_size(doc),
    'items', jsonb_array_length(coalesce(doc->'items', '[]')), 'logs', (select count(*) from jsonb_object_keys(coalesce(doc->'logs', '{}'))), 'inspections', jsonb_array_length(coalesce(doc->'inspections', '[]'))) order by archived_at desc) from ironaudit_archive), '[]'::jsonb);
end $$;

create or replace function ironaudit_admin_log() returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform ironaudit_auth(true);
  return coalesce((select jsonb_agg(to_jsonb(l) order by l.at desc) from (select * from ironaudit_log order by at desc limit 500) l), '[]'::jsonb);
end $$;

create or replace function ironaudit_admin_get(p_archive_id bigint) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform ironaudit_auth(true);
  return (select doc from ironaudit_archive where archive_id = p_archive_id);
end $$;

create or replace function ironaudit_admin_restore(p_archive_id bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare e text := ironaudit_auth(true); r ironaudit_archive; nid text; nname text; d jsonb;
begin
  select * into r from ironaudit_archive where archive_id = p_archive_id;
  if r.archive_id is null then raise exception 'archive not found'; end if;
  nid := r.project_id; nname := r.name; d := r.doc;
  if exists (select 1 from ironaudit_projects where id = nid) then
    nid := r.project_id || '-r' || r.archive_id; nname := r.name || '（還原）';
    d := jsonb_set(jsonb_set(d, '{id}', to_jsonb(nid)), '{info,name}', to_jsonb(nname));
  end if;
  insert into ironaudit_projects(id, name, doc, version) values (nid, nname, d, 1);
  insert into ironaudit_log(action, archive_id, project_id, name, actor, detail) values ('還原封存', r.archive_id, nid, nname, e, case when nid = r.project_id then '還原到原專案編號' else '原編號已有專案，還原為新專案 ' || nid end);
  return jsonb_build_object('ok', true, 'project_id', nid, 'name', nname);
end $$;

create or replace function ironaudit_admin_purge(p_archive_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare e text := ironaudit_auth(true); r ironaudit_archive;
begin
  select * into r from ironaudit_archive where archive_id = p_archive_id;
  if r.archive_id is null then raise exception 'archive not found'; end if;
  insert into ironaudit_log(action, archive_id, project_id, name, actor, detail) values ('刪除封存', r.archive_id, r.project_id, r.name, e, '封存時間 ' || to_char(r.archived_at at time zone 'Asia/Taipei', 'YYYY-MM-DD HH24:MI'));
  delete from ironaudit_archive where archive_id = p_archive_id;
end $$;

create or replace function ironaudit_admin_members() returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform ironaudit_auth(true);
  return coalesce((select jsonb_agg(to_jsonb(m) order by m.role, m.email) from ironaudit_members m), '[]'::jsonb);
end $$;

-- 新增或變更成員角色；不能把自己降級（避免沒有管理員）
create or replace function ironaudit_admin_member_set(p_email text, p_role text) returns void language plpgsql security definer set search_path = public as $$
declare e text := ironaudit_auth(true); m text := lower(trim(p_email));
begin
  if m = e and p_role <> 'admin' then raise exception 'cannot demote yourself'; end if;
  insert into ironaudit_members(email, role, added_by) values (m, p_role, e) on conflict (email) do update set role = excluded.role;
  insert into ironaudit_log(action, actor, detail) values ('設定成員', e, m || '：' || case p_role when 'admin' then '管理員' else '一般成員' end);
end $$;

create or replace function ironaudit_admin_member_remove(p_email text) returns void language plpgsql security definer set search_path = public as $$
declare e text := ironaudit_auth(true); m text := lower(trim(p_email));
begin
  if m = e then raise exception 'cannot remove yourself'; end if;
  delete from ironaudit_members where email = m;
  insert into ironaudit_log(action, actor, detail) values ('移除成員', e, m);
end $$;

-- 權限：只開放給已登入者（authenticated），匿名不可執行；內部輔助函式不對外
do $$ declare f text; begin
  foreach f in array array['ironaudit_whoami()', 'ironaudit_list()', 'ironaudit_pull(text)', 'ironaudit_version(text)', 'ironaudit_save(text,text,jsonb,integer)',
    'ironaudit_delete(text)', 'ironaudit_archive_doc(text,text,jsonb,text)', 'ironaudit_settings_get()', 'ironaudit_settings_set(jsonb)',
    'ironaudit_admin_list()', 'ironaudit_admin_log()', 'ironaudit_admin_get(bigint)', 'ironaudit_admin_restore(bigint)', 'ironaudit_admin_purge(bigint)',
    'ironaudit_admin_members()', 'ironaudit_admin_member_set(text,text)', 'ironaudit_admin_member_remove(text)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  revoke all on function ironaudit_email() from public, anon, authenticated;
  revoke all on function ironaudit_auth(boolean) from public, anon, authenticated;
end $$;

-- 初始名單：與共用雲端硬碟 RT_Driver 的成員相同（2026-11-29），管理員只有 brianh@xiaoxiong.page
insert into ironaudit_members(email, role, added_by) values
  ('brianh@xiaoxiong.page', 'admin', '初始名單'), ('azpl02211@gmail.com', 'member', '初始名單'),
  ('skyline711219@gmail.com', 'member', '初始名單'), ('july77.lai@gmail.com', 'member', '初始名單'), ('448711@gmail.com', 'member', '初始名單'),
  ('brian24032002@gmail.com', 'member', '初始名單'), ('wiopgmla18@gmail.com', 'member', '初始名單')
on conflict (email) do nothing;
