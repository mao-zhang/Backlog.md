import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "../../contexts/I18nContext";
import { type AgentProfile, useAgentNotifications } from "../../contexts/AgentNotificationsContext";
import { Button, CloseIcon, IconButton } from "../ui";
import { agentText } from "./agent-i18n";

export function AgentDispatchModal() {
	const { locale } = useI18n();
	const {
		dispatchTarget,
		closeDispatchModal,
		agents,
		miraOnline,
		defaultWorkdir,
		runningByTaskId,
		dispatchTask,
	} = useAgentNotifications();

	const [selectedId, setSelectedId] = useState<string>("");
	const [instruction, setInstruction] = useState("");
	const [workdir, setWorkdir] = useState("");
	const [moveToInProgress, setMoveToInProgress] = useState(true);
	const [useWorktree, setUseWorktree] = useState(false);
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const activeRunsForTask = useMemo(
		() => (dispatchTarget ? runningByTaskId.get(dispatchTarget.id) ?? [] : []),
		[dispatchTarget, runningByTaskId],
	);

	const miraAgents = useMemo(() => agents.filter((a) => a.kind === "mira"), [agents]);
	const cliAgents = useMemo(() => agents.filter((a) => a.kind !== "mira"), [agents]);

	const selectedAgent = useMemo(
		() => agents.find((a) => a.id === selectedId) ?? agents[0] ?? null,
		[agents, selectedId],
	);

	useEffect(() => {
		if (!dispatchTarget) return;
		setError(null);
		setInstruction("");
		setSubmitting(false);
		const firstIdle = agents.find(
			(a) => a.available && !activeRunsForTask.some((r) => r.agentId === a.id),
		);
		const nextAgent = firstIdle ?? agents[0];
		setSelectedId(nextAgent?.id ?? "");
		setWorkdir(defaultWorkdir || nextAgent?.workdir || "");
	}, [dispatchTarget?.id, agents.length]);

	useEffect(() => {
		if (!dispatchTarget) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") closeDispatchModal();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [dispatchTarget, closeDispatchModal]);

	if (!dispatchTarget || typeof document === "undefined") return null;

	const workdirChoices = Array.from(
		new Set([defaultWorkdir, selectedAgent?.workdir].filter((v): v is string => Boolean(v?.trim()))),
	);

	const isSelectedRunning = selectedAgent
		? activeRunsForTask.some((r) => r.agentId === selectedAgent.id)
		: false;

	const handleSubmit = async () => {
		if (!selectedAgent || isSelectedRunning || submitting) return;
		setSubmitting(true);
		setError(null);
		try {
			await dispatchTask({
				taskId: dispatchTarget.id,
				agentId: selectedAgent.id,
				instruction: instruction.trim() || undefined,
				workdir: workdir.trim() || defaultWorkdir || undefined,
				moveToInProgress,
				useWorktree: selectedAgent.kind === "mira" ? useWorktree : false,
			});
			closeDispatchModal();
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setSubmitting(false);
		}
	};

	const renderAgentCard = (agent: AgentProfile) => {
		const isSelected = selectedAgent?.id === agent.id;
		const isBusy = activeRunsForTask.some((r) => r.agentId === agent.id);
		return (
			<button
				key={agent.id}
				type="button"
				disabled={!agent.available}
				onClick={() => {
					setSelectedId(agent.id);
					setError(null);
				}}
				className={`flex flex-col rounded-[10px] border p-3 text-left transition-all focus-ring disabled:opacity-50 ${
					isSelected
						? "border-accent-strong bg-accent-strong/[0.06] ring-1 ring-accent-strong"
						: "border-line bg-surface hover:border-ink-3 hover:bg-hover/40"
				}`}
			>
				<div className="flex w-full items-center justify-between gap-2">
					<span className="truncate text-[13.5px] font-semibold text-ink">{agent.name}</span>
					{isBusy ? (
						<span className="inline-flex shrink-0 items-center gap-1 rounded-chip border border-accent-strong/30 bg-accent-strong/10 px-1.5 py-0.5 text-[10.5px] font-medium text-accent-text">
							<span className="agent-pulse-dot size-1.5 rounded-circle bg-accent-strong" />
							{agentText(locale, "alreadyRunning")}
						</span>
					) : (
						<span className="shrink-0 rounded-chip border border-line-soft bg-surface-2 px-1.5 py-0.5 font-mono text-[10.5px] text-ink-3">
							{agent.runtime}
						</span>
					)}
				</div>
				{agent.model && (
					<div className="mt-1 truncate font-mono text-[11px] text-ink-3">{agent.model}</div>
				)}
				{agent.description && (
					<p className="mt-1.5 line-clamp-2 text-[12px] leading-relaxed text-ink-2">{agent.description}</p>
				)}
			</button>
		);
	};

	const modal = (
		<div
			className="fixed inset-0 z-[70] flex items-center justify-center p-4"
			role="dialog"
			aria-modal="true"
			aria-labelledby="agent-dispatch-title"
		>
			<div className="fixed inset-0 bg-black/30 backdrop-blur-[1px] dark:bg-black/55" onClick={closeDispatchModal} />
			<div className="relative z-10 flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-panel border border-line bg-surface shadow-2xl">
				{/* Header */}
				<div className="flex items-start justify-between gap-3 border-b border-line-soft px-5 py-4">
					<div className="min-w-0">
						<div className="flex items-center gap-2">
							<h2 id="agent-dispatch-title" className="text-[16px] font-semibold text-ink">
								{agentText(locale, "dispatchTitle")}
							</h2>
							<span
								className={`inline-flex items-center gap-1 rounded-chip border px-2 py-0.5 text-[11px] font-medium ${
									miraOnline
										? "border-[#0D7A56]/25 bg-[#E6F6EF] text-[#0D7A56] dark:bg-[#102D24] dark:text-[#4FD1A5]"
										: "border-line bg-surface-2 text-ink-3"
								}`}
							>
								<span
									className={`size-1.5 rounded-circle ${miraOnline ? "bg-[#0D7A56] dark:bg-[#4FD1A5]" : "bg-ink-3"}`}
								/>
								{miraOnline ? agentText(locale, "miraOnline") : agentText(locale, "miraOffline")}
							</span>
						</div>
						<p className="mt-1 text-[13px] text-ink-2">
							<span className="font-mono font-medium text-ink">{dispatchTarget.id}</span> · {dispatchTarget.title}
						</p>
					</div>
					<IconButton label={agentText(locale, "cancel")} onClick={closeDispatchModal}>
						<CloseIcon className="size-4" />
					</IconButton>
				</div>

				{/* Body */}
				<div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
					{activeRunsForTask.length > 0 && (
						<div className="rounded-control border border-accent-strong/30 bg-accent-strong/[0.06] px-3 py-2 text-[12.5px] text-accent-text">
							{agentText(locale, "runningOnTask")}：{activeRunsForTask.map((r) => r.agentName).join("、")}
						</div>
					)}

					{agents.length === 0 ? (
						<div className="rounded-control border border-line bg-paper p-5 text-center text-sm text-ink-2">
							{agentText(locale, "noAgents")}
						</div>
					) : (
						<>
							{miraAgents.length > 0 && (
								<div>
									<h3 className="mb-2 text-[12px] font-semibold text-ink-3">{agentText(locale, "groupMira")}</h3>
									<div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{miraAgents.map(renderAgentCard)}</div>
								</div>
							)}
							{cliAgents.length > 0 && (
								<div>
									<h3 className="mb-2 text-[12px] font-semibold text-ink-3">{agentText(locale, "groupCli")}</h3>
									<div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{cliAgents.map(renderAgentCard)}</div>
								</div>
							)}
						</>
					)}

					<div>
						<div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
							<label htmlFor="agent-dispatch-instruction" className="text-[12.5px] font-medium text-ink">
								{agentText(locale, "instructionLabel")}
							</label>
							<div className="flex flex-wrap gap-1">
								{[
									{ label: agentText(locale, "presetPlan"), text: agentText(locale, "presetPlanText") },
									{ label: agentText(locale, "presetImplement"), text: agentText(locale, "presetImplementText") },
									{ label: agentText(locale, "presetReview"), text: agentText(locale, "presetReviewText") },
								].map((preset) => (
									<button
										key={preset.label}
										type="button"
										onClick={() => setInstruction(preset.text)}
										className="rounded-chip border border-line bg-paper px-2 py-0.5 text-[11px] text-ink-2 transition-colors hover:border-ink-3 hover:text-ink focus-ring"
									>
										{preset.label}
									</button>
								))}
							</div>
						</div>
						<textarea
							id="agent-dispatch-instruction"
							rows={3}
							value={instruction}
							onChange={(e) => setInstruction(e.target.value)}
							placeholder={agentText(locale, "instructionPlaceholder")}
							className="w-full rounded-control border border-line bg-paper/50 px-3 py-2 text-[13.5px] leading-relaxed text-ink placeholder:text-ink-3 focus:bg-surface focus-ring"
						/>
					</div>

					<div className="space-y-2.5 rounded-control border border-line-soft bg-paper/60 p-3">
						{workdirChoices.length > 0 && (
							<div className="flex flex-col gap-1">
								<label htmlFor="agent-dispatch-workdir" className="text-[12px] font-medium text-ink-2">
									{agentText(locale, "workdirLabel")}
								</label>
								<select
									id="agent-dispatch-workdir"
									value={workdir}
									onChange={(e) => setWorkdir(e.target.value)}
									className="rounded-control border border-line bg-surface px-2.5 py-1.5 font-mono text-[12px] text-ink focus-ring"
								>
									{workdirChoices.map((dir) => (
										<option key={dir} value={dir}>
											{dir === defaultWorkdir ? `${agentText(locale, "workdirBacklog")} (${dir})` : dir}
										</option>
									))}
								</select>
							</div>
						)}
						<label className="flex cursor-pointer items-center gap-2 text-[12.5px] text-ink-2">
							<input
								type="checkbox"
								checked={moveToInProgress}
								onChange={(e) => setMoveToInProgress(e.target.checked)}
								className="size-3.5 rounded accent-[#0A7E86]"
							/>
							<span>{agentText(locale, "moveToInProgress")}</span>
						</label>
						{selectedAgent?.kind === "mira" && (
							<label className="flex cursor-pointer items-center gap-2 text-[12.5px] text-ink-2">
								<input
									type="checkbox"
									checked={useWorktree}
									onChange={(e) => setUseWorktree(e.target.checked)}
									className="size-3.5 rounded accent-[#0A7E86]"
								/>
								<span>{agentText(locale, "useWorktree")}</span>
							</label>
						)}
					</div>

					{error && <p className="rounded-control border border-blocked/30 bg-blocked-bg px-3 py-2 text-[12.5px] text-blocked">{error}</p>}
				</div>

				{/* Footer */}
				<div className="flex items-center justify-end gap-2 border-t border-line-soft bg-paper/40 px-5 py-3">
					<Button variant="secondary" onClick={closeDispatchModal} disabled={submitting}>
						{agentText(locale, "cancel")}
					</Button>
					<Button
						variant="primary"
						loading={submitting}
						disabled={!selectedAgent || !selectedAgent.available || isSelectedRunning || submitting}
						onClick={() => void handleSubmit()}
					>
						{submitting ? agentText(locale, "dispatching") : agentText(locale, "dispatchAction")}
					</Button>
				</div>
			</div>
		</div>
	);

	return createPortal(modal, document.body);
}
