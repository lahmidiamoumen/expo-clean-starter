import test from 'node:test';
import assert from 'node:assert/strict';
import { checkMigrationRls } from '../../scripts/sql-rls.mjs';
const check = (sql) => checkMigrationRls([{ name: 'fixture.sql', sql }]);

test('a new exposed table must enable RLS in its migration', () => {
  assert.throws(() => check('create table public.notes(id uuid);'), /without RLS/);
  assert.doesNotThrow(() =>
    check('create table public.notes(id uuid); alter table public.notes enable row level security;'),
  );
});
test('comments, strings and function bodies cannot pretend to enable RLS', () => {
  for (const fake of [
    'create function private.tagged() returns void language plpgsql as $body$begin perform 1; end$body$;',
    '-- alter table public.notes enable row level security;',
    '/* outer /* nested */ alter table public.notes enable row level security; */',
    "select 'alter table public.notes enable row level security;';",
    "create function private.probe() returns void language plpgsql as $$begin perform 'alter table public.notes enable row level security;'; end$$;",
  ])
    assert.throws(() => check('create table public.notes(id uuid);' + fake), /without RLS/);
});
test('quoted names, schema moves, renames and disabling RLS are tracked', () => {
  assert.doesNotThrow(() =>
    check('create table "public"."Notes"(id uuid); alter table "public"."Notes" enable row level security;'),
  );
  assert.throws(
    () => check('create table private.notes(id uuid); alter table private.notes set schema public;'),
    /without RLS/,
  );
  assert.throws(
    () =>
      check(
        'create table public.notes(id uuid); alter table public.notes enable row level security; alter table public.notes rename to other; alter table public.other disable row level security;',
      ),
    /without RLS/,
  );
});
test('a later disable is rejected while dropped and private tables are accepted', () => {
  assert.throws(
    () =>
      checkMigrationRls([
        {
          name: 'one.sql',
          sql: 'create table public.notes(id uuid); alter table public.notes enable row level security;',
        },
        { name: 'two.sql', sql: 'alter table public.notes disable row level security;' },
      ]),
    /two.sql.*without RLS/,
  );
  assert.doesNotThrow(() =>
    check('create table private.notes(id uuid); create table public.old(id uuid); drop table public.old;'),
  );
});
test('dynamic migration execution is rejected rather than silently accepted', () => {
  assert.throws(() => check("do $$begin execute 'create table public.hidden(id uuid)'; end$$;"), /explicit/);
});
