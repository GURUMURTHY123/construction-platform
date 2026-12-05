import type { EventBus } from '../../common/events';
import type { NotificationRule } from './notification-rules';
import type { NotificationService } from './notifications.service';

/** Connects the event bus to the notification rules. */
export function registerNotificationRules(
  bus: EventBus,
  service: NotificationService,
  rules: NotificationRule[],
): () => void {
  const offs = rules.map((rule) =>
    bus.subscribe(rule.on, async (event) => {
      const drafts = await rule.recipients(event);
      for (const draft of drafts) await service.notify(event.organizationId, draft);
    }),
  );
  return () => offs.forEach((off) => off());
}
