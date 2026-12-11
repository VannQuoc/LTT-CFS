CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA public;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

-- Cố định từ điển mặc định để biểu thức lập chỉ mục nhất quán.
CREATE FUNCTION public.search_fold(value text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
RETURN lower(public.unaccent('public.unaccent'::regdictionary, normalize(value)));

CREATE INDEX accounts_search_text_idx ON accounts USING gin (to_tsvector('simple', public.search_fold(handle || ' ' || display_name)));
CREATE INDEX accounts_search_trgm_idx ON accounts USING gin (public.search_fold(handle || ' ' || display_name) public.gin_trgm_ops);
CREATE INDEX groups_search_text_idx ON groups USING gin (to_tsvector('simple', public.search_fold(name)));
CREATE INDEX groups_search_trgm_idx ON groups USING gin (public.search_fold(name) public.gin_trgm_ops);
