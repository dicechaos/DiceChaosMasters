import type {
  DiceProjectState,
  ExportFileEntry,
  GeneratedDieResult,
  GeneratedMoldFrameResult,
  MeshDetailLevel,
  MoldLayoutSolution,
} from '../types/dice';
import {
  buildExportDiePlans,
  type BatchProgressInfo,
  type SingleDieExportPlan,
} from './exporters/batchExporter';
import { generateCaliperSpecSheet, type DieSpecRow } from './exporters/specSheetGenerator';

export type WorkerJobTag = 'active' | 'tray' | 'export' | 'mold';

interface QueuedTask {
  requestId: number;
  tag: WorkerJobTag;
  priority: number;
  fontId: string;
  fontBytes: ArrayBuffer;
  buildPayload: (includeFontBytes: ArrayBuffer | null) => {
    message: Record<string, unknown>;
    transfers: Transferable[];
  };
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
}

interface WorkerSlot {
  worker: Worker;
  busy: boolean;
  activeTask: QueuedTask | null;
  pendingFontId: string | null;
  knownFonts: Set<string>;
}

function getPoolLimit(): number {
  if (typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number') {
    return Math.max(2, Math.min(4, navigator.hardwareConcurrency - 1));
  }
  return 2;
}

class DiceWorkerClient {
  private pool: WorkerSlot[] = [];
  private queue: QueuedTask[] = [];
  private nextId = 1;

  /** Drop queued (not-yet-dispatched) jobs matching a tag without killing warm WASM workers. */
  cancelQueuedByTag(tag: WorkerJobTag, reason = 'Superseded by newer request.'): void {
    if (this.queue.length === 0) return;
    const kept: QueuedTask[] = [];
    const cancelledErr = new Error(reason);
    cancelledErr.name = 'CancelledError';
    for (const task of this.queue) {
      if (task.tag === tag) {
        task.reject(cancelledErr);
      } else {
        kept.push(task);
      }
    }
    this.queue = kept;
  }

  /** Terminate all workers and reject all active & queued tasks (used for Cancel Export). */
  cancelAll(reason = 'Export canceled.'): void {
    const err = new Error(reason);
    for (const slot of this.pool) {
      slot.worker.terminate();
      if (slot.activeTask) {
        slot.activeTask.reject(err);
        slot.activeTask = null;
      }
    }
    this.pool = [];

    for (const task of this.queue) {
      task.reject(err);
    }
    this.queue = [];
  }

  private spawnSlot(): WorkerSlot {
    const worker = new Worker(new URL('./diceWorker.ts', import.meta.url), {
      type: 'module',
    });
    const slot: WorkerSlot = {
      worker,
      busy: false,
      activeTask: null,
      pendingFontId: null,
      knownFonts: new Set<string>(),
    };

    worker.onmessage = (event: MessageEvent) => {
      const data = event.data;
      const task = slot.activeTask;
      if (!task || data.requestId !== task.requestId) return;

      const confirmedFontId = slot.pendingFontId;
      slot.activeTask = null;
      slot.pendingFontId = null;
      slot.busy = false;

      if (data.type === 'error') {
        task.reject(new Error(data.message));
      } else if (data.type === 'generateDieResult') {
        if (confirmedFontId) slot.knownFonts.add(confirmedFontId);
        task.resolve(data.result);
      } else if (data.type === 'exportSingleDieResult') {
        if (confirmedFontId) slot.knownFonts.add(confirmedFontId);
        task.resolve({
          files: data.files as ExportFileEntry[],
          specRow: data.specRow as DieSpecRow,
          hasBreach: Boolean(data.hasBreach),
        });
      } else if (data.type === 'generateMoldFrameResult') {
        if (confirmedFontId) slot.knownFonts.add(confirmedFontId);
        task.resolve(data.result as GeneratedMoldFrameResult);
      } else if (data.type === 'exportMoldFrameResult') {
        if (confirmedFontId) slot.knownFonts.add(confirmedFontId);
        task.resolve({
          files: data.files as ExportFileEntry[],
          layout: data.layout as MoldLayoutSolution,
        });
      }

      this.drainQueue();
    };

    worker.onerror = (err) => {
      const task = slot.activeTask;
      slot.activeTask = null;
      slot.pendingFontId = null;
      slot.busy = false;
      try {
        slot.worker.terminate();
      } catch {
        // Ignore terminate error on crashed worker
      }
      this.pool = this.pool.filter((s) => s !== slot);
      if (task) {
        task.reject(new Error(err.message || 'CAD Worker crashed'));
      }
      this.drainQueue();
    };

    this.pool.push(slot);
    return slot;
  }

  private pickIdleSlot(preferredFontId: string): WorkerSlot | null {
    // Prefer an idle worker that already holds the parsed OpenType font
    let fallback: WorkerSlot | null = null;
    for (const slot of this.pool) {
      if (slot.busy) continue;
      if (slot.knownFonts.has(preferredFontId)) return slot;
      if (!fallback) fallback = slot;
    }
    if (fallback) return fallback;
    if (this.pool.length < getPoolLimit()) {
      return this.spawnSlot();
    }
    return null;
  }

  private drainQueue(): void {
    while (this.queue.length > 0) {
      const next = this.queue[0];
      const slot = this.pickIdleSlot(next.fontId);
      if (!slot) return;

      this.queue.shift();
      slot.busy = true;
      slot.activeTask = next;

      const needsFont = !slot.knownFonts.has(next.fontId);
      const fontSlice = needsFont ? next.fontBytes.slice(0) : null;
      slot.pendingFontId = needsFont ? next.fontId : null;

      const { message, transfers } = next.buildPayload(fontSlice);
      slot.worker.postMessage(message, transfers);
    }
  }

  private enqueueWithId<T>(
    task: Omit<QueuedTask, 'requestId' | 'resolve' | 'reject' | 'buildPayload'> & {
      buildPayload: (
        requestId: number,
        includeFontBytes: ArrayBuffer | null,
      ) => { message: Record<string, unknown>; transfers: Transferable[] };
    },
  ): Promise<T> {
    const requestId = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      const entry: QueuedTask = {
        tag: task.tag,
        priority: task.priority,
        fontId: task.fontId,
        fontBytes: task.fontBytes,
        requestId,
        buildPayload: (fontSlice) => task.buildPayload(requestId, fontSlice),
        resolve: resolve as (v: unknown) => void,
        reject,
      };
      // Higher priority tasks (active die / export) jump ahead of lower priority background tray builds
      let insertIdx = this.queue.length;
      for (let i = 0; i < this.queue.length; i++) {
        if (this.queue[i].priority < entry.priority) {
          insertIdx = i;
          break;
        }
      }
      this.queue.splice(insertIdx, 0, entry);
      this.drainQueue();
    });
  }

  generateDie(
    dieId: string,
    project: DiceProjectState,
    fontId: string,
    fontBytes: ArrayBuffer,
    includeBlank: boolean,
    includeSupports: boolean,
    options: { detail?: MeshDetailLevel; tag?: WorkerJobTag } = {},
  ): Promise<GeneratedDieResult> {
    const detail: MeshDetailLevel = options.detail ?? 'full';
    const tag: WorkerJobTag = options.tag ?? 'active';
    const priority = tag === 'active' ? 10 : 5;

    return this.enqueueWithId<GeneratedDieResult>({
      tag,
      priority,
      fontId,
      fontBytes,
      buildPayload: (requestId, fontSlice) => ({
        message: {
          type: 'generateDie',
          requestId,
          dieId,
          project,
          fontId,
          fontBytes: fontSlice,
          includeBlank,
          includeSupports,
          detail,
        },
        transfers: fontSlice ? [fontSlice] : [],
      }),
    });
  }

  generateMoldFrame(
    project: DiceProjectState,
    fontId: string,
    fontBytes: ArrayBuffer,
    options: { detail?: MeshDetailLevel; dieVolumeMap?: Record<string, number> } = {},
  ): Promise<GeneratedMoldFrameResult> {
    const detail: MeshDetailLevel = options.detail ?? 'full';
    return this.enqueueWithId<GeneratedMoldFrameResult>({
      tag: 'mold',
      priority: 12,
      fontId,
      fontBytes,
      buildPayload: (requestId, fontSlice) => ({
        message: {
          type: 'generateMoldFrame',
          requestId,
          project,
          fontId,
          fontBytes: fontSlice,
          detail,
          dieVolumeMap: options.dieVolumeMap,
        },
        transfers: fontSlice ? [fontSlice] : [],
      }),
    });
  }

  exportMoldFrame(
    project: DiceProjectState,
    fontId: string,
    fontBytes: ArrayBuffer,
    dieVolumeMap?: Record<string, number>,
  ): Promise<{ files: ExportFileEntry[]; layout: MoldLayoutSolution }> {
    return this.enqueueWithId<{ files: ExportFileEntry[]; layout: MoldLayoutSolution }>({
      tag: 'export',
      priority: 20,
      fontId,
      fontBytes,
      buildPayload: (requestId, fontSlice) => ({
        message: {
          type: 'exportMoldFrame',
          requestId,
          project,
          fontId,
          fontBytes: fontSlice,
          dieVolumeMap,
        },
        transfers: fontSlice ? [fontSlice] : [],
      }),
    });
  }

  async exportBatch(
    project: DiceProjectState,
    fontsByIdBytes: Record<string, ArrayBuffer>,
    fontNamesById: Record<string, string>,
    onProgress?: (info: BatchProgressInfo) => void,
    targetDice?: string[],
    dieVolumeMap?: Record<string, number>,
  ): Promise<{ files: ExportFileEntry[]; specMarkdown: string; breachedDice: string[] }> {
    const plans = buildExportDiePlans(project, targetDice);
    const includeMold = Boolean(project.moldFrame?.includeInBatchExport);
    const totalSteps = plans.length + (includeMold ? 2 : 1);
    let completed = 0;

    const fallbackFontId = project.typography.activeFontId;
    const fallbackBytes = fontsByIdBytes[fallbackFontId] ?? Object.values(fontsByIdBytes)[0];
    const fallbackFontName =
      fontNamesById[fallbackFontId] ?? Object.values(fontNamesById)[0] ?? fallbackFontId;

    if (plans.length > 0) {
      onProgress?.({
        currentStep: 0,
        totalSteps,
        label: `Building ${plans.length} ${plans.length === 1 ? 'die' : 'dice'} in parallel…`,
      });
    }

    type SingleExportRes = {
      files: ExportFileEntry[];
      specRow: DieSpecRow;
      hasBreach: boolean;
    };

    const perDiePromises = plans.map((plan: SingleDieExportPlan) => {
      const fontBytes = fontsByIdBytes[plan.fontId] ?? fallbackBytes;
      const dieFontName = fontNamesById[plan.fontId] ?? fallbackFontName;

      return this.enqueueWithId<SingleExportRes>({
        tag: 'export',
        priority: 20,
        fontId: plan.fontId,
        fontBytes,
        buildPayload: (requestId, fontSlice) => ({
          message: {
            type: 'exportSingleDie',
            requestId,
            project,
            plan,
            fontId: plan.fontId,
            fontBytes: fontSlice,
            dieFontName,
          },
          transfers: fontSlice ? [fontSlice] : [],
        }),
      }).then((res) => {
        completed += 1;
        onProgress?.({
          currentStep: completed,
          totalSteps,
          label: `Finished ${plan.shortTag} (${completed}/${plans.length})…`,
        });
        return { plan, res };
      });
    });

    const moldPromise = includeMold
      ? this.exportMoldFrame(project, fallbackFontId, fallbackBytes, dieVolumeMap).then((mRes) => {
          completed += 1;
          onProgress?.({
            currentStep: completed,
            totalSteps,
            label: 'Finished Push-Through Mold Frame & 1:1 Tape Guide…',
          });
          return mRes;
        })
      : Promise.resolve(null);

    const [settled, moldRes] = await Promise.all([Promise.all(perDiePromises), moldPromise]);

    const files: ExportFileEntry[] = [];
    const specRows: DieSpecRow[] = [];
    const breachedDice: string[] = [];

    for (const { plan, res } of settled) {
      files.push(...res.files);
      specRows.push(res.specRow);
      if (res.hasBreach) breachedDice.push(plan.shortTag);
    }

    if (moldRes) {
      files.push(...moldRes.files);
    }

    onProgress?.({
      currentStep: totalSteps,
      totalSteps,
      label: 'Writing Caliper Specs & packaging...',
    });

    const specMarkdown = generateCaliperSpecSheet(
      project,
      fallbackFontName,
      specRows,
      moldRes?.layout ?? null,
    );
    if (project.exportConfig.exportSpecSheet) {
      files.push({
        relativePath: 'Caliper_Specs.md',
        bytes: new TextEncoder().encode(specMarkdown),
      });
    }

    return { files, specMarkdown, breachedDice };
  }
}

export const diceWorkerClient = new DiceWorkerClient();
