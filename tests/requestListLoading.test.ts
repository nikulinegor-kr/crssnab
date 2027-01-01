import { expect, test } from "bun:test";
import { loadRequestList } from "../src/lib/requestListLoading";

test("fresh 100 rows are available before the rest finishes", async () => {
  const records = Array.from({ length: 1565 }, (_, id) => ({ id }));
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let preview: { id: number }[] = [];
  let finished = false;
  const ranges: number[][] = [];
  const pending = loadRequestList(async (from, to) => {
    ranges.push([from, to]);
    if (from) await gate;
    return records.slice(from, to + 1);
  }, rows => { preview = rows; }).then(rows => { finished = true; return rows; });
  await Promise.resolve();
  await Promise.resolve();
  expect(preview).toEqual(records.slice(0, 100));
  expect(finished).toBe(false);
  release();
  expect(await pending).toEqual(records);
  expect(ranges).toEqual([[0, 99], [100, 1099], [1100, 2099], [1565, 2564]]);
});

test("a smaller server cap cannot skip older rows", async () => {
  const records = Array.from({ length: 237 }, (_, id) => id);
  expect(await loadRequestList(async (from, to) => records.slice(from, Math.min(to + 1, from + 40)), () => {})).toEqual(records);
});

test("a failed background page never resolves a partial list", async () => {
  let preview: number[] = [];
  const error = new Error("read failed");
  await expect(loadRequestList(async from => {
    if (from) throw error;
    return [1, 2];
  }, rows => { preview = rows; })).rejects.toThrow("read failed");
  expect(preview).toEqual([1, 2]);
});

test("non-progressive consumers receive every row without a preview", async () => {
  const records = Array.from({ length: 1205 }, (_, id) => id);
  const ranges: number[][] = [];
  expect(await loadRequestList(async (from, to) => {
    ranges.push([from, to]);
    return records.slice(from, to + 1);
  })).toEqual(records);
  expect(ranges[0]).toEqual([0, 999]);
});

test("empty lists complete without a misleading preview", async () => {
  let calls = 0;
  expect(await loadRequestList(async () => [], () => { calls++; })).toEqual([]);
  expect(calls).toBe(0);
});