-- The sign-up form no longer asks the database which role an email has.
-- Removing the public lookup so nobody can find out whether an email is registered.
drop function if exists public.prototype_email_role(text);
