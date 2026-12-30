export type AgentLocale = "zh" | "en";

const DICT = {
	zh: {
		// Dispatch modal
		dispatchTitle: "派发多智能体推进",
		dispatchSubtitle: "选择要参与本任务的本地助手或直连执行器，可并行派发多位助手协同。",
		groupMira: "Mira 助手蜂群",
		groupCli: "本机直连执行器",
		miraOnline: "Mira 在线",
		miraOffline: "Mira 未检测到",
		noAgents: "未检测到可用的本地智能体（请检查 Mira 或 OpenCode/Pi 安装）",
		runningOnTask: "当前正在推进此任务",
		alreadyRunning: "运行中",
		instructionLabel: "补充执行指令（可选）",
		instructionPlaceholder: "例如：先拆解方案并补充验收标准，遇需要拍板的问题通过 backlog task ask 提出…",
		presetPlan: "拆解方案与验收清单",
		presetPlanText:
			"请先分析本任务目标，补充清晰的实现计划和可验证的验收标准；若关键前提不明确，请用 backlog task ask 向我提问。",
		presetImplement: "直接实现并自测",
		presetImplementText: "请按任务描述与验收标准推进实现并运行相关自测，完成后逐条勾选已满足的验收项并补充实现记录。",
		presetReview: "交叉评审与找风险",
		presetReviewText: "请独立评审本任务涉及的方案或改动，重点检查边界条件、遗漏风险与回归隐患，并将结论写入实现记录。",
		workdirLabel: "执行工作目录",
		workdirBacklog: "当前看板目录",
		moveToInProgress: "派发后自动移入「进行中」并添加负责人",
		useWorktree: "使用独立工作副本（worktree，仅 Mira 助手）",
		cancel: "取消",
		dispatchAction: "立即派发",
		dispatching: "正在派发…",
		dispatchSuccess: "已派发 {agent} 推进 {taskId}",
		dispatchFailed: "派发失败：{error}",
		quickDispatch: "派发智能体",

		// Notification center
		bellLabel: "通知与智能体动态",
		centerTitle: "通知与运行中心",
		tabNotifications: "通知动态",
		tabRuns: "智能体运行",
		markAllRead: "全部已读",
		filterUnread: "仅看未读",
		filterAll: "全部",
		desktopAlerts: "桌面通知",
		desktopOn: "已开启",
		desktopOff: "未开启",
		desktopDenied: "浏览器已拦截",
		desktopUnsupported: "不支持",
		emptyNotifications: "暂无通知动态，派发任务或出现待回答问题时会实时提醒。",
		emptyRuns: "暂无智能体派发记录。点击任意卡片右上角或详情页「派发智能体」即可发起。",
		runningCount: "{count} 个运行中",
		statusRunning: "推进中",
		statusSucceeded: "已完成",
		statusFailed: "失败",
		statusCanceled: "已取消",
		cancelRun: "终止",
		canceling: "终止中…",
		viewLog: "查看日志",
		hideLog: "收起日志",
		openTask: "打开任务",
		reDispatch: "再次派发",
		recentRunsTitle: "本任务智能体动态",
		justNow: "刚刚",
		minutesAgo: "{n} 分钟前",
		hoursAgo: "{n} 小时前",
		daysAgo: "{n} 天前",
		elapsedSeconds: "{n} 秒",
		elapsedMinutes: "{m} 分 {s} 秒",
		newQuestionTitle: "{taskId} 有新的待回答问题",
		newQuestionBody: "任务「{title}」新增了 {count} 个需要你拍板的问题。",
		taskCompletedTitle: "{taskId} 已完成",
		taskCompletedBody: "任务「{title}」已移入完成列。",
		dismiss: "关闭",
	},
	en: {
		dispatchTitle: "Dispatch AI Agents",
		dispatchSubtitle:
			"Pick a local Mira assistant or direct CLI runner. Multiple agents can run on different tasks in parallel.",
		groupMira: "Mira Assistant Swarm",
		groupCli: "Local Direct Runners",
		miraOnline: "Mira online",
		miraOffline: "Mira offline",
		noAgents: "No local agents detected. Check Mira or OpenCode/Pi installation.",
		runningOnTask: "Currently working on this task",
		alreadyRunning: "Running",
		instructionLabel: "Extra instructions (optional)",
		instructionPlaceholder:
			"e.g., Break down the plan and acceptance criteria, ask blocking questions via backlog task ask…",
		presetPlan: "Plan & AC",
		presetPlanText:
			"Analyze this task and write a clear implementation plan plus verifiable acceptance criteria. Ask clarifying questions via backlog task ask if needed.",
		presetImplement: "Implement & Test",
		presetImplementText:
			"Implement according to the task description and acceptance criteria, run relevant checks, check off completed items, and log implementation notes.",
		presetReview: "Review & Risks",
		presetReviewText:
			"Independently review this task's plan or changes for edge cases, risks, and regressions, then record findings in implementation notes.",
		workdirLabel: "Working directory",
		workdirBacklog: "Current backlog root",
		moveToInProgress: "Move to In Progress and assign agent",
		useWorktree: "Use isolated worktree (Mira only)",
		cancel: "Cancel",
		dispatchAction: "Dispatch",
		dispatching: "Dispatching…",
		dispatchSuccess: "Dispatched {agent} to {taskId}",
		dispatchFailed: "Dispatch failed: {error}",
		quickDispatch: "Dispatch agent",

		bellLabel: "Notifications & Agent Activity",
		centerTitle: "Notifications & Agents",
		tabNotifications: "Notifications",
		tabRuns: "Agent Runs",
		markAllRead: "Mark all read",
		filterUnread: "Unread",
		filterAll: "All",
		desktopAlerts: "Desktop alerts",
		desktopOn: "On",
		desktopOff: "Off",
		desktopDenied: "Blocked",
		desktopUnsupported: "Unsupported",
		emptyNotifications: "No notifications yet. Dispatches and new task questions appear here live.",
		emptyRuns: "No agent runs yet. Use Dispatch on any card or task detail page to start.",
		runningCount: "{count} running",
		statusRunning: "Running",
		statusSucceeded: "Succeeded",
		statusFailed: "Failed",
		statusCanceled: "Canceled",
		cancelRun: "Stop",
		canceling: "Stopping…",
		viewLog: "Logs",
		hideLog: "Hide logs",
		openTask: "Open task",
		reDispatch: "Dispatch again",
		recentRunsTitle: "Agent Activity",
		justNow: "just now",
		minutesAgo: "{n}m ago",
		hoursAgo: "{n}h ago",
		daysAgo: "{n}d ago",
		elapsedSeconds: "{n}s",
		elapsedMinutes: "{m}m {s}s",
		newQuestionTitle: "New question on {taskId}",
		newQuestionBody: 'Task "{title}" has {count} new question(s) waiting for your decision.',
		taskCompletedTitle: "{taskId} completed",
		taskCompletedBody: 'Task "{title}" moved to Done.',
		dismiss: "Dismiss",
	},
} as const;

export type AgentTextKey = keyof typeof DICT.zh;

export function getAgentLocale(locale: string | undefined): AgentLocale {
	return locale?.toLowerCase().startsWith("zh") ? "zh" : "en";
}

export function agentText(
	locale: string | undefined,
	key: AgentTextKey,
	vars?: Record<string, string | number>,
): string {
	const lang = getAgentLocale(locale);
	let text: string = DICT[lang][key] ?? DICT.en[key];
	if (vars) {
		for (const [k, v] of Object.entries(vars)) {
			text = text.replaceAll(`{${k}}`, String(v));
		}
	}
	return text;
}

export function formatRelativeTime(iso: string, locale: string | undefined): string {
	const diffMs = Math.max(0, Date.now() - Date.parse(iso));
	const sec = Math.floor(diffMs / 1000);
	if (sec < 45) return agentText(locale, "justNow");
	const min = Math.floor(sec / 60);
	if (min < 60) return agentText(locale, "minutesAgo", { n: min });
	const hr = Math.floor(min / 60);
	if (hr < 24) return agentText(locale, "hoursAgo", { n: hr });
	const days = Math.floor(hr / 24);
	return agentText(locale, "daysAgo", { n: days });
}

export function formatElapsed(startedAt: string, finishedAt: string | undefined, locale: string | undefined): string {
	const end = finishedAt ? Date.parse(finishedAt) : Date.now();
	const sec = Math.max(0, Math.floor((end - Date.parse(startedAt)) / 1000));
	if (sec < 60) return agentText(locale, "elapsedSeconds", { n: sec });
	return agentText(locale, "elapsedMinutes", { m: Math.floor(sec / 60), s: sec % 60 });
}
