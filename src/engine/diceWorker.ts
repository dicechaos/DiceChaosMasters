import type { Font } from 'opentype.js';
import type {
  DiceProjectState,
  ExportFileEntry,
  GeneratedDieResult,
  GeneratedMoldFrameResult,
  MeshBufferData,
  MeshDetailLevel,
  MoldLayoutSolution,
} from '../types/dice';
import {
  exportMoldFrameFiles,
  exportSingleDieFiles,
  type SingleDieExportPlan,
} from './exporters/batchExporter';
import type { DieSpecRow } from './exporters/specSheetGenerator';
import { generateDieGeometry } from './generator';
import { computeCreaseNormalsBuffer } from './meshNormals';
import { generateMoldFrameGeometry } from './mold/moldFrameGenerator';
import { parseFontBuffer } from './typography/glyphBuilder';

type WorkerRequest =
  | {
      type: 'generateDie';
      requestId: number;
      dieId: string;
      project: DiceProjectState;
      fontId: string;
      fontBytes: ArrayBuffer | null;
      includeBlank: boolean;
      includeSupports: boolean;
      detail: MeshDetailLevel;
    }
  | {
      type: 'exportSingleDie';
      requestId: number;
      project: DiceProjectState;
      plan: SingleDieExportPlan;
      fontId: string;
      fontBytes: ArrayBuffer | null;
      dieFontName: string;
    }
  | {
      type: 'generateMoldFrame';
      requestId: number;
      project: DiceProjectState;
      fontId: string;
      fontBytes: ArrayBuffer | null;
      detail: MeshDetailLevel;
      dieVolumeMap?: Record<string, number>;
    }
  | {
      type: 'exportMoldFrame';
      requestId: number;
      project: DiceProjectState;
      fontId: string;
      fontBytes: ArrayBuffer | null;
      dieVolumeMap?: Record<string, number>;
    };

const fontCacheById = new Map<string, Font>();

function getOrParseFont(fontId: string, bytes: ArrayBuffer | null): Font {
  if (bytes) {
    const parsed = parseFontBuffer(bytes);
    fontCacheById.set(fontId, parsed);
    return parsed;
  }
  const cached = fontCacheById.get(fontId);
  if (!cached) {
    throw new Error(`Font "${fontId}" was not cached in worker.`);
  }
  return cached;
}

function addTransferable(transfers: Set<Transferable>, buf: ArrayBufferLike): void {
  if (buf instanceof ArrayBuffer && buf.byteLength > 0) {
    transfers.add(buf);
  }
}

function attachDisplayBuffers(mesh: MeshBufferData | null, transfers: Set<Transferable>): void {
  if (!mesh) return;
  const { positions, normals } = computeCreaseNormalsBuffer(mesh);
  mesh.displayPositions = positions;
  mesh.displayNormals = normals;

  addTransferable(transfers, mesh.positions.buffer);
  addTransferable(transfers, mesh.indices.buffer);
  addTransferable(transfers, mesh.normals.buffer);
  addTransferable(transfers, positions.buffer);
  addTransferable(transfers, normals.buffer);
}

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (message: unknown, transfer?: Transferable[]) => void;
};

workerScope.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  try {
    if (msg.type === 'generateDie') {
      const font = getOrParseFont(msg.fontId, msg.fontBytes);
      const result: GeneratedDieResult = await generateDieGeometry(msg.dieId, msg.project, font, {
        includeBlank: msg.includeBlank,
        includeSupports: msg.includeSupports,
        applyShrinkageOnMesh: false,
        detail: msg.detail,
      });

      const transfers = new Set<Transferable>();
      attachDisplayBuffers(result.masterMesh, transfers);
      attachDisplayBuffers(result.blankMesh, transfers);
      attachDisplayBuffers(result.supportMesh, transfers);

      workerScope.postMessage(
        { type: 'generateDieResult', requestId: msg.requestId, result },
        Array.from(transfers),
      );
    } else if (msg.type === 'exportSingleDie') {
      const font = getOrParseFont(msg.fontId, msg.fontBytes);
      const single = await exportSingleDieFiles(msg.project, msg.plan, font, msg.dieFontName);

      const transfers = new Set<Transferable>();
      for (const file of single.files) {
        addTransferable(transfers, file.bytes.buffer);
      }

      workerScope.postMessage(
        {
          type: 'exportSingleDieResult',
          requestId: msg.requestId,
          files: single.files as ExportFileEntry[],
          specRow: single.specRow as DieSpecRow,
          hasBreach: single.hasBreach,
        },
        Array.from(transfers),
      );
    } else if (msg.type === 'generateMoldFrame') {
      const font = msg.fontBytes || fontCacheById.has(msg.fontId)
        ? getOrParseFont(msg.fontId, msg.fontBytes)
        : null;
      const result: GeneratedMoldFrameResult = await generateMoldFrameGeometry(msg.project, font, {
        detail: msg.detail,
        dieVolumeMap: msg.dieVolumeMap,
      });

      const transfers = new Set<Transferable>();
      attachDisplayBuffers(result.frameMesh, transfers);

      workerScope.postMessage(
        { type: 'generateMoldFrameResult', requestId: msg.requestId, result },
        Array.from(transfers),
      );
    } else if (msg.type === 'exportMoldFrame') {
      const font = msg.fontBytes || fontCacheById.has(msg.fontId)
        ? getOrParseFont(msg.fontId, msg.fontBytes)
        : null;
      const res = await exportMoldFrameFiles(msg.project, font, msg.dieVolumeMap);

      const transfers = new Set<Transferable>();
      for (const file of res.files) {
        addTransferable(transfers, file.bytes.buffer);
      }

      workerScope.postMessage(
        {
          type: 'exportMoldFrameResult',
          requestId: msg.requestId,
          files: res.files as ExportFileEntry[],
          layout: res.layout as MoldLayoutSolution,
        },
        Array.from(transfers),
      );
    }
  } catch (err) {
    workerScope.postMessage({
      type: 'error',
      requestId: msg.requestId,
      message: err instanceof Error ? err.message : String(err),
    });
  }
};
