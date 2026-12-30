import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "../../contexts/I18nContext";
import { type AgentRun, type NotificationItem, useAgentNotifications } from "../../contexts/AgentNotificationsContext";
import { CloseIcon, IconButton } from "../ui";
import { agentText, formatElapsed, formatRelativeTime } from "./agent-i18n";

function BellIcon({ className = "size-4" }: { className?: string }) {
	return (
		<svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
			<path
				strokeLinecap="round"
				strokeLinejoin="round"
				d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
			/>
		</svg>
	);
}

const LEVEL_DOT: Record<NotificationItem["level"], string> = {
	info: "bg-accent-strong",
	success: "bg-[#0D7A56] dark:bg-[#4FD1A5]",
	warning: "bg-you",
	error: "bg-blocked",
};

const RUN_BADGE: Record<AgentRun["status"], string> = {
	running: "bg-accent-strong/12 text-accent-text border-accent-strong/30",
	succeeded: "bg-[#E6F6EF] text-[#0D7A56] border-[#0D7A56]/25 dark:bg-[#102D24] dark:text-[#4FD1A5]",
	failed: "bg-blocked-bg text-blocked border-blocked/25",
	canceled: "bg-surface-2 text-ink-3 border-line",
};

export function NotificationCenterTrigger({
	collapsed = false,
	onOpenTaskById,
}: {
	collapsed?: boolean;
	onOpenTaskById: (taskId: string) => void;
}) {
	const { locale } = useI18n();
	const { unreadCount, runningCount, openCenter, centerOpen } = useAgentNotifications();
	const label = agentText(locale, "bellLabel");

	return (
		<>
			<button
				type="button"
				onClick={() => openCenter(runningCount > 0 ? "runs" : "notifications")}
				aria-label={label}
				title={label}
				aria-expanded={centerOpen}
				data-tooltip-id={collapsed ? "sidebar-tooltip" : undefined}
				data-tooltip-content={collapsed ? label : undefined}
				className="relative flex size-8 shrink-0 items-center justify-center rounded-control text-ink-2 transition-colors hover:bg-hover hover:text-ink focus-ring"
			>
				<BellIcon className="size-4" />
				{unreadCount > 0 ? (
					<span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-circle bg-accent-strong px-1 font-mono text-[10px] font-semibold leading-none text-white tabular-nums">
						{unreadCount > 9 ? "9+" : unreadCount}
					</span>
				) : runningCount > 0 ? (
					<span className="agent-pulse-dot absolute top-1 right-1 size-2 rounded-circle bg-accent-strong" />
				) : null}
			</button>
			{typeof document !== "undefined" &&
				createPortal(<NotificationCenterDrawer onOpenTaskById={onOpenTaskById} />, document.body)}
		</>
	);
}

function NotificationCenterDrawer({ onOpenTaskById }: { onOpenTaskById: (taskId: string) => void }) {
	const { locale } = useI18n();
	const {
		centerOpen,
		centerTab,
		openCenter,
		closeCenter,
		notifications,
		unreadCount,
		runs,
		runningCount,
		markNotificationRead,
		cancelRun,
		desktopAlertsEnabled,
		desktopPermission,
		toggleDesktopAlerts,
	} = useAgentNotifications();
	const [onlyUnread, setOnlyUnread] = useState(false);
	const [expandedLogId, setExpandedLogId] = useState<string | null>(null);
	const [cancelingId, setCancelingId] = useState<string | null>(null);
	const [, setTick] = useState(0);

	// Refresh elapsed timers while drawer is open and any run is active
	useEffect(() => {
		if (!centerOpen || runningCount === 0) return;
		const timer = window.setInterval(() => setTick((t) => t + 1), 1000);
		return () => window.clearInterval(timer);
	}, [centerOpen, runningCount]);

	useEffect(() => {
		if (!centerOpen) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") closeCenter();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [centerOpen, closeCenter]);

	if (!centerOpen) return null;

	const visibleNotifications = onlyUnread ? notifications.filter((n) => !n.read) : notifications;

	const desktopLabel =
		desktopPermission === "unsupported"
			? agentText(locale, "desktopUnsupported")
			: desktopPermission === "denied"
				? agentText(locale, "desktopDenied")
				: desktopAlertsEnabled
					? agentText(locale, "desktopOn")
					: agentText(locale, "desktopOff");

	return (
		<div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={agentText(locale, "centerTitle")}>
			<div className="fixed inset-0 bg-black/20 dark:bg-black/45" onClick={closeCenter} />
			<div className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-line bg-surface shadow-2xl">
				{/* Header */}
				<div className="flex items-center justify-between border-b border-line-soft px-4 py-3">
					<div className="flex items-center gap-2">
						<h2 className="text-[15px] font-semibold text-ink">{agentText(locale, "centerTitle")}</h2>
						{runningCount > 0 && (
							<span className="inline-flex items-center gap-1.5 rounded-chip border border-accent-strong/30 bg-accent-strong/10 px-2 py-0.5 text-[11px] font-medium text-accent-text">
								<span className="agent-pulse-dot size-1.5 rounded-circle bg-accent-strong" />
								{agentText(locale, "runningCount", { count: runningCount })}
							</span>
						)}
					</div>
					<IconButton label={agentText(locale, "dismiss")} onClick={closeCenter}>
						<CloseIcon className="size-4" />
					</IconButton>
				</div>

				{/* Tabs */}
				<div className="flex items-center gap-1 border-b border-line-soft bg-paper/60 px-3 py-1.5">
					<button
						type="button"
						onClick={() => openCenter("notifications")}
						className={`flex items-center gap-1.5 rounded-control px-3 py-1.5 text-[13px] font-medium transition-colors focus-ring ${
							centerTab === "notifications" ? "bg-surface text-ink shadow-xs ring-1 ring-line" : "text-ink-2 hover:text-ink"
						}`}
					>
						{agentText(locale, "tabNotifications")}
						{unreadCount > 0 && (
							<span className="rounded-chip bg-accent-strong px-1.5 py-0.5 font-mono text-[10px] leading-none text-white tabular-nums">
								{unreadCount}
							</span>
						)}
					</button>
					<button
						type="button"
						onClick={() => openCenter("runs")}
						className={`flex items-center gap-1.5 rounded-control px-3 py-1.5 text-[13px] font-medium transition-colors focus-ring ${
							centerTab === "runs" ? "bg-surface text-ink shadow-xs ring-1 ring-line" : "text-ink-2 hover:text-ink"
						}`}
					>
						{agentText(locale, "tabRuns")}
						{runs.length > 0 && (
							<span className="rounded-chip bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] leading-none text-ink-3 tabular-nums">
								{runs.length}
							</span>
						)}
					</button>
				</div>

				{/* Body */}
				{centerTab === "notifications" ? (
					<div className="flex min-h-0 flex-1 flex-col">
						<div className="flex items-center justify-between border-b border-line-soft px-4 py-2 text-xs">
							<div className="flex items-center gap-2">
								<button
									type="button"
									onClick={() => setOnlyUnread((v) => !v)}
									className={`rounded-chip border px-2 py-0.5 transition-colors focus-ring ${
										onlyUnread ? "border-accent-strong bg-accent-strong/10 text-accent-text" : "border-line text-ink-2 hover:text-ink"
									}`}
								>
									{onlyUnread ? agentText(locale, "filterUnread") : agentText(locale, "filterAll")}
								</button>
								{unreadCount > 0 && (
									<button
										type="button"
										onClick={() => void markNotificationRead()}
										className="text-ink-2 hover:text-ink focus-ring"
									>
										{agentText(locale, "markAllRead")}
									</button>
								)}
							</div>
							<button
								type="button"
								onClick={() => void toggleDesktopAlerts()}
								disabled={desktopPermission === "unsupported" || desktopPermission === "denied"}
								className="inline-flex items-center gap-1.5 rounded-chip border border-line bg-paper px-2 py-0.5 text-[11px] text-ink-2 transition-colors hover:border-ink-3 hover:text-ink disabled:opacity-50 focus-ring"
							>
								<span>{agentText(locale, "desktopAlerts")}</span>
								<span className={desktopAlertsEnabled ? "font-medium text-accent-text" : "text-ink-3"}>
									{desktopLabel}
								</span>
							</button>
						</div>

						<div className="flex-1 overflow-y-auto p-2">
							{visibleNotifications.length === 0 ? (
								<div className="flex h-48 items-center justify-center px-6 text-center text-sm leading-relaxed text-ink-3">
									{agentText(locale, "emptyNotifications")}
								</div>
							) : (
								<ul className="space-y-1.5">
									{visibleNotifications.map((item) => (
										<li key={item.id}>
											<button
												type="button"
												onClick={() => {
													void markNotificationRead(item.id);
													if (item.taskId) {
														onOpenTaskById(item.taskId);
														closeCenter();
													}
												}}
												className={`w-full rounded-[10px] border p-3 text-left transition-colors focus-ring ${
													item.read
														? "border-line-soft bg-surface hover:bg-hover/60"
														: "border-accent-strong/30 bg-accent-strong/[0.04] hover:bg-accent-strong/[0.08]"
												}`}
											>
												<div className="flex items-start gap-2.5">
													<span className={`mt-1.5 size-2 shrink-0 rounded-circle ${LEVEL_DOT[item.level]}`} />
													<div className="min-w-0 flex-1">
														<div className="flex items-baseline justify-between gap-2">
															<span className={`text-[13px] text-ink ${item.read ? "font-medium" : "font-semibold"}`}>
																{item.title}
															</span>
															<span className="shrink-0 font-mono text-[11px] text-ink-3 tabular-nums">
																{formatRelativeTime(item.createdAt, locale)}
															</span>
														</div>
														{item.body && (
															<p className="mt-1 line-clamp-2 text-[12.5px] leading-relaxed text-ink-2">
																{item.body}
															</p>
														)}
													</div>
												</div>
											</button>
										</li>
									))}
								</ul>
							)}
						</div>
					</div>
				) : (
					<div className="flex-1 overflow-y-auto p-3">
						{runs.length === 0 ? (
							<div className="flex h-48 items-center justify-center px-6 text-center text-sm leading-relaxed text-ink-3">
								{agentText(locale, "emptyRuns")}
							</div>
						) : (
							<ul className="space-y-2.5">
								{runs.map((run) => {
									const isExpanded = expandedLogId === run.id;
									const statusLabel =
										run.status === "running"
											? agentText(locale, "statusRunning")
											: run.status === "succeeded"
												? agentText(locale, "statusSucceeded")
												: run.status === "failed"
													? agentText(locale, "statusFailed")
													: agentText(locale, "statusCanceled");
									return (
										<li key={run.id} className="rounded-[10px] border border-line bg-surface p-3 shadow-2xs">
											<div className="flex items-center justify-between gap-2">
												<div className="flex min-w-0 items-center gap-2">
													<span className={`inline-flex shrink-0 items-center gap-1 rounded-chip border px-1.5 py-0.5 text-[11px] font-medium ${RUN_BADGE[run.status]}`}>
														{run.status === "running" && <span className="agent-pulse-dot size-1.5 rounded-circle bg-current" />}
														{statusLabel}
													</span>
													<span className="truncate text-[13px] font-medium text-ink">{run.agentName}</span>
												</div>
												<span className="shrink-0 font-mono text-[11px] text-ink-3 tabular-nums">
													{formatElapsed(run.startedAt, run.finishedAt, locale)}
												</span>
											</div>
											<button
												type="button"
												onClick={() => {
													onOpenTaskById(run.taskId);
													closeCenter();
												}}
												className="mt-1.5 block w-full truncate text-left text-[12.5px] text-accent-text hover:underline focus-ring"
											>
												{run.taskId} · {run.taskTitle}
											</button>
											{(run.summary || run.error) && (
												<p className={`mt-1.5 text-[12px] leading-relaxed ${run.error ? "text-blocked" : "text-ink-2"}`}>
													{run.error || run.summary}
												</p>
											)}
											<div className="mt-2 flex items-center gap-2 text-xs">
												{run.outputTail && (
													<button
														type="button"
														onClick={() => setExpandedLogId(isExpanded ? null : run.id)}
														className="rounded-chip border border-line px-2 py-0.5 text-ink-2 hover:bg-hover hover:text-ink focus-ring"
													>
														{isExpanded ? agentText(locale, "hideLog") : agentText(locale, "viewLog")}
													</button>
												)}
												{run.status === "running" && (
													<button
														type="button"
														disabled={cancelingId === run.id}
														onClick={() => {
															setCancelingId(run.id);
															void cancelRun(run.id).finally(() => setCancelingId(null));
														}}
														className="ml-auto rounded-chip border border-blocked/30 bg-blocked-bg px-2 py-0.5 font-medium text-blocked hover:opacity-90 disabled:opacity-50 focus-ring"
													>
														{cancelingId === run.id ? agentText(locale, "canceling") : agentText(locale, "cancelRun")}
													</button>
												)}
											</div>
											{isExpanded && run.outputTail && (
												<pre className="mt-2 max-h-48 overflow-auto rounded-control border border-line-soft bg-paper p-2 font-mono text-[11px] leading-relaxed text-ink-2 whitespace-pre-wrap break-words">
													{run.outputTail}
												</pre>
											)}
										</li>
									);
								})}
							</ul>
						)}
					</div>
				)}
			</div>
		</div>
	);
}
