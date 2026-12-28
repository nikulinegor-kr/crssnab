import { test, expect } from "bun:test";
import { collectIntelligenceSources, sourceAppendix } from "../supabase/functions/_shared/intelligenceSources.ts";
import { supplierUrl } from "../supabase/functions/_shared/supplierUrl.ts";
const id = "10000000-0000-4000-8000-000000000001";
test("source links use only verified UUIDs and escape labels", () => {
  const sources = collectIntelligenceSources("search_requests", {}, [
    { id, description: "Шкаф [IP65](https://evil.example)" }, { id: "javascript:alert(1)", description: "bad" },
  ]);
  const appendix = sourceAppendix([...sources, ...sources]);
  expect(sources).toHaveLength(1);
  expect(appendix).toContain(`/requests/${id}`);
  expect(appendix).not.toContain("](https://evil");
  expect(appendix.match(/\/requests\//g)).toHaveLength(1);
});
test("supplier reader permits only exact approved HTTPS hosts", () => {
  const hosts = ["supplier.example"];
  expect(supplierUrl("supplier.example/catalog", hosts)).toBe("https://supplier.example/catalog");
  for (const url of ["http://supplier.example", "https://supplier.example.evil.test", "https://127.0.0.1",
    "https://user@supplier.example", "https://supplier.example:8443", "file:///etc/passwd", "https://localhost"])
    expect(supplierUrl(url, hosts)).toBeNull();
});

test("warehouse, task and material sources link to existing sections", () => {
  for (const [tool, route] of [["search_warehouse","/warehouse"],["search_tasks","/tasks"],["search_materials","/material-statements"]]) {
    const sources=collectIntelligenceSources(tool,{},[{id,name:"Источник",title:"Источник"}]);
    expect(sources).toHaveLength(1);
    expect(sourceAppendix(sources)).toContain(route);
  }
});
