import { describe, expect, test } from "bun:test";
import { applyTabFilter, getAvailableTransitions, type TaskTab, type TransitionTask } from "../src/lib/taskHub";
import { PLANNER_STATUS_LABELS, type PlannerTaskStatus } from "../src/lib/plannerStatuses";

const me = "00000000-0000-0000-0000-000000000001";
describe("task hub role/status/acceptance matrix", () => {
  const statuses = Object.keys(PLANNER_STATUS_LABELS) as PlannerTaskStatus[];
  for (const role of ["assignee", "co-assignee", "reviewer", "creator", "admin", "stranger"] as const) {
    for (const status of statuses) for (const acceptance of [false, true]) {
      test(`${role} / ${status} / acceptance=${acceptance}`, () => {
        const task: TransitionTask = { status, requires_acceptance: acceptance, assignee_id: role === "assignee" ? me : "other", co_assignee_ids: role === "co-assignee" ? [me] : [], reviewer_id: role === "reviewer" ? me : "reviewer", created_by: role === "creator" ? me : "creator" };
        // Delegated tasks always return to their author for acceptance,
        // as enforced by enforce_planner_task_author_acceptance.
        const delegated = !!task.created_by && !!task.assignee_id && task.created_by !== task.assignee_id;
        const executor = ["assignee", "co-assignee", "creator", "admin"].includes(role);
        const controller = delegated ? role === "creator" : ["reviewer", "creator", "admin"].includes(role);
        let expected: string[] = [];
        if (executor) {
          const map: Record<PlannerTaskStatus, string[]> = {
            backlog: ["accepted", "waiting"], todo: ["accepted", "waiting"],
            accepted: ["in_progress", "waiting"], in_progress: [delegated || acceptance ? "review" : "done", "waiting"],
            waiting: ["in_progress"], review: [], rework: [delegated || acceptance ? "review" : "done", "waiting"], done: [],
          };
          expected = map[status];
        }
        if (status === "review" && controller) expected = ["done", "rework"];
        const actions = getAvailableTransitions(task, me, role === "admin");
        expect(actions.map(action => action.status)).toEqual(expected);
        for (const action of actions) {
          expect(action.label.trim().length).toBeGreaterThan(0);
          expect(action.dialog).toBe(action.status === "waiting" ? "waiting" : action.status === "rework" ? "rework" : undefined);
        }
      });
    }
  }
});

describe("task hub non-delegated tasks", () => {
  const task: TransitionTask = {
    status: "in_progress", requires_acceptance: false, assignee_id: me,
    co_assignee_ids: [], reviewer_id: "reviewer", created_by: me,
  };
  test("self-assigned tasks may finish without review", () => {
    expect(getAvailableTransitions(task, me, false).map(action => action.status)).toEqual(["done", "waiting"]);
  });
  test("explicit acceptance still requires review", () => {
    expect(getAvailableTransitions({ ...task, requires_acceptance: true }, me, false).map(action => action.status)).toEqual(["review", "waiting"]);
  });
  test("a reviewer can accept a non-delegated task", () => {
    expect(getAvailableTransitions({ ...task, status: "review" }, "reviewer", false).map(action => action.status)).toEqual(["done", "rework"]);
  });
});

describe("task hub server tab filters", () => {
  const today = "2026-10-30T00:00:00.000Z";
  const expected: Record<TaskTab, unknown[][]> = {
    all: [["neq", "status", "done"]],
    mine: [["neq", "status", "done"], ["or", `assignee_id.eq.${me},co_assignee_ids.cs.{${me}}`]],
    created: [["neq", "status", "done"], ["eq", "created_by", me], ["or", `assignee_id.is.null,assignee_id.neq.${me}`]],
    control: [["neq", "status", "done"], ["or", `reviewer_id.eq.${me},created_by.eq.${me}`], ["eq", "status", "review"]],
    overdue: [["neq", "status", "done"], ["lt", "due_date", today]],
    done: [["eq", "status", "done"], ["order", "completed_at", { ascending: false, nullsFirst: false }]],
    recurring: [["neq", "status", "done"], ["not", "recurrence", "is", null]],
  };
  for (const tab of Object.keys(expected) as TaskTab[]) {
    test(tab, () => {
      const calls: unknown[][] = [];
      const query: Record<string, (...args: unknown[]) => unknown> = {};
      for (const name of ["is", "eq", "neq", "or", "lt", "not", "order"]) query[name] = (...args) => { calls.push([name, ...args]); return query; };
      expect(applyTabFilter(query, tab, me, today)).toBe(query);
      expect(calls).toEqual([["is", "archived_at", null], ["eq", "hidden_auto", false], ...expected[tab]]);
    });
  }
});
