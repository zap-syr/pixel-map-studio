import { TriangleAlert } from 'lucide-react';
import type { MessageAction, ViewMessage } from '../../lib/cabling/view';
import Button from '../ui/Button';

interface MessagesProps {
  messages: readonly ViewMessage[];
  /** The button of an action of a message; null where it would do nothing. */
  getAction?: (action: MessageAction) => { label: string; run: () => void } | null;
}

/** What is wrong (a red box, with what can be done about it) and what is worth a look (an amber line). */
export default function Messages({ messages, getAction }: MessagesProps) {
  return messages.map((message) => {
    if (message.tone === 'warn') {
      return (
        <p key={message.id} className="flex items-start gap-1.5 text-caption text-warning">
          <TriangleAlert size={14} aria-hidden className="mt-px shrink-0" />
          <span className="min-w-0">{message.text}</span>
        </p>
      );
    }
    const actions = message.actions.flatMap((action) => {
      const button = getAction?.(action);
      return button ? [{ action, ...button }] : [];
    });
    return (
      <div
        key={message.id}
        role="alert"
        className="flex flex-col gap-2 rounded-control border border-danger/40 bg-(--danger-bg) px-2.5 py-1.5 text-caption text-danger"
      >
        <p>{message.text}</p>
        {actions.length > 0 && (
          <div className="flex flex-wrap gap-2 pb-0.5">
            {actions.map(({ action, label, run }, i) => (
              <Button key={action} size="sm" variant={i === 0 ? 'primary' : 'secondary'} onClick={run}>
                {label}
              </Button>
            ))}
          </div>
        )}
      </div>
    );
  });
}
