/*
# Auto-create a profile row for every new customer account

1. Plain-English summary
When a customer signs up with email and password, a matching row in the
`profiles` table must exist so they can save their name and phone. This
migration adds a database trigger that creates that row automatically the
moment an account is created — the website never has to remember to do it.

2. New objects
- Function `public.handle_new_user` (SECURITY DEFINER): inserts a `profiles`
  row using the new user's id and their signup name (from signup metadata).
- Trigger `on_auth_user_created` on `auth.users`: runs the function after
  every new account creation.

3. Security
- The function is SECURITY DEFINER so it can insert into `profiles` even
  though the signing-up user has no INSERT grant there. It only inserts one
  row for the newly created user id — it cannot be abused to write other
  rows because it is only invoked by the auth system on user creation.
- No changes to existing grants or policies.
*/

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''))
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
