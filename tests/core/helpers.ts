import { createCpu, type Cpu, type CpuOptions } from '../../src/core/index';

/** Create a CPU with `bytes` loaded at address `origin` (default 0). Empty code memory is NOPs (00h). */
export function cpuWith(bytes: number[], opts: CpuOptions = {}, origin = 0): Cpu {
  const cpu = createCpu(opts);
  cpu.loadBinary(Uint8Array.from(bytes), origin);
  return cpu;
}

export function steps(cpu: Cpu, n: number): void {
  for (let i = 0; i < n; i++) cpu.step();
}
