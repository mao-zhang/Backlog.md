import { useI18n } from "../../contexts/I18nContext";
import { type NotificationItem, useAgentNotifications } from "../../contexts/AgentNotificationsContext";
import { CloseIcon, IconButton } from "../ui";
import { agentText } from "./agent-i18n";

const BAR_CLASS: Record<NotificationItem["level"], string> = {
	info: "border-l-accent-strong",
	success: "border-l-[#0D7A56] dark:border-l-[#4FD1A5]",
	warning: "border-l-you",
	error: "border-l-blocked",
};

export function NotificationToastStack({ onOpenTaskById }: { onOpenTaskById: (taskId: string) => void }) {
	const { locale } = useI18n();
	const { toasts, dismissToast } = useAgentNotifications();

	if (toasts.length === 0) return null;

	return (
		<div
			className="pointer-events-none fixed top-4 right-4 z-[60] flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-2"
			aria-live="polite"
		>
			{toasts.map((toast) => (
				<div
					key={toast.id}
					role="status"
					className={`agent-toast-enter pointer-events-auto rounded-[10px] border border-line border-l-[3px] bg-surface p-3 shadow-lg ${BAR_CLASS[toast.level]}`}
				>
					<div className="flex items-start gap-2">
						<div className="min-w-0 flex-1">
							<div className="text-[13px] font-semibold leading-snug text-ink">{toast.title}</div>
							{toast.body && (
								<p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-ink-2">{toast.body}</p>
							)}
							{toast.taskId && (
								<button
									type="button"
									onClick={() => {
										onOpenTaskById(toast.taskId!);
										dismissToast(toast.id);
									}}
									className="mt-1.5 text-[12px] font-medium text-accent-text hover:underline focus-ring"
								>
									{agentText(locale, "openTask")} · {toast.taskId}
								</button>
							)}
						</div>
						<IconButton
							label={agentText(locale, "dismiss")}
							size="sm"
							onClick={() => dismissToast(toast.id)}
							className="-mt-0.5 -mr-1 text-ink-3 hover:text-ink"
						>
							<CloseIcon className="size-3.5" />
						</IconButton>
					</div>
				</div>
			))}
		</div>
	);
}
