import { expect, test } from "bun:test";
import { readIntelligenceResponse } from "../src/lib/intelligenceResponse";

function stream(text: string) {
  return new ReadableStream<Uint8Array>({start(controller) {
    for (const byte of new TextEncoder().encode(text)) controller.enqueue(Uint8Array.of(byte));
    controller.close();
  }});
}
const frame = 'data: {"choices":[{"delta":{"content":"Ответ"}}],"drafts":[{"quantity":3}]}\r\n\r\n';
test("handles byte splits in Unicode, CRLF and completion markers", async () => {
  expect(await readIntelligenceResponse(stream(frame+"data: [DONE]\n\n"))).toEqual({content:"Ответ", drafts:[{quantity:3}]});
});
test("does not apply partial answers or drafts", async () => {
  for (const body of ["",frame,"data: [DONE]\n\n","data: {oops}\n\n"+frame+"data: [DONE]\n"]) {
    await expect(readIntelligenceResponse(stream(body))).rejects.toThrow();
  }
});
