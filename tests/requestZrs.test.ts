import { describe, expect, it } from "bun:test";
import { buildRequestZrsFields, buildRequestZrsLines } from "../src/lib/requestZrs";

describe("request ZRS text", () => {
  it("includes delivery days and order duration while preserving the request fields", () => {
    const values = {
      request_date: "2026-11-22",
      description: "Закупка кабеля",
      applicant: "Иван Петров",
      priority: "Планово",
      availability_delivery_time: "Под заказ",
      estimated_delivery_days: 14,
      order_days: 30,
      payment_percentage: 50,
      executor: "Анна Смирнова",
    };

    expect(buildRequestZrsLines(values, "Склад №1")).toEqual([
      "Дата заявки: 22.11.2026",
      "Объект: Склад №1",
      "Заявка: Закупка кабеля",
      "Заявитель: Иван Петров",
      "Приоритет: Планово",
      "Наличие: Под заказ (30 дн.)",
      "Срок доставки: 14 дн.",
      "Оплата: 50%",
      "Исполнил: Анна Смирнова",
    ]);
  });

  it("adds a filled request comment without losing line breaks", () => {
    const values = {
      description: "Закупка кабеля",
      comments: "Согласовать марку.\nДоставить на объект.",
    };

    expect(buildRequestZrsFields(values)).toContainEqual([
      "Комментарий",
      "Согласовать марку.\nДоставить на объект.",
    ]);
    expect(buildRequestZrsLines(values)).toContain(
      "Комментарий: Согласовать марку.\nДоставить на объект.",
    );
  });

  it("omits an empty or whitespace-only request comment", () => {
    for (const comments of [null, "", "   \n  "]) {
      expect(buildRequestZrsFields({ comments }).some(([label]) => label === "Комментарий")).toBe(false);
    }
  });
});
