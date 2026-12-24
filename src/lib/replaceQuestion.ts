/**
 * The question of a batch export about files its folder already has. The export runs outside the components, so
 * the dialog that asks registers here.
 */
import type { ReplaceQuestion } from '../types/desktop';

type Asker = (question: ReplaceQuestion) => Promise<boolean>;

let asker: Asker | null = null;

export function onReplaceQuestion(handler: Asker | null): void {
  asker = handler;
}

/** Without anybody to ask, nothing is replaced. */
export function askReplace(question: ReplaceQuestion): Promise<boolean> {
  return asker ? asker(question) : Promise.resolve(false);
}
