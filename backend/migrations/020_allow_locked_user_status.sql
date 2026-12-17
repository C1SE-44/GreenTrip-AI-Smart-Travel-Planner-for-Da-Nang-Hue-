-- Migration 020: Drop legacy users_status_check that blocked LOCKED status
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_status_check;
