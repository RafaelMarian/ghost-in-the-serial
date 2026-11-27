import { createCpu, type Cpu, type CpuSnapshot } from '../../src/core/index';

export function cpuWith(bytes: number[]): Cpu {
  const cpu = createCpu();
  cpu.loadBinary(Uint8Array.from(bytes), 0);
  return cpu;
}

/** Run `n` steps and return the snapshots before and after the last one. */
export function stepN(cpu: Cpu, n: number): { before: CpuSnapshot; after: CpuSnapshot } {
  for (let i = 0; i < n - 1; i++) cpu.step();
  const before = cpu.snapshot();
  cpu.step();
  return { before, after: cpu.snapshot() };
}
