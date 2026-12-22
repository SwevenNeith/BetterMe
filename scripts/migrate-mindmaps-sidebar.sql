-- Mind Maps dans l’arborescence Notes.
-- À exécuter dans l’éditeur SQL Supabase si scripts/create-mindmaps.sql a déjà été lancé
-- avant l’ajout de vault_id et folder_id.

ALTER TABLE public.mindmaps
  ADD COLUMN IF NOT EXISTS vault_id uuid NULL REFERENCES public.note_vaults (id) ON DELETE CASCADE;

ALTER TABLE public.mindmaps
  ADD COLUMN IF NOT EXISTS folder_id uuid NULL REFERENCES public.note_folders (id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS mindmaps_user_vault_folder_idx
  ON public.mindmaps (user_id, vault_id, folder_id);

ALTER TABLE public.mindmaps
  ADD COLUMN IF NOT EXISTS is_pinned boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS mindmaps_user_pinned_idx
  ON public.mindmaps (user_id, is_pinned)
  WHERE is_pinned = true;
