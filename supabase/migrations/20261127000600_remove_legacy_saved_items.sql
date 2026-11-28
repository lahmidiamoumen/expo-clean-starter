-- The pre-tenancy sample table is not part of the reusable starter's runtime model.
-- Keep its historical migrations immutable for installed v1.0.0 databases and remove it forward.
drop table public.saved_items;
