import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type { Core } from "../core/backlog.ts";
import type { Task } from "../types/index.ts";

export type AgentKind = "mira" | "opencode" | "pi";
export type AgentRunStatus = "running" | "succeeded" | "failed" | "canceled";
export type NotificationKind =
	"dispatch_started" | "dispatch_succeeded" | "dispatch_failed" | "task_question" | "task_updated";
export type NotificationLevel = "info" | "success" | "warning" | "error";

export interface AgentProfile {
	id: string;
	assistantId?: string;
	name: string;
	kind: AgentKind;
	runtime: string;
	model?: string;
	workdir?: string;
	description?: string;
	available: boolean;
}

export interface AgentRun {
	id: string;
	projectId?: string;
	taskId: string;
	taskTitle: string;
	agentId: string;
	agentName: string;
	agentKind: AgentKind;
	model?: string;
	workdir: string;
	instruction?: string;
	status: AgentRunStatus;
	startedAt: string;
	finishedAt?: string;
	summary?: string;
	error?: string;
	sessionKey?: string;
	outputTail: string;
}

export interface NotificationItem {
	id: string;
	kind: NotificationKind;
	level: NotificationLevel;
	title: string;
	body: string;
	taskId?: string;
	agentName?: string;
	runId?: string;
	createdAt: string;
	read: boolean;
}

export interface DispatchInput {
	projectId?: string;
	taskId: string;
	agentId: string;
	instruction?: string;
	workdir?: string;
	moveToInProgress?: boolean;
	useWorktree?: boolean;
}

export class DispatchConflictError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "DispatchConflictError";
	}
}

export class DispatchNotFoundError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "DispatchNotFoundError";
	}
}

interface RawMiraAssistant {
	id?: unknown;
	name?: unknown;
	agent?: unknown;
	model?: unknown;
	workdir?: unknown;
	job?: unknown;
}

const MAX_NOTIFICATIONS = 60;
const MAX_RUNS = 50;
const MAX_OUTPUT_TAIL = 4000;
const RUNS_STATE_FILE = ".agent-runs.json";

function firstExisting(paths: string[]): string | undefined {
	for (const p of paths) {
		if (p && existsSync(p)) return p;
	}
	return undefined;
}

function resolveOnPath(bin: string): string | undefined {
	try {
		const found = Bun.which(bin);
		return found ?? undefined;
	} catch {
		return undefined;
	}
}

function summarizeJob(job: unknown): string | undefined {
	if (typeof job !== "string") return undefined;
	const clean = job.replace(/\s+/g, " ").trim();
	if (!clean) return undefined;
	return clean.length > 140 ? `${clean.slice(0, 140)}…` : clean;
}

export function resolveLocalBinaries(home = homedir()) {
	const mirasimBin = firstExisting([join(home, ".mirasim/bin/mirasim")]) ?? resolveOnPath("mirasim");
	const opencodeBin =
		firstExisting([join(home, ".mirasim/agents/opencode/current/bin/opencode")]) ?? resolveOnPath("opencode");
	const piBin = firstExisting([join(home, ".mirasim/agents/pi/current/bin/pi")]) ?? resolveOnPath("pi");
	const assistantsFile = join(home, ".mirasim/chat/assistants.json");
	const miraTokenFile = join(home, ".mirasim/run/local-4970.token");
	return { mirasimBin, opencodeBin, piBin, assistantsFile, miraTokenFile };
}

export function parseMiraAssistants(rawJson: unknown, miraAvailable: boolean): AgentProfile[] {
	if (!rawJson || typeof rawJson !== "object") return [];
	const record = rawJson as { assistants?: unknown };
	if (!Array.isArray(record.assistants)) return [];
	const out: AgentProfile[] = [];
	for (const item of record.assistants) {
		if (!item || typeof item !== "object") continue;
		const a = item as RawMiraAssistant;
		if (typeof a.id !== "string" || !a.id.trim()) continue;
		const id = a.id.trim();
		const name = typeof a.name === "string" && a.name.trim() ? a.name.trim() : id;
		const runtime = typeof a.agent === "string" && a.agent.trim() ? a.agent.trim() : "antigravity";
		out.push({
			id: `mira:${id}`,
			assistantId: id,
			name,
			kind: "mira",
			runtime,
			model: typeof a.model === "string" && a.model.trim() ? a.model.trim() : undefined,
			workdir: typeof a.workdir === "string" && a.workdir.trim() ? a.workdir.trim() : undefined,
			description: summarizeJob(a.job),
			available: miraAvailable,
		});
	}
	return out;
}

export async function probeMiraOnline(miraTokenFile: string): Promise<boolean> {
	if (!existsSync(miraTokenFile)) return false;
	try {
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), 800);
		await fetch("http://127.0.0.1:4970/", { signal: controller.signal }).finally(() => clearTimeout(timer));
		return true;
	} catch {
		return false;
	}
}

export async function discoverLocalAgents(home = homedir()): Promise<{
	agents: AgentProfile[];
	miraOnline: boolean;
}> {
	const bins = resolveLocalBinaries(home);
	const miraOnline = await probeMiraOnline(bins.miraTokenFile);
	const miraAvailable = Boolean(bins.mirasimBin);
	const agents: AgentProfile[] = [];

	if (existsSync(bins.assistantsFile)) {
		try {
			const parsed = JSON.parse(readFileSync(bins.assistantsFile, "utf-8"));
			agents.push(...parseMiraAssistants(parsed, miraAvailable));
		} catch {
			// Ignore malformed Mira assistants file.
		}
	}

	if (bins.opencodeBin) {
		agents.push({
			id: "opencode:local",
			name: "OpenCode 本地直连",
			kind: "opencode",
			runtime: "opencode",
			description: "直接在本机调用 OpenCode 执行任务（无需 Mira 桌面端常驻）。",
			available: true,
		});
	}

	if (bins.piBin) {
		agents.push({
			id: "pi:local",
			name: "Pi 轻量直连",
			kind: "pi",
			runtime: "pi",
			description: "直接在本机调用 Pi 非交互模式快速分析或执行任务。",
			available: true,
		});
	}

	return { agents, miraOnline };
}

export function buildDispatchPrompt(params: {
	projectRoot: string;
	task: Task;
	agent: AgentProfile;
	instruction?: string;
}): string {
	const { projectRoot, task, agent, instruction } = params;
	const criteriaLines = (task.acceptanceCriteriaItems ?? []).map(
		(item) => `  - [${item.checked ? "x" : " "}] #${item.index} ${item.text}`,
	);
	const openQuestions = (task.questions ?? [])
		.filter((q) => q.answers.length === 0)
		.map((q) => `  - Q${q.index}: ${q.body}`);

	const sections: string[] = [
		`你被从 Backlog.md 个人任务看板派发来推进任务 ${task.id}（${task.title}）。`,
		"",
		"【任务信息】",
		`- 看板根目录：${projectRoot}`,
		`- 任务编号：${task.id}`,
		`- 当前状态：${task.status}`,
		`- 优先级：${task.priority || "未设置"}`,
		task.labels?.length ? `- 标签：${task.labels.join("、")}` : "",
		task.description?.trim() ? `- 描述：\n${task.description.trim()}` : "",
		criteriaLines.length ? `- 验收标准：\n${criteriaLines.join("\n")}` : "",
		task.implementationPlan?.trim() ? `- 现有实现计划：\n${task.implementationPlan.trim()}` : "",
		openQuestions.length ? `- 尚未回答的问题：\n${openQuestions.join("\n")}` : "",
	].filter(Boolean);

	if (instruction?.trim()) {
		sections.push("", "【本次补充指令】", instruction.trim());
	}

	sections.push(
		"",
		"【回写看板约定】",
		"1. 推进过程或阶段结论请通过本机命令写回任务（不要直接破坏任务文件结构）：",
		`   cd "${projectRoot}" && backlog task edit ${task.id} --notes "你的阶段记录"`,
		"2. 每完成一条可验证的验收标准，执行：",
		`   cd "${projectRoot}" && backlog task edit ${task.id} --check-ac <序号>`,
		"3. 遇到必须由我拍板的业务取舍或缺少关键前提时，请停下并提问（会自动进入「待你处理」队列并提醒我）：",
		`   cd "${projectRoot}" && backlog task ask ${task.id} "你的问题" --author "@${agent.name}"`,
		"4. 完成后请给出简洁中文总结（包含已验证结果与未完成项）。",
	);

	return sections.join("\n");
}

function appendTail(current: string, chunk: string): string {
	const combined = current + chunk;
	return combined.length > MAX_OUTPUT_TAIL ? combined.slice(combined.length - MAX_OUTPUT_TAIL) : combined;
}

function makeId(prefix: string): string {
	return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function parseMiraOutput(raw: string): { text?: string; error?: string; sessionKey?: string } | null {
	const trimmed = raw.trim();
	if (!trimmed) return null;
	// mirasim ui-cli emits one JSON object on stdout; take the last JSON block if preceded by notices.
	const lastBrace = trimmed.lastIndexOf("\n{");
	const candidate = lastBrace >= 0 ? trimmed.slice(lastBrace + 1) : trimmed;
	try {
		const parsed = JSON.parse(candidate) as {
			text?: unknown;
			error?: unknown;
			sessionKey?: unknown;
		};
		if (typeof parsed !== "object" || parsed === null) return null;
		return {
			text: typeof parsed.text === "string" ? parsed.text : undefined,
			error: typeof parsed.error === "string" ? parsed.error : undefined,
			sessionKey: typeof parsed.sessionKey === "string" ? parsed.sessionKey : undefined,
		};
	} catch {
		return null;
	}
}

export interface AgentDispatchCallbacks {
	broadcast: (event: Record<string, unknown>) => void;
	onTaskMutated?: () => void;
}

export class AgentDispatchManager {
	private runs = new Map<string, AgentRun>();
	private notifications: NotificationItem[] = [];
	private procs = new Map<string, ReturnType<typeof Bun.spawn>>();
	private readonly statePath: string;

	constructor(
		private readonly projectRoot: string,
		private readonly callbacks: AgentDispatchCallbacks,
		statePath?: string,
	) {
		this.statePath = statePath ?? join(resolve(projectRoot), RUNS_STATE_FILE);
		this.loadState();
	}

	private loadState(): void {
		if (!existsSync(this.statePath)) return;
		try {
			const raw = JSON.parse(readFileSync(this.statePath, "utf-8")) as {
				runs?: AgentRun[];
				notifications?: NotificationItem[];
			};
			if (Array.isArray(raw.runs)) {
				for (const run of raw.runs.slice(0, MAX_RUNS)) {
					// Runs left "running" after a server restart are no longer live.
					const normalized: AgentRun =
						run.status === "running"
							? {
									...run,
									status: "failed",
									finishedAt: run.finishedAt ?? new Date().toISOString(),
									error: run.error ?? "服务重启，上次运行已中断。",
								}
							: run;
					this.runs.set(normalized.id, normalized);
				}
			}
			if (Array.isArray(raw.notifications)) {
				this.notifications = raw.notifications.slice(0, MAX_NOTIFICATIONS);
			}
		} catch {
			// Start with clean state if persistence file is corrupted.
		}
	}

	private saveState(): void {
		try {
			const dir = dirname(this.statePath);
			if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
			const payload = {
				runs: this.listRuns().slice(0, MAX_RUNS),
				notifications: this.notifications.slice(0, MAX_NOTIFICATIONS),
			};
			writeFileSync(this.statePath, JSON.stringify(payload, null, 2), "utf-8");
		} catch {
			// Non-fatal: keep in-memory state working even if disk write fails.
		}
	}

	listRuns(taskId?: string): AgentRun[] {
		const list = [...this.runs.values()];
		list.sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
		if (!taskId) return list;
		const upper = taskId.trim().toUpperCase();
		return list.filter((r) => r.taskId.toUpperCase() === upper);
	}

	getRun(runId: string): AgentRun | undefined {
		return this.runs.get(runId);
	}

	listNotifications(): { notifications: NotificationItem[]; unreadCount: number } {
		const unreadCount = this.notifications.filter((n) => !n.read).length;
		return { notifications: this.notifications, unreadCount };
	}

	markRead(id?: string): number {
		for (const item of this.notifications) {
			if (!id || item.id === id) item.read = true;
		}
		this.saveState();
		return this.notifications.filter((n) => !n.read).length;
	}

	pushNotification(input: Omit<NotificationItem, "id" | "createdAt" | "read">): NotificationItem {
		const item: NotificationItem = {
			...input,
			id: makeId("ntf"),
			createdAt: new Date().toISOString(),
			read: false,
		};
		this.notifications = [item, ...this.notifications].slice(0, MAX_NOTIFICATIONS);
		this.saveState();
		this.callbacks.broadcast({ type: "notification", notification: item });
		return item;
	}

	private emitRunUpdate(run: AgentRun): void {
		this.runs.set(run.id, run);
		this.saveState();
		this.callbacks.broadcast({ type: "agent-run-updated", run });
	}

	hasActiveRun(taskId: string, agentId: string): boolean {
		const upper = taskId.trim().toUpperCase();
		for (const run of this.runs.values()) {
			if (run.status === "running" && run.taskId.toUpperCase() === upper && run.agentId === agentId) {
				return true;
			}
		}
		return false;
	}

	async dispatchTask(
		core: Core,
		input: DispatchInput,
		options?: { skipSpawn?: boolean; agentsOverride?: AgentProfile[] },
	): Promise<AgentRun> {
		const taskId = input.taskId?.trim();
		const agentId = input.agentId?.trim();
		if (!taskId || !agentId) {
			throw new Error("taskId and agentId are required.");
		}
		if (this.hasActiveRun(taskId, agentId)) {
			throw new DispatchConflictError(`${taskId} 已有一个相同的智能体正在运行中。`);
		}

		const task = await core.getTask(taskId);
		if (!task) {
			throw new DispatchNotFoundError(`未找到任务 ${taskId}`);
		}

		const agents = options?.agentsOverride ?? (await discoverLocalAgents()).agents;
		const agent = agents.find((a) => a.id === agentId);
		if (!agent) {
			throw new DispatchNotFoundError(`未找到智能体 ${agentId}`);
		}
		if (!agent.available) {
			throw new Error(`智能体 ${agent.name} 当前不可用。`);
		}

		const effectiveWorkdir = input.workdir?.trim() || this.projectRoot;
		const moveToInProgress = input.moveToInProgress !== false;

		if (moveToInProgress) {
			const assignHandle = `@${agent.name.replace(/\s+/g, "")}`;
			const nextAssignees = task.assignee.includes(assignHandle) ? task.assignee : [...task.assignee, assignHandle];
			const patch: { status?: string; assignee?: string[] } = {};
			if (/^(to do|todo|待办)$/i.test(task.status.trim())) {
				patch.status = "In Progress";
			}
			if (nextAssignees.length !== task.assignee.length) {
				patch.assignee = nextAssignees;
			}
			if (Object.keys(patch).length > 0) {
				try {
					await core.editTaskOrDraft(task.id, patch);
					this.callbacks.onTaskMutated?.();
				} catch {
					// Proceed with dispatch even if metadata auto-update is declined by a lock/hook.
				}
			}
		}

		const run: AgentRun = {
			id: makeId("run"),
			projectId: input.projectId,
			taskId: task.id,
			taskTitle: task.title,
			agentId: agent.id,
			agentName: agent.name,
			agentKind: agent.kind,
			model: agent.model,
			workdir: effectiveWorkdir,
			instruction: input.instruction?.trim() || undefined,
			status: "running",
			startedAt: new Date().toISOString(),
			outputTail: "",
		};

		this.emitRunUpdate(run);
		this.pushNotification({
			kind: "dispatch_started",
			level: "info",
			title: `已派发 ${agent.name} → ${task.id}`,
			body: task.title,
			taskId: task.id,
			agentName: agent.name,
			runId: run.id,
		});

		if (!options?.skipSpawn) {
			const prompt = buildDispatchPrompt({
				projectRoot: this.projectRoot,
				task,
				agent,
				instruction: input.instruction,
			});
			this.spawnAgentProcess(run, agent, prompt, Boolean(input.useWorktree));
		}

		return run;
	}

	private spawnAgentProcess(run: AgentRun, agent: AgentProfile, prompt: string, useWorktree: boolean): void {
		const bins = resolveLocalBinaries();
		let cmd: string[] = [];
		let cwd = run.workdir;

		if (agent.kind === "mira") {
			if (!bins.mirasimBin || !agent.assistantId) {
				this.finishRun(run.id, "failed", undefined, "未找到 Mira 命令行工具 mirasim。");
				return;
			}
			cmd = [
				bins.mirasimBin,
				"ui-cli",
				"--port",
				"4970",
				"prompt",
				"--assistant",
				agent.assistantId,
				"--cwd",
				run.workdir,
				"--timeout",
				"600000",
				...(useWorktree ? ["--worktree"] : []),
				"--text",
				prompt,
			];
			cwd = this.projectRoot;
		} else if (agent.kind === "opencode") {
			if (!bins.opencodeBin) {
				this.finishRun(run.id, "failed", undefined, "未找到 OpenCode 可执行文件。");
				return;
			}
			cmd = [bins.opencodeBin, "run", "--dir", run.workdir, prompt];
			cwd = run.workdir;
		} else {
			if (!bins.piBin) {
				this.finishRun(run.id, "failed", undefined, "未找到 Pi 可执行文件。");
				return;
			}
			cmd = [bins.piBin, "-p", prompt];
			cwd = run.workdir;
		}

		let proc: ReturnType<typeof Bun.spawn>;
		try {
			proc = Bun.spawn(cmd, {
				cwd,
				stdout: "pipe",
				stderr: "pipe",
				env: { ...process.env },
			});
		} catch (error) {
			this.finishRun(run.id, "failed", undefined, error instanceof Error ? error.message : String(error));
			return;
		}

		this.procs.set(run.id, proc);
		let rawStdout = "";
		let rawStderr = "";
		let lastEmit = 0;

		const pump = async (stream: ReadableStream<Uint8Array> | null, isErr: boolean) => {
			if (!stream) return;
			const reader = stream.getReader();
			const decoder = new TextDecoder();
			try {
				while (true) {
					const { done, value } = await reader.read();
					if (done) break;
					const text = decoder.decode(value, { stream: true });
					if (isErr) rawStderr += text;
					else rawStdout += text;
					const current = this.runs.get(run.id);
					if (current && current.status === "running") {
						current.outputTail = appendTail(current.outputTail, text);
						const now = Date.now();
						if (now - lastEmit > 600) {
							lastEmit = now;
							this.emitRunUpdate({ ...current });
						}
					}
				}
			} catch {
				// Stream closed on cancel/exit.
			}
		};

		const stdoutDone = pump(proc.stdout as ReadableStream<Uint8Array> | null, false);
		const stderrDone = pump(proc.stderr as ReadableStream<Uint8Array> | null, true);

		void (async () => {
			try {
				const exitCode = await proc.exited;
				await Promise.allSettled([stdoutDone, stderrDone]);
				this.procs.delete(run.id);
				const current = this.runs.get(run.id);
				if (!current || current.status === "canceled") return;

				if (agent.kind === "mira") {
					const parsed = parseMiraOutput(rawStdout);
					if (parsed) {
						if (parsed.sessionKey) current.sessionKey = parsed.sessionKey;
						if (parsed.error || exitCode !== 0) {
							this.finishRun(
								run.id,
								"failed",
								undefined,
								parsed.error || rawStderr.trim().slice(-400) || `进程退出码 ${exitCode}`,
							);
							return;
						}
						const summary = (parsed.text ?? "").trim().slice(0, 260) || "已完成本次推进。";
						this.finishRun(run.id, "succeeded", summary);
						return;
					}
				}

				if (exitCode === 0) {
					const summary = (rawStdout || rawStderr).trim().slice(-260) || "已完成本次推进。";
					this.finishRun(run.id, "succeeded", summary);
				} else {
					const errText = (rawStderr || rawStdout).trim().slice(-400) || `进程退出码 ${exitCode}`;
					this.finishRun(run.id, "failed", undefined, errText);
				}
			} catch (error) {
				this.procs.delete(run.id);
				this.finishRun(run.id, "failed", undefined, error instanceof Error ? error.message : String(error));
			}
		})();
	}

	private finishRun(runId: string, status: AgentRunStatus, summary?: string, error?: string): void {
		const current = this.runs.get(runId);
		if (!current || current.status === "canceled") return;
		const updated: AgentRun = {
			...current,
			status,
			finishedAt: new Date().toISOString(),
			summary: summary ?? current.summary,
			error: error ?? current.error,
		};
		this.emitRunUpdate(updated);
		if (status === "succeeded") {
			this.pushNotification({
				kind: "dispatch_succeeded",
				level: "success",
				title: `${updated.agentName} 已完成 ${updated.taskId}`,
				body: updated.summary ? updated.summary.replace(/\s+/g, " ").slice(0, 120) : updated.taskTitle,
				taskId: updated.taskId,
				agentName: updated.agentName,
				runId: updated.id,
			});
			this.callbacks.onTaskMutated?.();
		} else if (status === "failed") {
			this.pushNotification({
				kind: "dispatch_failed",
				level: "error",
				title: `${updated.agentName} 执行 ${updated.taskId} 失败`,
				body: updated.error ? updated.error.replace(/\s+/g, " ").slice(0, 140) : updated.taskTitle,
				taskId: updated.taskId,
				agentName: updated.agentName,
				runId: updated.id,
			});
		}
	}

	cancelRun(runId: string): AgentRun {
		const current = this.runs.get(runId);
		if (!current) {
			throw new DispatchNotFoundError(`未找到运行记录 ${runId}`);
		}
		if (current.status !== "running") return current;
		const proc = this.procs.get(runId);
		if (proc) {
			try {
				proc.kill();
			} catch {
				// Already exited.
			}
			this.procs.delete(runId);
		}
		const updated: AgentRun = {
			...current,
			status: "canceled",
			finishedAt: new Date().toISOString(),
			error: "已手动终止。",
		};
		this.emitRunUpdate(updated);
		this.pushNotification({
			kind: "task_updated",
			level: "warning",
			title: `已终止 ${updated.agentName} · ${updated.taskId}`,
			body: updated.taskTitle,
			taskId: updated.taskId,
			agentName: updated.agentName,
			runId: updated.id,
		});
		return updated;
	}

	stopAll(): void {
		for (const [id, proc] of this.procs) {
			try {
				proc.kill();
			} catch {
				// Ignore cleanup errors.
			}
			this.procs.delete(id);
		}
	}
}
