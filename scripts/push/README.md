# Phone notifications

Setup for a Supabase project (do practice first, then live after Zoe's yes):

1. Deploy `supabase/functions/send-push` with JWT checking off. It checks its own secret instead.
2. Run `setup.sql`.
3. Store the project's own address, replacing `PROJECT_REF`:

   ```sql
   select vault.create_secret('https://PROJECT_REF.supabase.co/functions/v1/send-push', 'push_function_url');
   ```

4. Make the keys by calling the function once:

   ```sql
   select net.http_post(
     url := (select decrypted_secret from vault.decrypted_secrets where name = 'push_function_url'),
     headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret',
       (select decrypted_secret from vault.decrypted_secrets where name = 'push_caller_secret')),
     body := '{}'::jsonb
   );
   ```

   `select public.get_push_public_key() is not null;` should then say true.

To see what happened to recent sends: `select id, status_code, content, error_msg from net._http_response order by id desc;`

`undo.sql` takes it all out. The app hides the notification switch when the public key can't be loaded.
