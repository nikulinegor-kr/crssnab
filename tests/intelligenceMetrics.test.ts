import { test, expect } from "bun:test";
import { intelligenceDeliveryOverdue } from "../supabase/functions/_shared/intelligenceMetrics";
test("delivery overdue excludes closed, received and today's deliveries", () => {
  const today="2026-12-28";
  for(const status of ["Выполнено","Доставлено","Закрыто","Отменено","Отмена"])
    expect(intelligenceDeliveryOverdue({status,delivery_date:"2026-12-01"},today)).toBe(false);
  expect(intelligenceDeliveryOverdue({status:"В пути",delivery_date:"2026-12-01",actual_arrival_date:"2026-12-02"},today)).toBe(false);
  expect(intelligenceDeliveryOverdue({status:"В пути",delivery_date:"2026-12-28"},today)).toBe(false);
  expect(intelligenceDeliveryOverdue({status:"В пути",planned_delivery_date:"2026-12-27",delivery_date:"2026-12-30"},today)).toBe(true);
  expect(intelligenceDeliveryOverdue({status:"В пути"},today)).toBe(false);
});
