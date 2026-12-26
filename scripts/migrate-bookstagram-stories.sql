-- Stories Bookstagram (BetterMe — page Création)
-- À exécuter après scripts/create-bookstagram.sql

BEGIN;

ALTER TABLE public.bookstagram_templates
  ADD COLUMN IF NOT EXISTS story_background_storage_path text,
  ADD COLUMN IF NOT EXISTS story_title_prefix text NOT NULL DEFAULT 'What I devoured in',
  ADD COLUMN IF NOT EXISTS story_title_suffix text NOT NULL DEFAULT '🐉';

CREATE TABLE IF NOT EXISTS public.bookstagram_stories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  year integer NOT NULL CHECK (year >= 2000 AND year <= 2100),
  month integer NOT NULL CHECK (month >= 1 AND month <= 12),
  pages_total integer NOT NULL DEFAULT 0 CHECK (pages_total >= 0),
  books jsonb NOT NULL DEFAULT '[]'::jsonb,
  image_storage_paths text[] NOT NULL DEFAULT '{}',
  posted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT bookstagram_stories_user_month UNIQUE (user_id, year, month)
);

CREATE INDEX IF NOT EXISTS bookstagram_stories_user_month_idx
  ON public.bookstagram_stories (user_id, year DESC, month DESC);

COMMENT ON TABLE public.bookstagram_stories IS
  'Stories mensuelles Bookstagram. Une story postée est supprimée 7 jours après posted_at.';

ALTER TABLE public.bookstagram_stories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "bookstagram_stories_select_own" ON public.bookstagram_stories;
CREATE POLICY "bookstagram_stories_select_own"
  ON public.bookstagram_stories FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "bookstagram_stories_insert_own" ON public.bookstagram_stories;
CREATE POLICY "bookstagram_stories_insert_own"
  ON public.bookstagram_stories FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "bookstagram_stories_update_own" ON public.bookstagram_stories;
CREATE POLICY "bookstagram_stories_update_own"
  ON public.bookstagram_stories FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "bookstagram_stories_delete_own" ON public.bookstagram_stories;
CREATE POLICY "bookstagram_stories_delete_own"
  ON public.bookstagram_stories FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.bookstagram_stories TO authenticated;
GRANT ALL ON public.bookstagram_stories TO service_role;

COMMIT;
