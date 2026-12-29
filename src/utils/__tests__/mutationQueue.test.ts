import { expect, it } from 'vitest';
import { createMutationQueue } from '../mutationQueue';

it('serializes pending writes and continues after a failed operation', async () => {
  const queue = createMutationQueue();
  const order: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const first = queue(async () => { order.push('first'); await gate; order.push('first done'); });
  const second = queue(async () => { order.push('second'); throw new Error('write failed'); });
  const rejected = expect(second).rejects.toThrow('write failed');
  const third = queue(async () => { order.push('third'); return 3; });
  await Promise.resolve();
  expect(order).toEqual(['first']);
  release(); await first; await rejected;
  expect(await third).toBe(3);
  expect(order).toEqual(['first', 'first done', 'second', 'third']);
});
