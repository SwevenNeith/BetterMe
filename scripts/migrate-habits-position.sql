-- Ordre personnalisé des onglets d’habitudes.
-- NULL = ordre alphabétique (défaut). Une valeur = ordre choisi, synchronisé entre appareils.
-- Exécute dans le SQL Editor Supabase.

BEGIN;

ALTER TABLE public.habits
  ADD COLUMN IF NOT EXISTS position integer;

COMMENT ON COLUMN public.habits.position IS
  'Ordre d’affichage des onglets. NULL : alphabétique. Entier : ordre choisi par glisser-déposer.';

CREATE INDEX IF NOT EXISTS habits_user_status_position_idx
  ON public.habits (user_id, status, position);

COMMIT;
