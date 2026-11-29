-- Migration 021: Widen legacy VARCHAR(64) itinerary/trip ID columns to TEXT and add metadata_json SSOT
-- Risk 2: API schemas allow up to 100 chars for trip_id/day_id/stop_id/poi_id while 008/014 created VARCHAR(64) columns.
-- Risk 4: Persist trip metadata (peopleCount, totalBudget, budgetScope, ideas, pacingLevel, preferences, transportPlan, coverImage, notes) in PostgreSQL SSOT.

DO $$
DECLARE
    col_record RECORD;
BEGIN
    FOR col_record IN
        SELECT table_name, column_name
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND data_type = 'character varying'
          AND character_maximum_length IS NOT NULL
          AND character_maximum_length < 128
          AND (
              (table_name = 'itineraries' AND column_name IN ('itinerary_id', 'user_id'))
              OR (table_name = 'itinerary_days' AND column_name IN ('itinerary_day_id', 'itinerary_id'))
              OR (table_name = 'itinerary_stops' AND column_name IN ('itinerary_stop_id', 'itinerary_day_id', 'poi_id'))
          )
    LOOP
        EXECUTE format(
            'ALTER TABLE public.%I ALTER COLUMN %I TYPE TEXT',
            col_record.table_name,
            col_record.column_name
        );
    END LOOP;
END $$;

ALTER TABLE public.itineraries
    ADD COLUMN IF NOT EXISTS metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb;
