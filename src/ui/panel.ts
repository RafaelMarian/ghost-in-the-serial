import type { CpuSnapshot } from '../core/index';
import type { SnapshotDiff } from './diff';

export interface Panel {
  mount(root: HTMLElement): void;
  /** `prev` is null after a reset or program load: nothing is highlighted. */
  render(curr: CpuSnapshot, prev: CpuSnapshot | null, diff: SnapshotDiff): void;
}
