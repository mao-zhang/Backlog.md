import type React from "react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Task } from "../../types";
import { openQuestionCount } from "../../utils/task-questions";
import { useBrowserAccess } from "./BrowserAccessContext";
import { useI18n } from "./I18nContext";
import { agentText } from "../components/agent/agent-i18n";

export interface AgentProfile {
	id: string;
	assistantId?: string;
	name: string;
	kind: "mira" | "opencode" | "pi";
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
	agentKind: "mira" | "opencode" | "pi";
	model?: string;
	workdir: string;
	instruction?: string;
	status: "running" | "succeeded" | "failed" | "canceled";
	startedAt: string;
	finishedAt?: string;
	summary?: string;
	error?: string;
	sessionKey?: string;
	outputTail: string;
}

export interface NotificationItem {
	id: string;
	kind: "dispatch_started" | "dispatch_succeeded" | "dispatch_failed" | "task_question" | "task_updated";
	level: "info" | "success" | "warning" | "error";
	title: string;
	body: string;
	taskId?: string;
	agentName?: string;
	runId?: string;
	createdAt: string;
	read: boolean;
}

export interface ToastItem {
	id: string;
	level: NotificationItem["level"];
	title: string;
	body?: string;
	taskId?: string;
	agentName?: string;
	createdAt: number;
}

export interface DispatchRequest {
	taskId: string;
	agentId: string;
	instruction?: string;
	workdir?: string;
	moveToInProgress?: boolean;
	useWorktree?: boolean;
}

interface AgentNotificationsContextValue {
	agents: AgentProfile[];
	miraOnline: boolean;
	defaultWorkdir: string;
	runs: AgentRun[];
	runningCount: number;
	runningByTaskId: Map<string, AgentRun[]>;
	runsByTaskId: Map<string, AgentRun[]>;
	notifications: NotificationItem[];
	unreadCount: number;
	toasts: ToastItem[];
	desktopAlertsEnabled: boolean;
	desktopPermission: NotificationPermission | "unsupported";
	toggleDesktopAlerts: () => Promise<void>;
	dispatchTarget: Task | null;
	openDispatchModal: (task: Task) => void;
	closeDispatchModal: () => void;
	centerOpen: boolean;
	centerTab: "notifications" | "runs";
	openCenter: (tab?: "notifications" | "runs") => void;
	closeCenter: () => void;
	refreshAgents: () => Promise<void>;
	dispatchTask: (req: DispatchRequest) => Promise<AgentRun>;
	cancelRun: (runId: string) => Promise<void>;
	markNotificationRead: (id?: string) => Promise<void>;
	dismissToast: (id: string) => void;
}

const AgentNotificationsContext = createContext<AgentNotificationsContextValue | null>(null);

const DESKTOP_PREF_KEY = "backlog:desktopAlertsEnabled";
const MAX_TOASTS = 4;

export function AgentNotificationsProvider({
	tasks,
	isLoaded,
	onOpenTaskById,
	children,
}: {
	tasks: Task[];
	isLoaded: boolean;
	onOpenTaskById: (taskId: string) => void;
	children: React.ReactNode;
}) {
	const { canWrite } = useBrowserAccess();
	const { locale } = useI18n();
	const [agents, setAgents] = useState<AgentProfile[]>([]);
	const [miraOnline, setMiraOnline] = useState(false);
	const [defaultWorkdir, setDefaultWorkdir] = useState("");
	const [runs, setRuns] = useState<AgentRun[]>([]);
	const [notifications, setNotifications] = useState<NotificationItem[]>([]);
	const [toasts, setToasts] = useState<ToastItem[]>([]);
	const [dispatchTarget, setDispatchTarget] = useState<Task | null>(null);
	const [centerOpen, setCenterOpen] = useState(false);
	const [centerTab, setCenterTab] = useState<"notifications" | "runs">("notifications");
	const [desktopPermission, setDesktopPermission] = useState<NotificationPermission | "unsupported">(() => {
		if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
		return window.Notification.permission;
	});
	const [desktopAlertsEnabled, setDesktopAlertsEnabled] = useState<boolean>(() => {
		if (typeof window === "undefined") return false;
		return window.localStorage.getItem(DESKTOP_PREF_KEY) === "true";
	});

	const desktopEnabledRef = useRef(desktopAlertsEnabled);
	desktopEnabledRef.current = desktopAlertsEnabled;
	const onOpenTaskByIdRef = useRef(onOpenTaskById);
	onOpenTaskByIdRef.current = onOpenTaskById;

	const pushToast = useCallback((item: Omit<ToastItem, "createdAt">) => {
		const toast: ToastItem = { ...item, createdAt: Date.now() };
		setToasts((prev) => [toast, ...prev.filter((t) => t.id !== toast.id)].slice(0, MAX_TOASTS));
		const duration = item.level === "error" || item.level === "warning" ? 8000 : 5000;
		window.setTimeout(() => {
			setToasts((prev) => prev.filter((t) => t.id !== toast.id));
		}, duration);
	}, []);

	const fireDesktopAlert = useCallback((title: string, body: string, taskId?: string) => {
		if (!desktopEnabledRef.current) return;
		if (typeof window === "undefined" || !("Notification" in window)) return;
		if (window.Notification.permission !== "granted") return;
		try {
			const n = new window.Notification(title, { body, tag: taskId || title });
			n.onclick = () => {
				window.focus();
				if (taskId) onOpenTaskByIdRef.current(taskId);
				n.close();
			};
		} catch {
			// Ignore browser restriction errors.
		}
	}, []);

	const toggleDesktopAlerts = useCallback(async () => {
		if (typeof window === "undefined" || !("Notification" in window)) {
			setDesktopPermission("unsupported");
			return;
		}
		if (desktopAlertsEnabled) {
			setDesktopAlertsEnabled(false);
			window.localStorage.setItem(DESKTOP_PREF_KEY, "false");
			return;
		}
		let perm = window.Notification.permission;
		if (perm === "default") {
			perm = await window.Notification.requestPermission();
			setDesktopPermission(perm);
		}
		if (perm === "granted") {
			setDesktopAlertsEnabled(true);
			window.localStorage.setItem(DESKTOP_PREF_KEY, "true");
		}
	}, [desktopAlertsEnabled]);

	const refreshAgents = useCallback(async () => {
		if (!canWrite) return;
		try {
			const res = await fetch("/api/agents");
			if (!res.ok) return;
			const data = (await res.json()) as {
				agents?: AgentProfile[];
				miraOnline?: boolean;
				defaultWorkdir?: string;
			};
			setAgents(Array.isArray(data.agents) ? data.agents : []);
			setMiraOnline(Boolean(data.miraOnline));
			if (typeof data.defaultWorkdir === "string") setDefaultWorkdir(data.defaultWorkdir);
		} catch {
			// Silently ignore when server does not expose dispatch routes (e.g., static export).
		}
	}, [canWrite]);

	const refreshState = useCallback(async () => {
		if (!canWrite) return;
		try {
			const [runsRes, notifRes] = await Promise.all([fetch("/api/agents/runs"), fetch("/api/notifications")]);
			if (runsRes.ok) {
				const data = (await runsRes.json()) as { runs?: AgentRun[] };
				if (Array.isArray(data.runs)) setRuns(data.runs);
			}
			if (notifRes.ok) {
				const data = (await notifRes.json()) as { notifications?: NotificationItem[] };
				if (Array.isArray(data.notifications)) setNotifications(data.notifications);
			}
		} catch {
			// Ignore transient fetch errors.
		}
	}, [canWrite]);

	useEffect(() => {
		if (!canWrite) return;
		void refreshAgents();
		void refreshState();
	}, [canWrite, refreshAgents, refreshState]);

	// Listen to custom JSON WebSocket messages relayed from App.tsx
	useEffect(() => {
		if (!canWrite) return;
		const handler = (event: Event) => {
			const detail = (event as CustomEvent<Record<string, unknown>>).detail;
			if (!detail || typeof detail !== "object") return;
			if (detail.type === "agent-run-updated" && detail.run && typeof detail.run === "object") {
				const run = detail.run as AgentRun;
				setRuns((prev) => {
					const idx = prev.findIndex((item) => item.id === run.id);
					if (idx === -1) return [run, ...prev];
					const next = prev.slice();
					next[idx] = run;
					return next;
				});
			} else if (detail.type === "notification" && detail.notification && typeof detail.notification === "object") {
				const item = detail.notification as NotificationItem;
				setNotifications((prev) => [item, ...prev.filter((n) => n.id !== item.id)].slice(0, 80));
				pushToast({
					id: item.id,
					level: item.level,
					title: item.title,
					body: item.body,
					taskId: item.taskId,
					agentName: item.agentName,
				});
				if (item.level === "success" || item.level === "error" || item.level === "warning") {
					fireDesktopAlert(item.title, item.body, item.taskId);
				}
			}
		};
		window.addEventListener("backlog:ws-event", handler);
		return () => window.removeEventListener("backlog:ws-event", handler);
	}, [canWrite, pushToast, fireDesktopAlert]);

	// Watch task list diffs for external CLI updates (new questions or completed tasks)
	const prevTaskSnapRef = useRef<Map<string, { questions: number; status: string }> | null>(null);
	useEffect(() => {
		if (!isLoaded || !canWrite) return;
		const nextSnap = new Map<string, { questions: number; status: string }>();
		for (const task of tasks) {
			if (task.branch || task.source === "archived") continue;
			const openQ = openQuestionCount(task);
			nextSnap.set(task.id, { questions: openQ, status: task.status });
		}

		const prevSnap = prevTaskSnapRef.current;
		prevTaskSnapRef.current = nextSnap;
		if (!prevSnap) return;

		for (const task of tasks) {
			const prev = prevSnap.get(task.id);
			const curr = nextSnap.get(task.id);
			if (!prev || !curr) continue;

			if (curr.questions > prev.questions) {
				const delta = curr.questions - prev.questions;
				const title = agentText(locale, "newQuestionTitle", { taskId: task.id });
				const body = agentText(locale, "newQuestionBody", { title: task.title, count: delta });
				const item: NotificationItem = {
					id: `local-q-${task.id}-${Date.now()}`,
					kind: "task_question",
					level: "warning",
					title,
					body,
					taskId: task.id,
					createdAt: new Date().toISOString(),
					read: false,
				};
				setNotifications((list) => [item, ...list].slice(0, 80));
				pushToast({ id: item.id, level: item.level, title, body, taskId: task.id });
				fireDesktopAlert(title, body, task.id);
			} else if (
				prev.status !== curr.status &&
				/^(done|completed|已完成)$/i.test(curr.status.trim()) &&
				!runs.some((r) => r.taskId === task.id && r.status === "running")
			) {
				const title = agentText(locale, "taskCompletedTitle", { taskId: task.id });
				const body = agentText(locale, "taskCompletedBody", { title: task.title });
				const item: NotificationItem = {
					id: `local-done-${task.id}-${Date.now()}`,
					kind: "task_updated",
					level: "success",
					title,
					body,
					taskId: task.id,
					createdAt: new Date().toISOString(),
					read: false,
				};
				setNotifications((list) => [item, ...list].slice(0, 80));
				pushToast({ id: item.id, level: item.level, title, body, taskId: task.id });
			}
		}
	}, [tasks, isLoaded, canWrite, locale, pushToast, fireDesktopAlert, runs]);

	const dispatchTask = useCallback(
		async (req: DispatchRequest): Promise<AgentRun> => {
			const res = await fetch("/api/agents/dispatch", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(req),
			});
			const data = (await res.json().catch(() => ({}))) as { run?: AgentRun; error?: string };
			if (!res.ok || !data.run) {
				const errMsg = data.error || `HTTP ${res.status}`;
				pushToast({
					id: `err-${Date.now()}`,
					level: "error",
					title: agentText(locale, "dispatchFailed", { error: errMsg }),
					taskId: req.taskId,
				});
				throw new Error(errMsg);
			}
			const run = data.run;
			setRuns((prev) => [run, ...prev.filter((r) => r.id !== run.id)]);
			return run;
		},
		[locale, pushToast],
	);

	const cancelRun = useCallback(async (runId: string) => {
		const res = await fetch(`/api/agents/runs/${encodeURIComponent(runId)}/cancel`, { method: "POST" });
		if (res.ok) {
			const data = (await res.json()) as { run?: AgentRun };
			if (data.run) {
				const updated = data.run;
				setRuns((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
			}
		}
	}, []);

	const markNotificationRead = useCallback(async (id?: string) => {
		setNotifications((prev) => prev.map((n) => (!id || n.id === id ? { ...n, read: true } : n)));
		if (id?.startsWith("local-")) return;
		try {
			await fetch("/api/notifications/read", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(id ? { id } : {}),
			});
		} catch {
			// Ignore network errors on mark-read.
		}
	}, []);

	const dismissToast = useCallback((id: string) => {
		setToasts((prev) => prev.filter((t) => t.id !== id));
	}, []);

	const openDispatchModal = useCallback(
		(task: Task) => {
			setDispatchTarget(task);
			void refreshAgents();
		},
		[refreshAgents],
	);

	const closeDispatchModal = useCallback(() => setDispatchTarget(null), []);

	const openCenter = useCallback((tab?: "notifications" | "runs") => {
		if (tab) setCenterTab(tab);
		setCenterOpen(true);
	}, []);

	const closeCenter = useCallback(() => setCenterOpen(false), []);

	const runningByTaskId = useMemo(() => {
		const map = new Map<string, AgentRun[]>();
		for (const run of runs) {
			if (run.status !== "running") continue;
			const list = map.get(run.taskId);
			if (list) list.push(run);
			else map.set(run.taskId, [run]);
		}
		return map;
	}, [runs]);

	const runsByTaskId = useMemo(() => {
		const map = new Map<string, AgentRun[]>();
		for (const run of runs) {
			const list = map.get(run.taskId);
			if (list) list.push(run);
			else map.set(run.taskId, [run]);
		}
		return map;
	}, [runs]);

	const runningCount = useMemo(() => runs.filter((r) => r.status === "running").length, [runs]);
	const unreadCount = useMemo(() => notifications.filter((n) => !n.read).length, [notifications]);

	const value = useMemo<AgentNotificationsContextValue>(
		() => ({
			agents,
			miraOnline,
			defaultWorkdir,
			runs,
			runningCount,
			runningByTaskId,
			runsByTaskId,
			notifications,
			unreadCount,
			toasts,
			desktopAlertsEnabled,
			desktopPermission,
			toggleDesktopAlerts,
			dispatchTarget,
			openDispatchModal,
			closeDispatchModal,
			centerOpen,
			centerTab,
			openCenter,
			closeCenter,
			refreshAgents,
			dispatchTask,
			cancelRun,
			markNotificationRead,
			dismissToast,
		}),
		[
			agents,
			miraOnline,
			defaultWorkdir,
			runs,
			runningCount,
			runningByTaskId,
			runsByTaskId,
			notifications,
			unreadCount,
			toasts,
			desktopAlertsEnabled,
			desktopPermission,
			toggleDesktopAlerts,
			dispatchTarget,
			openDispatchModal,
			closeDispatchModal,
			centerOpen,
			centerTab,
			openCenter,
			closeCenter,
			refreshAgents,
			dispatchTask,
			cancelRun,
			markNotificationRead,
			dismissToast,
		],
	);

	return <AgentNotificationsContext.Provider value={value}>{children}</AgentNotificationsContext.Provider>;
}

export function useAgentNotifications(): AgentNotificationsContextValue {
	const ctx = useContext(AgentNotificationsContext);
	if (!ctx) {
		return {
			agents: [],
			miraOnline: false,
			defaultWorkdir: "",
			runs: [],
			runningCount: 0,
			runningByTaskId: new Map(),
			runsByTaskId: new Map(),
			notifications: [],
			unreadCount: 0,
			toasts: [],
			desktopAlertsEnabled: false,
			desktopPermission: "unsupported",
			toggleDesktopAlerts: async () => {},
			dispatchTarget: null,
			openDispatchModal: () => {},
			closeDispatchModal: () => {},
			centerOpen: false,
			centerTab: "notifications",
			openCenter: () => {},
			closeCenter: () => {},
			refreshAgents: async () => {},
			dispatchTask: async () => {
				throw new Error("AgentNotificationsProvider is not mounted");
			},
			cancelRun: async () => {},
			markNotificationRead: async () => {},
			dismissToast: () => {},
		};
	}
	return ctx;
}
