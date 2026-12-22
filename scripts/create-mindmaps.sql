-- Cartes mentales des Notes. À exécuter dans l'éditeur SQL Supabase.
-- Ne pas lancer ce script depuis l'application.
-- Les tables note_vaults et note_folders doivent déjà exister.

CREATE TABLE IF NOT EXISTS public.mindmaps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  vault_id uuid NULL REFERENCES public.note_vaults (id) ON DELETE CASCADE,
  folder_id uuid NULL REFERENCES public.note_folders (id) ON DELETE CASCADE,
  titre text NOT NULL DEFAULT 'Sans titre',
  is_pinned boolean NOT NULL DEFAULT false,
  data jsonb NOT NULL DEFAULT '{"version":1,"nodes":[],"edges":[],"viewport":{"x":0,"y":0,"zoom":1}}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS mindmaps_user_updated_idx
  ON public.mindmaps (user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS mindmaps_user_vault_folder_idx
  ON public.mindmaps (user_id, vault_id, folder_id);

CREATE INDEX IF NOT EXISTS mindmaps_user_pinned_idx
  ON public.mindmaps (user_id, is_pinned)
  WHERE is_pinned = true;

ALTER TABLE public.mindmaps ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS mindmaps_select_own ON public.mindmaps;
CREATE POLICY mindmaps_select_own
  ON public.mindmaps
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS mindmaps_insert_own ON public.mindmaps;
CREATE POLICY mindmaps_insert_own
  ON public.mindmaps
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS mindmaps_update_own ON public.mindmaps;
CREATE POLICY mindmaps_update_own
  ON public.mindmaps
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS mindmaps_delete_own ON public.mindmaps;
CREATE POLICY mindmaps_delete_own
  ON public.mindmaps
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.mindmaps TO authenticated;
GRANT ALL ON public.mindmaps TO service_role;
