import { describe, expect, it } from 'vitest';
import { withHint } from './notices';

interface Message {
  kind: 'error' | 'warning' | 'info';
  text: string;
  brief?: boolean;
}

const hint: Message = { kind: 'warning', text: 'Press Ctrl+V to paste', brief: true };
const over = (current: Message | null) => withHint<Message>(current, hint).text;

describe('a hint among the messages', () => {
  it('leaves an error or a warning that stays where it is', () => {
    expect(over({ kind: 'error', text: 'error' })).toBe('error');
    expect(over({ kind: 'warning', text: 'warning' })).toBe('warning');
  });

  it('takes the place of nothing, of a passing message and of an older hint', () => {
    expect(over(null)).toBe(hint.text);
    expect(over({ kind: 'info', text: 'saved' })).toBe(hint.text);
    expect(over({ kind: 'warning', text: 'older', brief: true })).toBe(hint.text);
  });
});
