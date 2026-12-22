-- Schnauz Go (Online-Modus): Tische, Plätze, PINs, Chat und das Speichern fertiger Runden.
-- Im Supabase SQL-Editor ausführen. Rein additiv: bestehende Daten bleiben unverändert.
-- Kann gefahrlos mehrfach ausgeführt werden.
--
-- Alle go_-Tabellen sind für die App im Browser gesperrt (Spielstände enthalten verdeckte
-- Karten). Nur der Server mit dem service_role-Schlüssel kommt heran.

-- Zuerst prüfen, ob das hier das Schnauz-Projekt ist. Sonst abbrechen, bevor etwas geändert wird.
DO $$
BEGIN
  IF to_regclass('public.players') IS NULL OR to_regclass('public.seasons') IS NULL OR to_regclass('public.sessions') IS NULL
     OR to_regclass('public.rounds') IS NULL OR to_regclass('public.round_players') IS NULL OR to_regclass('public.round_fires') IS NULL THEN
    RAISE EXCEPTION 'Falsches Supabase-Projekt: Hier fehlen die Schnauz-Tabellen. Es wurde nichts geändert.';
  END IF;
END $$;

-- ---------- Bestehende Tabellen: zwei neue Spalten ----------

ALTER TABLE public.sessions ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'offline';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sessions_mode_check' AND conrelid = 'public.sessions'::regclass) THEN
    ALTER TABLE public.sessions ADD CONSTRAINT sessions_mode_check CHECK (mode IN ('offline', 'online'));
  END IF;
END $$;

-- Kennung der Online-Runde: eindeutig, damit keine Runde doppelt zählt. Am Tisch gespielte Runden: leer.
ALTER TABLE public.rounds ADD COLUMN IF NOT EXISTS go_round_id UUID;
CREATE UNIQUE INDEX IF NOT EXISTS rounds_go_round_id_key ON public.rounds(go_round_id);

-- ---------- Neue Tabellen ----------

CREATE TABLE IF NOT EXISTS public.go_tables (
  id UUID PRIMARY KEY,
  is_test BOOLEAN NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  stake INTEGER NOT NULL CHECK (stake > 0),
  session_id UUID REFERENCES public.sessions(id) ON DELETE SET NULL,
  version INTEGER NOT NULL DEFAULT 1,        -- zählt bei jeder Änderung hoch
  state JSONB NOT NULL,                      -- vollständiger Spielstand, auch verdeckte Karten
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Höchstens ein offener Tisch, je einer für Test und echt
CREATE UNIQUE INDEX IF NOT EXISTS go_tables_one_open ON public.go_tables(is_test) WHERE status = 'open';

CREATE TABLE IF NOT EXISTS public.go_seats (
  table_id UUID NOT NULL REFERENCES public.go_tables(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  seat INTEGER NOT NULL CHECK (seat BETWEEN 0 AND 7),
  is_bot BOOLEAN NOT NULL DEFAULT false,     -- nur an Test-Tischen
  last_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (table_id, player_id),
  CONSTRAINT go_seats_one_per_seat UNIQUE (table_id, seat) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE IF NOT EXISTS public.go_player_pins (
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  is_test BOOLEAN NOT NULL,
  pin_hash TEXT NOT NULL,                    -- gesalzen (scrypt), nie die PIN selbst
  token_hash TEXT,                           -- das zuletzt angemeldete Gerät
  failed INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id, is_test)
);
CREATE UNIQUE INDEX IF NOT EXISTS go_player_pins_token_key ON public.go_player_pins(token_hash);

CREATE TABLE IF NOT EXISTS public.go_messages (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  table_id UUID NOT NULL REFERENCES public.go_tables(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('text', 'emoji')),
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 200),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS go_messages_table_idx ON public.go_messages(table_id, id);

-- ---------- Funktionen (nur für den Server) ----------

-- Schreibt die Plätze eines Tisches so, wie sie in p_seats stehen.
CREATE OR REPLACE FUNCTION public.go_write_seats(p_id UUID, p_seats JSONB)
RETURNS VOID LANGUAGE sql SET search_path = '' AS $$
  DELETE FROM public.go_seats s
   WHERE s.table_id = p_id
     AND s.player_id NOT IN (SELECT (e->>'player_id')::uuid FROM jsonb_array_elements(p_seats) e);
  INSERT INTO public.go_seats AS s (table_id, player_id, seat, is_bot, last_seen)
  SELECT p_id, (e->>'player_id')::uuid, (e->>'seat')::int, (e->>'is_bot')::boolean, (e->>'last_seen')::timestamptz
    FROM jsonb_array_elements(p_seats) e
  ON CONFLICT (table_id, player_id) DO UPDATE
    SET seat = excluded.seat, is_bot = excluded.is_bot, last_seen = greatest(s.last_seen, excluded.last_seen);
$$;

-- Öffnet einen Tisch. false, wenn schon einer offen ist.
CREATE OR REPLACE FUNCTION public.go_open_table(p_id UUID, p_is_test BOOLEAN, p_table JSONB)
RETURNS BOOLEAN LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  INSERT INTO public.go_tables (id, is_test, stake, state)
  VALUES (p_id, p_is_test, (p_table->>'stake')::int, p_table->'state')
  ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM public.go_write_seats(p_id, p_table->'seats');
  RETURN true;
END $$;

-- Speichert einen Tisch nur, wenn ihn seit dem Lesen (p_version) niemand geändert hat.
CREATE OR REPLACE FUNCTION public.go_save_table(p_id UUID, p_version INTEGER, p_table JSONB)
RETURNS BOOLEAN LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  UPDATE public.go_tables
     SET status = p_table->>'status',
         stake = (p_table->>'stake')::int,
         session_id = (p_table->>'session_id')::uuid,
         state = p_table->'state',
         version = version + 1,
         updated_at = now()
   WHERE id = p_id AND version = p_version;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM public.go_write_seats(p_id, p_table->'seats');
  -- Der Chat gehört nur zum offenen Tisch.
  IF p_table->>'status' = 'closed' THEN
    DELETE FROM public.go_messages WHERE table_id = p_id;
  END IF;
  RETURN true;
END $$;

-- Zählt einen PIN-Versuch, BEVOR geprüft wird: So helfen auch viele gleichzeitige Anfragen nicht beim Raten.
-- Der p_max-te Versuch sperrt; stimmt er, hebt der Server die Sperre gleich wieder auf.
CREATE OR REPLACE FUNCTION public.go_pin_attempt(p_player UUID, p_is_test BOOLEAN, p_max INTEGER, p_lock_seconds INTEGER)
RETURNS JSONB LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE r public.go_player_pins;
BEGIN
  SELECT * INTO r FROM public.go_player_pins WHERE player_id = p_player AND is_test = p_is_test FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF r.locked_until > now() THEN
    RETURN jsonb_build_object('allowed', false, 'pin_hash', NULL, 'left', 0, 'locked_until', r.locked_until);
  END IF;
  IF r.locked_until IS NOT NULL THEN r.failed := 0; END IF; -- Sperre abgelaufen
  r.failed := r.failed + 1;
  r.locked_until := CASE WHEN r.failed >= p_max THEN now() + make_interval(secs => p_lock_seconds) END;
  UPDATE public.go_player_pins SET failed = r.failed, locked_until = r.locked_until, updated_at = now()
   WHERE player_id = p_player AND is_test = p_is_test;
  RETURN jsonb_build_object('allowed', true, 'pin_hash', r.pin_hash, 'left', p_max - r.failed, 'locked_until', r.locked_until);
END $$;

-- Schreibt eine fertige Online-Runde in die Statistik: ganz oder gar nicht, und nie doppelt.
-- Gibt die Session zurück. Die Session ist immer "completed", damit sie nie den Tisch auf der Seite "Spiel" übernimmt.
CREATE OR REPLACE FUNCTION public.go_record_round(p_table UUID, p_record JSONB)
RETURNS UUID LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  t public.go_tables;
  v_round JSONB := p_record->'round';
  v_players JSONB := p_record->'players';
  v_season UUID;
  v_session UUID;
  v_round_id UUID;
BEGIN
  SELECT * INTO t FROM public.go_tables WHERE id = p_table FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Tisch nicht gefunden'; END IF;
  IF t.is_test THEN RAISE EXCEPTION 'Runden an Test-Tischen werden nicht gespeichert'; END IF;

  SELECT r.session_id INTO v_session FROM public.rounds r WHERE r.go_round_id = (v_round->>'go_round_id')::uuid;
  IF FOUND THEN RETURN v_session; END IF;

  IF jsonb_array_length(v_players) <> (v_round->>'player_count')::int
     OR (SELECT count(*) FROM jsonb_array_elements(v_players) e WHERE (e->>'is_winner')::boolean) <> 1
     OR (SELECT sum((e->>'balance_change')::numeric) FROM jsonb_array_elements(v_players) e) <> 0 THEN
    RAISE EXCEPTION 'Rundenergebnis ist nicht stimmig';
  END IF;

  SELECT s.id INTO v_season FROM public.seasons s WHERE s.status = 'active' ORDER BY s.created_at DESC LIMIT 1;
  IF v_season IS NULL THEN RAISE EXCEPTION 'Keine aktive Season'; END IF;

  -- Eine Session pro geöffnetem Tisch (neu, falls gelöscht oder die Season gewechselt hat)
  UPDATE public.sessions SET ended_at = (v_round->>'ended_at')::timestamptz
   WHERE id = t.session_id AND season_id = v_season
  RETURNING id INTO v_session;
  IF v_session IS NULL THEN
    INSERT INTO public.sessions (season_id, mode, status, started_at, ended_at)
    VALUES (v_season, 'online', 'completed', (v_round->>'started_at')::timestamptz, (v_round->>'ended_at')::timestamptz)
    RETURNING id INTO v_session;
    UPDATE public.go_tables SET session_id = v_session WHERE id = p_table;
  END IF;

  INSERT INTO public.rounds (session_id, round_number, go_round_id, stake, player_count, winner_id, started_at, ended_at, status)
  VALUES (
    v_session,
    (SELECT coalesce(max(r.round_number), 0) + 1 FROM public.rounds r WHERE r.session_id = v_session),
    (v_round->>'go_round_id')::uuid, (v_round->>'stake')::int, (v_round->>'player_count')::int, (v_round->>'winner_id')::uuid,
    (v_round->>'started_at')::timestamptz, (v_round->>'ended_at')::timestamptz, 'completed'
  ) RETURNING id INTO v_round_id;

  INSERT INTO public.round_players
    (round_id, player_id, is_active, was_revived, was_first_eliminated, reached_final, is_winner, balance_change, revives_given)
  SELECT v_round_id, (e->>'player_id')::uuid, (e->>'is_active')::boolean, (e->>'was_revived')::boolean,
         (e->>'was_first_eliminated')::boolean, (e->>'reached_final')::boolean, (e->>'is_winner')::boolean,
         (e->>'balance_change')::int, (e->>'revives_given')::int
    FROM jsonb_array_elements(v_players) e;

  INSERT INTO public.round_fires (round_id, session_id, player_id, created_at)
  SELECT v_round_id, v_session, (e->>'player_id')::uuid, (e->>'created_at')::timestamptz
    FROM jsonb_array_elements(p_record->'fires') e;

  RETURN v_session;
END $$;

-- ---------- Sperren ----------

ALTER TABLE public.go_tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.go_seats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.go_player_pins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.go_messages ENABLE ROW LEVEL SECURITY;
-- Absichtlich keine Policies: Der Browser darf hier weder lesen noch schreiben.

REVOKE ALL ON public.go_tables, public.go_seats, public.go_player_pins, public.go_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.go_tables, public.go_seats, public.go_player_pins, public.go_messages TO service_role;

REVOKE ALL ON FUNCTION
  public.go_write_seats(UUID, JSONB), public.go_open_table(UUID, BOOLEAN, JSONB), public.go_save_table(UUID, INTEGER, JSONB),
  public.go_pin_attempt(UUID, BOOLEAN, INTEGER, INTEGER), public.go_record_round(UUID, JSONB)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.go_write_seats(UUID, JSONB), public.go_open_table(UUID, BOOLEAN, JSONB), public.go_save_table(UUID, INTEGER, JSONB),
  public.go_pin_attempt(UUID, BOOLEAN, INTEGER, INTEGER), public.go_record_round(UUID, JSONB)
TO service_role;

-- API-Schema-Cache sofort neu laden, damit der Server die Tabellen direkt findet
NOTIFY pgrst, 'reload schema';
