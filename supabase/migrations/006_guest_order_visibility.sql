-- Original schema only. The profile-based policies from 004 already restrict order reads.
-- Guests use the signed per-order cookie through the server, never a public order feed.
BEGIN;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'orders'
      AND policyname = 'Owners and tracking customers can read orders'
  ) THEN
    ALTER POLICY "Owners and tracking customers can read orders" ON public.orders
      TO authenticated
      USING (
        customer_id = (SELECT auth.uid())
        OR restaurant_id IN (
          SELECT id FROM public.restaurants WHERE owner_id = (SELECT auth.uid())
        )
      );
  END IF;
END
$$;
COMMIT;
