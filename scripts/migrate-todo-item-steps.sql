-- Étapes d’une tâche TODO (BetterMe)
-- Exécute dans le SQL Editor Supabase.
--
-- La tâche parente n’est pas une case à cocher : chaque étape se coche
-- pour une occurrence (le jour, ou le lundi pour « Cette semaine »).

BEGIN;

CREATE TABLE IF NOT EXISTS public.todo_item_steps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  todo_item_id uuid NOT NULL REFERENCES public.todo_items (id) ON DELETE CASCADE,
  nom text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT todo_item_steps_nom_not_blank CHECK (char_length(trim(nom)) > 0),
  CONSTRAINT todo_item_steps_nom_len CHECK (char_length(nom) <= 120)
);

COMMENT ON TABLE public.todo_item_steps IS
  'Étapes cochables d’une tâche. La tâche parente affiche la progression.';

CREATE INDEX IF NOT EXISTS todo_item_steps_user_item_idx
  ON public.todo_item_steps (user_id, todo_item_id, sort_order);

ALTER TABLE public.todo_item_steps ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "todo_item_steps_select_own" ON public.todo_item_steps;
CREATE POLICY "todo_item_steps_select_own"
  ON public.todo_item_steps FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "todo_item_steps_insert_own" ON public.todo_item_steps;
CREATE POLICY "todo_item_steps_insert_own"
  ON public.todo_item_steps FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "todo_item_steps_update_own" ON public.todo_item_steps;
CREATE POLICY "todo_item_steps_update_own"
  ON public.todo_item_steps FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "todo_item_steps_delete_own" ON public.todo_item_steps;
CREATE POLICY "todo_item_steps_delete_own"
  ON public.todo_item_steps FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.todo_item_steps TO authenticated;
GRANT ALL ON public.todo_item_steps TO service_role;

CREATE TABLE IF NOT EXISTS public.todo_item_step_completions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  step_id uuid NOT NULL REFERENCES public.todo_item_steps (id) ON DELETE CASCADE,
  completion_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT todo_item_step_completions_unique UNIQUE (step_id, completion_date)
);

COMMENT ON TABLE public.todo_item_step_completions IS
  'Coche d’une étape pour une occurrence (date de la tâche, ou lundi pour un objectif de semaine).';

CREATE INDEX IF NOT EXISTS todo_item_step_completions_user_date_idx
  ON public.todo_item_step_completions (user_id, completion_date);

ALTER TABLE public.todo_item_step_completions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "todo_item_step_completions_select_own" ON public.todo_item_step_completions;
CREATE POLICY "todo_item_step_completions_select_own"
  ON public.todo_item_step_completions FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "todo_item_step_completions_insert_own" ON public.todo_item_step_completions;
CREATE POLICY "todo_item_step_completions_insert_own"
  ON public.todo_item_step_completions FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1
      FROM public.todo_item_steps AS step
      WHERE step.id = step_id
        AND step.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "todo_item_step_completions_update_own" ON public.todo_item_step_completions;
CREATE POLICY "todo_item_step_completions_update_own"
  ON public.todo_item_step_completions FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1
      FROM public.todo_item_steps AS step
      WHERE step.id = step_id
        AND step.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "todo_item_step_completions_delete_own" ON public.todo_item_step_completions;
CREATE POLICY "todo_item_step_completions_delete_own"
  ON public.todo_item_step_completions FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.todo_item_step_completions TO authenticated;
GRANT ALL ON public.todo_item_step_completions TO service_role;

COMMIT;
