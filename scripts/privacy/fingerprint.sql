-- One short code for all of a database's privacy rules: who can read or change
-- what, which functions they can call, and the photo storage settings. Run it on
-- practice and on live. The same code means the same rules, so what the privacy
-- tests prove on practice is true for live too. It only reads.
select md5(string_agg(rule, '|' order by rule)) as code, count(*) as rules from (
  select concat_ws(':', 'policy', schemaname, tablename, policyname, cmd, roles::text, permissive, qual, with_check) as rule
    from pg_policies where schemaname in ('public', 'storage')
  union all
  select concat_ws(':', 'table', relname, relrowsecurity, reloptions::text)
    from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'v', 'm', 'p')
  union all
  select concat_ws(':', 'table right', table_name, grantee, privilege_type)
    from information_schema.role_table_grants
    where table_schema = 'public' and grantee in ('anon', 'authenticated', 'PUBLIC')
  union all
  select concat_ws(':', 'column right', table_name, column_name, grantee, privilege_type)
    from information_schema.column_privileges
    where table_schema = 'public' and grantee in ('anon', 'authenticated', 'PUBLIC')
  union all
  select concat_ws(':', 'function', p.oid::regprocedure::text, prosecdef, proconfig::text,
      has_function_privilege('anon', p.oid, 'execute'),
      has_function_privilege('authenticated', p.oid, 'execute'), md5(prosrc))
    from pg_proc p
    where pronamespace = 'public'::regnamespace
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  union all
  select concat_ws(':', 'photos', id, public, file_size_limit, allowed_mime_types::text)
    from storage.buckets
) as rules;
