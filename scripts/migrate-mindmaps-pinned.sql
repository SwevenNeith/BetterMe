-- Mind Maps épinglées (apparaissent en haut de l’arborescence, comme une note).
-- À exécuter dans l’éditeur SQL Supabase si la table mindmaps existe déjà
-- sans la colonne is_pinned.

ALTER TABLE public.mindmaps
  ADD COLUMN IF NOT EXISTS is_pinned boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.mindmaps.is_pinned IS
  'Mind Map épinglée : affichée en priorité en haut de son dossier / de la liste.';

CREATE INDEX IF NOT EXISTS mindmaps_user_pinned_idx
  ON public.mindmaps (user_id, is_pinned)
  WHERE is_pinned = true;
