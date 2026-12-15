-- RLS tests for the shared list template. Plain SQL, no extension (pgTAP not needed).
-- Run: `node templates/backend-supabase/tests/run-rls.mjs` (see README). The migration must already be applied.
-- Everything happens in ONE transaction that is rolled back at the end: the database is left as it was.
-- Any failed expectation raises an exception; psql runs with ON_ERROR_STOP, so the exit code is non-zero.
-- Fictional users only (reserved example.test addresses).

-- Query results are noise here; only the NOTICE lines (ok - …) and errors matter.
\o /dev/null
begin;

create function pg_temp.expect(label text, actual bigint, expected bigint) returns void language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'RLS TEST FAILED: % (got %, expected %)', label, actual, expected;
  end if;
  raise notice 'ok - %', label;
end $$;

-- Runs a statement and expects the database to REFUSE it (permission denied or row level security violation).
create function pg_temp.expect_denied(label text, stmt text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when insufficient_privilege then
    raise notice 'ok - % (refused)', label;
    return;
  end;
  raise exception 'RLS TEST FAILED: % (statement was allowed)', label;
end $$;

-- Runs a statement and returns how many rows it changed (a row hidden by RLS counts as 0).
create function pg_temp.changed(stmt text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute stmt;
  get diagnostics n = row_count;
  return n;
end $$;

-- Test data, created as the database owner (RLS does not apply to the owner/superuser).
-- These ids are fixtures of this test only; they never collide with the seed.
insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000000', 'a0000000-0000-4000-8000-00000000000a', 'authenticated', 'authenticated', 'rls-a@example.test', now(), now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'b0000000-0000-4000-8000-00000000000b', 'authenticated', 'authenticated', 'rls-b@example.test', now(), now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c0000000-0000-4000-8000-00000000000c', 'authenticated', 'authenticated', 'rls-c@example.test', now(), now(), now());

-- A owns list LA and shares it with B; C owns list LC alone.
insert into public.lists (id, name, owner_id) values
  ('1a000000-0000-4000-8000-0000000000a1', 'RLS list A', 'a0000000-0000-4000-8000-00000000000a'),
  ('1c000000-0000-4000-8000-0000000000c1', 'RLS list C', 'c0000000-0000-4000-8000-00000000000c');
insert into public.list_members (list_id, user_id, role)
  values ('1a000000-0000-4000-8000-0000000000a1', 'b0000000-0000-4000-8000-00000000000b', 'member');
insert into public.items (id, list_id, title, created_by) values
  ('2a000000-0000-4000-8000-0000000000a1', '1a000000-0000-4000-8000-0000000000a1', 'item of A', 'a0000000-0000-4000-8000-00000000000a'),
  ('2c000000-0000-4000-8000-0000000000c1', '1c000000-0000-4000-8000-0000000000c1', 'item of C', 'c0000000-0000-4000-8000-00000000000c');

-- ===========================================================================
-- 1. anon (not signed in) sees and does nothing
-- ===========================================================================
set local role anon;
select pg_temp.expect_denied('anon cannot read lists', 'select * from public.lists');
select pg_temp.expect_denied('anon cannot read list_members', 'select * from public.list_members');
select pg_temp.expect_denied('anon cannot read items', 'select * from public.items');
select pg_temp.expect_denied('anon cannot insert items', $$insert into public.items (list_id, title, created_by) values ('1a000000-0000-4000-8000-0000000000a1', 'x', 'a0000000-0000-4000-8000-00000000000a')$$);
reset role;

-- ===========================================================================
-- 2. user A: sees own list, not C's
-- ===========================================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select pg_temp.expect('A sees exactly their own list', (select count(*) from public.lists), 1);
select pg_temp.expect('A does not see list of C', (select count(*) from public.lists where id = '1c000000-0000-4000-8000-0000000000c1'), 0);
select pg_temp.expect('A sees items of own list only', (select count(*) from public.items), 1);
select pg_temp.expect('A sees members of own list only', (select count(*) from public.list_members), 2);
select pg_temp.expect('A cannot rename list of C (0 rows)', pg_temp.changed($$update public.lists set name = 'hacked' where id = '1c000000-0000-4000-8000-0000000000c1'$$), 0);
select pg_temp.expect('A cannot delete list of C (0 rows)', pg_temp.changed($$delete from public.lists where id = '1c000000-0000-4000-8000-0000000000c1'$$), 0);
select pg_temp.expect_denied('A cannot create a list owned by someone else', $$insert into public.lists (name, owner_id) values ('fake', 'c0000000-0000-4000-8000-00000000000c')$$);
select pg_temp.expect_denied('A cannot add an item to the list of C', $$insert into public.items (list_id, title) values ('1c000000-0000-4000-8000-0000000000c1', 'intruder')$$);
select pg_temp.expect_denied('A cannot add themselves to the list of C', $$insert into public.list_members (list_id, user_id) values ('1c000000-0000-4000-8000-0000000000c1', 'a0000000-0000-4000-8000-00000000000a')$$);
reset role;

-- A creates a new list: the trigger makes A its owner-member.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select pg_temp.expect('A can create a list', pg_temp.changed($$insert into public.lists (name) values ('A second list')$$), 1);
select pg_temp.expect('creator became owner-member', (select count(*) from public.list_members m join public.lists l on l.id = m.list_id where l.name = 'A second list' and m.role = 'owner' and m.user_id = auth.uid()), 1);
reset role;

-- ===========================================================================
-- 3. member B: sees and changes items, but cannot take over
-- ===========================================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b0000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select pg_temp.expect('B (member) sees the shared list', (select count(*) from public.lists where id = '1a000000-0000-4000-8000-0000000000a1'), 1);
select pg_temp.expect('B does not see the second list of A', (select count(*) from public.lists where name = 'A second list'), 0);
select pg_temp.expect('B sees the items of the shared list', (select count(*) from public.items where list_id = '1a000000-0000-4000-8000-0000000000a1'), 1);
select pg_temp.expect('B can add an item', pg_temp.changed($$insert into public.items (list_id, title) values ('1a000000-0000-4000-8000-0000000000a1', 'item of B')$$), 1);
select pg_temp.expect('B can tick an item', pg_temp.changed($$update public.items set done = true where id = '2a000000-0000-4000-8000-0000000000a1'$$), 1);
select pg_temp.expect('B can rename the list', pg_temp.changed($$update public.lists set name = 'Renamed by B' where id = '1a000000-0000-4000-8000-0000000000a1'$$), 1);
select pg_temp.expect_denied('B cannot change the owner of the list', $$update public.lists set owner_id = 'b0000000-0000-4000-8000-00000000000b' where id = '1a000000-0000-4000-8000-0000000000a1'$$);
select pg_temp.expect('B cannot delete the list (0 rows)', pg_temp.changed($$delete from public.lists where id = '1a000000-0000-4000-8000-0000000000a1'$$), 0);
select pg_temp.expect_denied('B cannot add another member', $$insert into public.list_members (list_id, user_id) values ('1a000000-0000-4000-8000-0000000000a1', 'c0000000-0000-4000-8000-00000000000c')$$);
select pg_temp.expect('B cannot promote themselves to owner (0 rows)', pg_temp.changed($$update public.list_members set role = 'owner' where user_id = 'b0000000-0000-4000-8000-00000000000b'$$), 0);
select pg_temp.expect_denied('B cannot add an item pretending to be A', $$insert into public.items (list_id, title, created_by) values ('1a000000-0000-4000-8000-0000000000a1', 'spoof', 'a0000000-0000-4000-8000-00000000000a')$$);
reset role;

-- ===========================================================================
-- 4. non-member C: sees nothing of A's list and changes nothing there
-- ===========================================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select pg_temp.expect('C does not see the list of A', (select count(*) from public.lists where id = '1a000000-0000-4000-8000-0000000000a1'), 0);
select pg_temp.expect('C does not see items of A', (select count(*) from public.items where list_id = '1a000000-0000-4000-8000-0000000000a1'), 0);
select pg_temp.expect('C does not see members of A', (select count(*) from public.list_members where list_id = '1a000000-0000-4000-8000-0000000000a1'), 0);
select pg_temp.expect('C cannot change items of A (0 rows)', pg_temp.changed($$update public.items set done = true where list_id = '1a000000-0000-4000-8000-0000000000a1'$$), 0);
select pg_temp.expect('C cannot delete items of A (0 rows)', pg_temp.changed($$delete from public.items where list_id = '1a000000-0000-4000-8000-0000000000a1'$$), 0);
select pg_temp.expect_denied('C cannot add an item to the list of A', $$insert into public.items (list_id, title) values ('1a000000-0000-4000-8000-0000000000a1', 'intruder')$$);
reset role;

-- ===========================================================================
-- 5. a user who left a list loses access; the owner keeps it
-- ===========================================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b0000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select pg_temp.expect('B can leave the list', pg_temp.changed($$delete from public.list_members where user_id = auth.uid() and list_id = '1a000000-0000-4000-8000-0000000000a1'$$), 1);
select pg_temp.expect('after leaving, B sees no items of the list', (select count(*) from public.items where list_id = '1a000000-0000-4000-8000-0000000000a1'), 0);
reset role;

rollback;
\o
\echo ALL RLS TESTS PASSED
