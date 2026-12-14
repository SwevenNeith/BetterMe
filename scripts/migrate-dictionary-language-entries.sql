-- Dictionnaire de langue (vocabulaire appris : mot, translittération, traduction)
-- Exécute dans le SQL Editor Supabase.

BEGIN;

CREATE TABLE IF NOT EXISTS public.dictionary_language_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  language_code text NOT NULL,
  word text NOT NULL,
  transliteration text,
  translation text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dictionary_language_entries_code_valid CHECK (
    language_code ~ '^[a-z]{2,12}$'
  ),
  CONSTRAINT dictionary_language_entries_word_not_blank CHECK (char_length(trim(word)) > 0),
  CONSTRAINT dictionary_language_entries_translation_not_blank CHECK (char_length(trim(translation)) > 0)
);

COMMENT ON TABLE public.dictionary_language_entries IS
  'Vocabulaire d’une langue apprise : mot, translittération facultative, traduction.';

CREATE INDEX IF NOT EXISTS dictionary_language_entries_user_idx
  ON public.dictionary_language_entries (user_id, language_code);

CREATE UNIQUE INDEX IF NOT EXISTS dictionary_language_entries_user_word_unique
  ON public.dictionary_language_entries (user_id, language_code, lower(trim(word)));

ALTER TABLE public.dictionary_language_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "dictionary_language_entries_select_own" ON public.dictionary_language_entries;
CREATE POLICY "dictionary_language_entries_select_own"
  ON public.dictionary_language_entries FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "dictionary_language_entries_insert_own" ON public.dictionary_language_entries;
CREATE POLICY "dictionary_language_entries_insert_own"
  ON public.dictionary_language_entries FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "dictionary_language_entries_update_own" ON public.dictionary_language_entries;
CREATE POLICY "dictionary_language_entries_update_own"
  ON public.dictionary_language_entries FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "dictionary_language_entries_delete_own" ON public.dictionary_language_entries;
CREATE POLICY "dictionary_language_entries_delete_own"
  ON public.dictionary_language_entries FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.dictionary_language_entries TO authenticated;
GRANT ALL ON public.dictionary_language_entries TO service_role;

COMMIT;
