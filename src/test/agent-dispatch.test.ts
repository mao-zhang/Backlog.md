import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Core } from "../core/backlog.ts";
import {
	AgentDispatchManager,
	type AgentProfile,
	buildDispatchPrompt,
	DispatchConflictError,
	parseMiraAssistants,
} from "../server/agent-dispatch.ts";
import type { Task } from "../types/index.ts";

const tempDirs: string[] = [];

function makeTempDir(): string {
	const dir = mkdtempSync(join(tmpdir(), "backlog-dispatch-test-"));
	tempDirs.push(dir);
	return dir;
}

afterEach(() => {
	while (tempDirs.length > 0) {
		const dir = tempDirs.pop();
		if (dir) rmSync(dir, { recursive: true, force: true });
	}
});

const SAMPLE_TASK: Task = {
	id: "TASK-42",
	title: "优化看板视觉层次",
	status: "To Do",
	priority: "high",
	assignee: [],
	createdDate: "2026-12-30",
	labels: ["UI"],
	dependencies: [],
	description: "优化中文字体排版与卡片阴影层次。",
	acceptanceCriteriaItems: [
		{ index: 1, text: "中文字体栈包含 PingFang SC", checked: true },
		{ index: 2, text: "支持移动端 390px 无横向溢出", checked: false },
	],
};

const TEST_AGENTS: AgentProfile[] = [
	{
		id: "mira:architect-bot",
		assistantId: "architect-bot",
		name: "架构规划助手",
		kind: "mira",
		runtime: "opencode",
		model: "example/model-a",
		available: true,
	},
	{
		id: "mira:coder-bot",
		assistantId: "coder-bot",
		name: "主力编码助手",
		kind: "mira",
		runtime: "opencode",
		model: "example/model-b",
		available: true,
	},
];

describe("parseMiraAssistants", () => {
	test("maps valid Mira assistant entries into AgentProfile records", () => {
		const result = parseMiraAssistants(
			{
				assistants: [
					{
						id: "matrix",
						name: "Mira Bot",
						agent: "antigravity",
						model: "gemini-4-neon",
						job: "协调者\n\n负责分派任务。",
					},
					{ id: "   " },
					null,
				],
			},
			true,
		);
		expect(result).toHaveLength(1);
		expect(result[0]).toMatchObject({
			id: "mira:matrix",
			assistantId: "matrix",
			name: "Mira Bot",
			kind: "mira",
			runtime: "antigravity",
			model: "gemini-4-neon",
			available: true,
		});
		expect(result[0]?.description).toContain("协调者");
	});
});

describe("buildDispatchPrompt", () => {
	test("includes task metadata, acceptance criteria, custom instructions, and CLI writeback commands", () => {
		const prompt = buildDispatchPrompt({
			projectRoot: "/tmp/my-backlog",
			task: SAMPLE_TASK,
			agent: TEST_AGENTS[0]!,
			instruction: "先给方案再提问。",
		});
		expect(prompt).toContain("TASK-42");
		expect(prompt).toContain("优化看板视觉层次");
		expect(prompt).toContain("[x] #1 中文字体栈包含 PingFang SC");
		expect(prompt).toContain("[ ] #2 支持移动端 390px 无横向溢出");
		expect(prompt).toContain("先给方案再提问。");
		expect(prompt).toContain("backlog task edit TASK-42 --check-ac <序号>");
		expect(prompt).toContain("backlog task ask TASK-42");
	});
});

describe("AgentDispatchManager", () => {
	test("allows parallel multi-agent dispatches and rejects exact duplicate running agent on same task", async () => {
		const dir = makeTempDir();
		const events: Array<Record<string, unknown>> = [];
		const manager = new AgentDispatchManager(dir, { broadcast: (e) => events.push(e) }, join(dir, ".agent-runs.json"));

		const editedPatches: Array<Record<string, unknown>> = [];
		const fakeCore = {
			getTask: async (id: string) => (id === SAMPLE_TASK.id ? { ...SAMPLE_TASK } : null),
			editTaskOrDraft: async (_id: string, patch: Record<string, unknown>) => {
				editedPatches.push(patch);
			},
		} as unknown as Core;

		const run1 = await manager.dispatchTask(
			fakeCore,
			{ taskId: "TASK-42", agentId: "mira:architect-bot", moveToInProgress: true },
			{ skipSpawn: true, agentsOverride: TEST_AGENTS },
		);
		expect(run1.status).toBe("running");
		expect(editedPatches).toHaveLength(1);
		expect(editedPatches[0]).toEqual({ status: "In Progress", assignee: ["@架构规划助手"] });

		// Same task + different agent is allowed (parallel multi-agent collaboration).
		const run2 = await manager.dispatchTask(
			fakeCore,
			{ taskId: "TASK-42", agentId: "mira:coder-bot", moveToInProgress: false },
			{ skipSpawn: true, agentsOverride: TEST_AGENTS },
		);
		expect(run2.status).toBe("running");

		// Same task + exact same running agent is rejected with DispatchConflictError.
		await expect(
			manager.dispatchTask(
				fakeCore,
				{ taskId: "TASK-42", agentId: "mira:architect-bot" },
				{ skipSpawn: true, agentsOverride: TEST_AGENTS },
			),
		).rejects.toThrow(DispatchConflictError);

		expect(events.some((e) => e.type === "agent-run-updated")).toBe(true);
		expect(events.some((e) => e.type === "notification")).toBe(true);

		const canceled = manager.cancelRun(run1.id);
		expect(canceled.status).toBe("canceled");
		expect(manager.hasActiveRun("TASK-42", "mira:architect-bot")).toBe(false);
		expect(manager.hasActiveRun("TASK-42", "mira:coder-bot")).toBe(true);
	});

	test("caps notifications and supports markRead single and all", () => {
		const dir = makeTempDir();
		const manager = new AgentDispatchManager(dir, { broadcast: () => {} }, join(dir, ".agent-runs.json"));

		const first = manager.pushNotification({
			kind: "task_question",
			level: "warning",
			title: "Q1",
			body: "Body 1",
			taskId: "TASK-1",
		});
		manager.pushNotification({
			kind: "dispatch_succeeded",
			level: "success",
			title: "Done",
			body: "Body 2",
			taskId: "TASK-2",
		});
		expect(manager.listNotifications().unreadCount).toBe(2);

		expect(manager.markRead(first.id)).toBe(1);
		expect(manager.markRead()).toBe(0);
	});
});
