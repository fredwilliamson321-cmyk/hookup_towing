-- ============================================================================
-- HOOK UP TOWING SERVICES — numeric overflow repair
-- Run once if customer requests fail with: numeric field overflow
-- ============================================================================

ALTER TABLE public.tow_requests
  ALTER COLUMN distance_km TYPE numeric(9,2),
  ALTER COLUMN quoted_price_ghs TYPE numeric(12,2),
  ALTER COLUMN final_price_ghs TYPE numeric(12,2);

DO $$
BEGIN
  IF to_regclass('public.payments') IS NOT NULL THEN
    ALTER TABLE public.payments ALTER COLUMN amount_ghs TYPE numeric(12,2);
  END IF;

  IF to_regclass('public.driver_payouts') IS NOT NULL THEN
    ALTER TABLE public.driver_payouts ALTER COLUMN gross_amount_ghs TYPE numeric(12,2);
    ALTER TABLE public.driver_payouts ALTER COLUMN platform_fee_ghs TYPE numeric(12,2);
    ALTER TABLE public.driver_payouts ALTER COLUMN driver_amount_ghs TYPE numeric(12,2);
  END IF;
EXCEPTION
  WHEN undefined_column THEN
    -- Some older local databases do not have every payout/payment column yet.
    NULL;
END $$;

SELECT 'numeric overflow repair completed successfully' AS result;
