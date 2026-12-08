-- Raccourci iOS → +1 sur l'habitude du jour (Europe/Paris).
-- Le compteur existe déjà : habit_logs.valeur / habit_logs.fait.
-- Aucun secret ne figure ici. L'enregistrement du secret se fait à la main
-- dans le SQL Editor, hors dépôt.
--
-- Exécuter dans le SQL Editor Supabase (rôle postgres).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.widget_secrets (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  secret_hash text NOT NULL
);

COMMENT ON TABLE public.widget_secrets IS
  'Hash SHA-256 du secret de raccourci. Jamais le secret en clair.';

CREATE UNIQUE INDEX IF NOT EXISTS widget_secrets_secret_hash_uidx
  ON public.widget_secrets (secret_hash);

ALTER TABLE public.widget_secrets ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.widget_secrets FROM PUBLIC;
REVOKE ALL ON TABLE public.widget_secrets FROM anon;
REVOKE ALL ON TABLE public.widget_secrets FROM authenticated;

CREATE OR REPLACE FUNCTION public.incrementer_habitude(p_nom text, p_secret text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_label text;
  v_hash text;
  v_user uuid;
  v_habit uuid;
  v_day date;
  v_valeur numeric;
  v_jours_type text;
BEGIN
  IF p_secret IS NULL OR btrim(p_secret) = '' THEN
    RAISE EXCEPTION 'Secret invalide';
  END IF;

  v_hash := encode(digest(convert_to(p_secret, 'utf8'), 'sha256'), 'hex');

  SELECT user_id
  INTO v_user
  FROM public.widget_secrets
  WHERE secret_hash = v_hash;

  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Secret invalide';
  END IF;

  v_label := btrim(p_nom);
  IF v_label IS NULL OR char_length(v_label) < 1 OR char_length(v_label) > 50 THEN
    RAISE EXCEPTION 'Nom invalide';
  END IF;

  v_day := (timezone('Europe/Paris', now()))::date;

  PERFORM pg_advisory_xact_lock(hashtext(v_user::text || '|' || lower(v_label)));

  SELECT h.id
  INTO v_habit
  FROM public.habits AS h
  WHERE h.user_id = v_user
    AND lower(btrim(h.nom)) = lower(v_label)
  ORDER BY CASE WHEN h.status = 'actif' THEN 0 ELSE 1 END, h.created_at ASC NULLS LAST
  LIMIT 1
  FOR UPDATE;

  IF v_habit IS NULL THEN
    SELECT c.udt_name
    INTO v_jours_type
    FROM information_schema.columns AS c
    WHERE c.table_schema = 'public'
      AND c.table_name = 'habits'
      AND c.column_name = 'jours_actifs';

    IF v_jours_type = 'jsonb' THEN
      INSERT INTO public.habits (
        user_id, nom, description, icone, couleur, type_valeur, unite,
        frequence, jours_actifs, date_debut, status
      ) VALUES (
        v_user, v_label, NULL, NULL, '#ad81be', 'float', NULL,
        'quotidien', '[1,2,3,4,5,6,7]'::jsonb, v_day, 'actif'
      )
      RETURNING id INTO v_habit;
    ELSIF v_jours_type = 'json' THEN
      INSERT INTO public.habits (
        user_id, nom, description, icone, couleur, type_valeur, unite,
        frequence, jours_actifs, date_debut, status
      ) VALUES (
        v_user, v_label, NULL, NULL, '#ad81be', 'float', NULL,
        'quotidien', '[1,2,3,4,5,6,7]'::json, v_day, 'actif'
      )
      RETURNING id INTO v_habit;
    ELSIF v_jours_type IN ('_int2', '_int4', '_int8') THEN
      INSERT INTO public.habits (
        user_id, nom, description, icone, couleur, type_valeur, unite,
        frequence, jours_actifs, date_debut, status
      ) VALUES (
        v_user, v_label, NULL, NULL, '#ad81be', 'float', NULL,
        'quotidien', ARRAY[1, 2, 3, 4, 5, 6, 7]::integer[], v_day, 'actif'
      )
      RETURNING id INTO v_habit;
    ELSE
      RAISE EXCEPTION 'Type de jours_actifs non géré';
    END IF;
  END IF;

  INSERT INTO public.habit_logs (user_id, habit_id, date_jour, valeur, fait)
  VALUES (v_user, v_habit, v_day, 1, true)
  ON CONFLICT (habit_id, date_jour)
  DO UPDATE SET
    valeur = COALESCE(public.habit_logs.valeur, 0) + 1,
    fait = true
  RETURNING valeur INTO v_valeur;

  RETURN round(v_valeur)::integer;
END;
$$;

COMMENT ON FUNCTION public.incrementer_habitude(text, text) IS
  'Ajoute 1 à l''habitude du jour (Europe/Paris) pour le secret donné. Crée l''habitude si besoin.';

REVOKE ALL ON FUNCTION public.incrementer_habitude(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.incrementer_habitude(text, text) TO anon;
