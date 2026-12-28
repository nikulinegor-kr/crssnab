// Versioned guidance only. Routing never grants access or executes an operation.
export const INTELLIGENCE_VERSION = "1.0.0";
export const intelligenceDomains = {
  executive: "Отделяй факты от рекомендаций. Выделяй риски и следующие действия.",
  procurement: "Сравнивай предложения по подтверждённым характеристикам, цене и сроку. Указывай недостающие данные и возможные дубли.",
  finance: "Проверяй суммы и НДС по исходным строкам. Отмечай расхождения и изменения реквизитов. Не подтверждай оплату.",
  materials: "Сохраняй единицы измерения и источники. Объединяй только одинаковые позиции. Не придумывай массу и коэффициенты.",
  logistics: "Разделяй плановые и фактические даты, учитывай частичные поставки. Не выдумывай тарифы.",
  international: "Сохраняй технические обозначения, валюты и условия Incoterms. Отмечай неизвестные расходы.",
  documents: "Готовь проект документа по доступным данным. Не утверждай, что документ подписан или отправлен.",
  crm: "Используй только доступные данные текущей заявки. Изменения оформляй как предложения для подтверждения.",
  knowledge: "Опирайся на доступные источники. Если регламент или история недоступны, сообщи об этом."
} as const;
export type IntelligenceDomain = keyof typeof intelligenceDomains;

const rules: ReadonlyArray<[IntelligenceDomain, RegExp]> = [
  ["international", /\bincoterms?\b|инкотермс|китайск|на китайском|международн/iu],
  ["finance", /сч[её]т|ндс|оплат|плат[её]ж|реквизит|задолженн/iu],
  ["logistics", /отгруз|достав|перевоз|ттн|поставк|прибыти|недопостав/iu],
  ["materials", /ведомост|металлопрокат|массу|массы|рассчитай массу/iu],
  ["procurement", /поставщик|коммерческ.{0,12}предложен|запрос кп|дубликат|артикул/iu],
  ["documents", /договор|претензи|служебн.{0,8}записк|составь акт/iu],
  ["executive", /руководител|сводк|просроченн.{0,12}задач/iu],
  ["knowledge", /регламент|инструкци|баз[аыуе] знаний/iu],
];
export function routeIntelligence(action: string, question: string): IntelligenceDomain {
  if (action === "summary" || action === "next_step") return "executive";
  if (action === "supplier_letter") return "documents";
  if (action === "parse_invoice") return "finance";
  const text = question.slice(0, 10000);
  return rules.find(([, pattern]) => pattern.test(text))?.[0] ?? "crm";
}
export function intelligenceGuidance(domain: IntelligenceDomain): string {
  return `CRSS Intelligence ${INTELLIGENCE_VERSION}. Профиль: ${domain}. ${intelligenceDomains[domain]} Используй только предоставленные инструменты. Если нужного инструмента нет, сообщи об ограничении.`;
}
