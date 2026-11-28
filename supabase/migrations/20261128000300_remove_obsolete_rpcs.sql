-- The kit has no installed v1.0 clients. Keep only the authenticated actor-derived write API.
drop function if exists public.record_stock_movement(uuid,uuid,uuid,integer,bigint,uuid);
drop function if exists public.review_stock_movement(uuid,uuid,uuid,integer,bigint,uuid);
