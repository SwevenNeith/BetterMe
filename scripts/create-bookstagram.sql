-- Bookstagram (BetterMe — page Création)
-- Template de revue + galerie. Exécute ce script dans le SQL Editor Supabase.

BEGIN;

INSERT INTO storage.buckets (id, name, public)
VALUES ('bookstagram', 'bookstagram', false)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public;

CREATE TABLE IF NOT EXISTS public.bookstagram_templates (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  background_storage_path text,
  story_background_storage_path text,
  story_title_prefix text NOT NULL DEFAULT 'What I devoured in',
  story_title_suffix text NOT NULL DEFAULT '🐉',
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT bookstagram_templates_background_path CHECK (
    background_storage_path IS NULL
    OR char_length(trim(background_storage_path)) > 0
  )
);

CREATE TABLE IF NOT EXISTS public.bookstagram_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  book_id uuid REFERENCES public.reading_books (id) ON DELETE SET NULL,
  word_1 text NOT NULL,
  word_2 text NOT NULL,
  word_3 text NOT NULL,
  rating numeric(2, 1) NOT NULL,
  date_end date NOT NULL,
  background_storage_path text,
  cover_storage_path text,
  image_storage_path text NOT NULL,
  posted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT bookstagram_reviews_words CHECK (
    char_length(trim(word_1)) > 0
    AND char_length(trim(word_2)) > 0
    AND char_length(trim(word_3)) > 0
  ),
  CONSTRAINT bookstagram_reviews_rating CHECK (
    rating >= 0.5
    AND rating <= 5
    AND (rating * 2) = floor(rating * 2)
  ),
  CONSTRAINT bookstagram_reviews_image_path CHECK (
    char_length(trim(image_storage_path)) > 0
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS bookstagram_reviews_user_book_uidx
  ON public.bookstagram_reviews (user_id, book_id)
  WHERE book_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS bookstagram_reviews_user_created_idx
  ON public.bookstagram_reviews (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS bookstagram_reviews_posted_idx
  ON public.bookstagram_reviews (user_id, posted_at)
  WHERE posted_at IS NOT NULL;

COMMENT ON TABLE public.bookstagram_templates IS
  'Fond du template Bookstagram, un par utilisateur.';
COMMENT ON TABLE public.bookstagram_reviews IS
  'Revues Bookstagram générées. Une revue postée est supprimée 7 jours après posted_at.';

ALTER TABLE public.bookstagram_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookstagram_reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "bookstagram_templates_select_own" ON public.bookstagram_templates;
CREATE POLICY "bookstagram_templates_select_own"
  ON public.bookstagram_templates FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "bookstagram_templates_insert_own" ON public.bookstagram_templates;
CREATE POLICY "bookstagram_templates_insert_own"
  ON public.bookstagram_templates FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "bookstagram_templates_update_own" ON public.bookstagram_templates;
CREATE POLICY "bookstagram_templates_update_own"
  ON public.bookstagram_templates FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "bookstagram_templates_delete_own" ON public.bookstagram_templates;
CREATE POLICY "bookstagram_templates_delete_own"
  ON public.bookstagram_templates FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "bookstagram_reviews_select_own" ON public.bookstagram_reviews;
CREATE POLICY "bookstagram_reviews_select_own"
  ON public.bookstagram_reviews FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "bookstagram_reviews_insert_own" ON public.bookstagram_reviews;
CREATE POLICY "bookstagram_reviews_insert_own"
  ON public.bookstagram_reviews FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "bookstagram_reviews_update_own" ON public.bookstagram_reviews;
CREATE POLICY "bookstagram_reviews_update_own"
  ON public.bookstagram_reviews FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "bookstagram_reviews_delete_own" ON public.bookstagram_reviews;
CREATE POLICY "bookstagram_reviews_delete_own"
  ON public.bookstagram_reviews FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.bookstagram_templates TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bookstagram_reviews TO authenticated;
GRANT ALL ON public.bookstagram_templates TO service_role;
GRANT ALL ON public.bookstagram_reviews TO service_role;

DROP POLICY IF EXISTS "bookstagram_storage_select_own" ON storage.objects;
CREATE POLICY "bookstagram_storage_select_own"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'bookstagram'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "bookstagram_storage_insert_own" ON storage.objects;
CREATE POLICY "bookstagram_storage_insert_own"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'bookstagram'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "bookstagram_storage_update_own" ON storage.objects;
CREATE POLICY "bookstagram_storage_update_own"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'bookstagram'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'bookstagram'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "bookstagram_storage_delete_own" ON storage.objects;
CREATE POLICY "bookstagram_storage_delete_own"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'bookstagram'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- Les stories mensuelles sont dans scripts/migrate-bookstagram-stories.sql

COMMIT;
