import { describe, expect, test } from "bun:test";
import { parsePublicHttpUrl } from "../supabase/functions/_shared/publicUrl";

describe("адреса сайтов поставщиков", () => {
  test("обычный сайт принимается, протокол добавляется", () => {
    expect(parsePublicHttpUrl("example-supplier.ru/contacts")?.toString()).toBe("https://example-supplier.ru/contacts");
    expect(parsePublicHttpUrl("http://www.zavod.com")?.hostname).toBe("www.zavod.com");
  });

  test("внутренние адреса, IP и нестандартные порты отклоняются", () => {
    for (const raw of [
      "http://127.0.0.1/", "http://169.254.169.254/latest/meta-data", "http://[::1]/", "http://2130706433/",
      "http://0x7f.0.0.1/", "http://localhost/", "http://db.internal/", "https://printer.local/",
      "https://cfdwsdydbtwaljnidirf.supabase.co/rest/v1/", "https://site.ru:8443/", "https://user:pass@site.ru/",
      "ftp://site.ru/", "file:///etc/passwd", "intranet", "",
    ]) {
      expect(parsePublicHttpUrl(raw)).toBeNull();
    }
  });
});
