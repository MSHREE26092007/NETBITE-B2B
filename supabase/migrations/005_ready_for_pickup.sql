CREATE OR REPLACE FUNCTION public.sync_order_status_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.food_total := COALESCE(NEW.food_total, NEW.item_total);
    NEW.item_total := COALESCE(NULLIF(NEW.item_total, 0), NEW.food_total, 0);
    IF NEW.status = 'new' AND NEW.order_status <> 'ORDER_PLACED' THEN
      NEW.status := CASE NEW.order_status
        WHEN 'RESTAURANT_ACCEPTED' THEN 'accepted'
        WHEN 'PREPARING' THEN 'preparing'
        WHEN 'READY_FOR_PICKUP' THEN 'ready' WHEN 'RIDER_ASSIGNED' THEN 'ready'
        WHEN 'PICKED_UP' THEN 'picked_up'
        WHEN 'DELIVERED' THEN 'delivered'
        WHEN 'CANCELLED' THEN 'cancelled'
        ELSE 'new'
      END;
    ELSE
      NEW.order_status := CASE NEW.status
        WHEN 'accepted' THEN 'RESTAURANT_ACCEPTED'
        WHEN 'preparing' THEN 'PREPARING'
        WHEN 'ready' THEN 'READY_FOR_PICKUP'
        WHEN 'picked_up' THEN 'PICKED_UP'
        WHEN 'delivered' THEN 'DELIVERED'
        WHEN 'cancelled' THEN 'CANCELLED'
        ELSE 'ORDER_PLACED'
      END;
    END IF;
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.order_status := CASE NEW.status
      WHEN 'accepted' THEN 'RESTAURANT_ACCEPTED'
      WHEN 'preparing' THEN 'PREPARING'
      WHEN 'ready' THEN 'READY_FOR_PICKUP'
      WHEN 'picked_up' THEN 'PICKED_UP'
      WHEN 'delivered' THEN 'DELIVERED'
      WHEN 'cancelled' THEN 'CANCELLED'
      ELSE 'ORDER_PLACED'
    END;
  ELSIF NEW.order_status IS DISTINCT FROM OLD.order_status THEN
    NEW.status := CASE NEW.order_status
      WHEN 'RESTAURANT_ACCEPTED' THEN 'accepted'
      WHEN 'PREPARING' THEN 'preparing'
      WHEN 'READY_FOR_PICKUP' THEN 'ready' WHEN 'RIDER_ASSIGNED' THEN 'ready'
      WHEN 'PICKED_UP' THEN 'picked_up'
      WHEN 'DELIVERED' THEN 'delivered'
      WHEN 'CANCELLED' THEN 'cancelled'
      ELSE 'new'
    END;
  END IF;

  NEW.food_total := COALESCE(NEW.food_total, NEW.item_total);
  NEW.item_total := COALESCE(NULLIF(NEW.item_total, 0), NEW.food_total, 0);
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
