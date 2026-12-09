import type { AudioTrackConfig, SceneLayer, SceneProject } from '../types/scene';
import { renderTextLayerCanvas } from '../engine/motionEngine';

const DB_NAME = 'psd_motion_studio_db';
const DB_VERSION = 1;
const STORE_NAME = 'autosave';
const PROJECT_KEY = 'current_project';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function canvasToDataUrl(canvas: HTMLCanvasElement): string {
  try {
    return canvas.toDataURL('image/png');
  } catch {
    return '';
  }
}

function dataUrlToCanvas(dataUrl: string): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width || 100;
      canvas.height = img.naturalHeight || img.height || 100;
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.drawImage(img, 0, 0);
      resolve(canvas);
    };
    img.onerror = () => reject(new Error('Failed to decode saved layer image'));
    img.src = dataUrl;
  });
}

/**
 * Persists the current SceneProject (including layer raster data) into IndexedDB.
 */
export async function saveProjectToIndexedDB(project: SceneProject): Promise<void> {
  const serializableLayers = project.layers.map((layer) => {
    const { canvas, ...rest } = layer;
    const dataUrl = rest.dataUrl || (canvas ? canvasToDataUrl(canvas) : undefined);
    return {
      ...rest,
      dataUrl,
    };
  });

  const payload: SceneProject = {
    settings: project.settings,
    slides: project.slides,
    camera: project.camera,
    audio: project.audio,
    layers: serializableLayers,
  };

  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(payload, PROJECT_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

/**
 * Restores the last autosaved SceneProject from IndexedDB, rebuilding offscreen canvases.
 */
export async function loadProjectFromIndexedDB(): Promise<SceneProject | null> {
  try {
    const db = await openDatabase();
    const raw = await new Promise<SceneProject | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(PROJECT_KEY);
      req.onsuccess = () => resolve(req.result as SceneProject | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();

    if (!raw || !raw.settings || !Array.isArray(raw.layers)) return null;

    const restoredLayers: SceneLayer[] = await Promise.all(
      raw.layers.map(async (layer) => {
        let canvas: HTMLCanvasElement | undefined;
        if (layer.textConfig) {
          canvas = renderTextLayerCanvas(layer.textConfig);
        } else if (layer.dataUrl) {
          try {
            canvas = await dataUrlToCanvas(layer.dataUrl);
          } catch {
            canvas = undefined;
          }
        }
        return {
          ...layer,
          canvas,
        };
      })
    );

    return {
      ...raw,
      layers: restoredLayers,
    };
  } catch {
    return null;
  }
}

/**
 * Imports a standalone image file (PNG/JPG/WebP/SVG) as a SceneLayer centered on canvas.
 */
export async function loadImageFileAsLayer(
  file: File,
  canvasWidth: number,
  canvasHeight: number
): Promise<SceneLayer> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen'));
    reader.readAsDataURL(file);
  });

  const canvas = await dataUrlToCanvas(dataUrl);
  const maxW = canvasWidth * 0.8;
  const maxH = canvasHeight * 0.8;
  const scale = Math.min(1, maxW / canvas.width, maxH / canvas.height);
  const w = Math.round(canvas.width * scale);
  const h = Math.round(canvas.height * scale);

  return {
    id: `media_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: file.name.replace(/\.[^/.]+$/, ''),
    role: 'custom',
    x: Math.round((canvasWidth - w) / 2),
    y: Math.round((canvasHeight - h) / 2),
    width: w,
    height: h,
    rotation: 0,
    opacity: 1,
    blendMode: 'source-over',
    visible: true,
    locked: false,
    canvas,
    dataUrl,
    inAnimation: { type: 'fadeIn', start: 0, duration: 0.9, easing: 'easeOutExpo' },
    loopAnimation: { type: 'none', start: 0, duration: 7, intensity: 0.6, speed: 0.8 },
    outAnimation: { type: 'none', start: 6.2, duration: 0.8, easing: 'easeInOutSine' },
    effects: [],
  };
}

/**
 * Reads an audio file (MP3/WAV/AAC/OGG) and computes duration + waveform peaks.
 */
export async function loadAudioFile(file: File): Promise<AudioTrackConfig> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo de audio'));
    reader.readAsDataURL(file);
  });

  const arrayBuffer = await file.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  try {
    const decoded = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
    const channel = decoded.getChannelData(0);
    const barCount = 80;
    const blockSize = Math.max(1, Math.floor(channel.length / barCount));
    const peaks: number[] = [];
    let maxPeak = 0.001;

    for (let i = 0; i < barCount; i++) {
      let sum = 0;
      const start = i * blockSize;
      for (let j = 0; j < blockSize && start + j < channel.length; j++) {
        sum += Math.abs(channel[start + j]);
      }
      const avg = sum / blockSize;
      peaks.push(avg);
      if (avg > maxPeak) maxPeak = avg;
    }

    const normalizedPeaks = peaks.map((p) => Math.min(1, p / maxPeak));

    return {
      id: `audio_${Date.now()}`,
      name: file.name,
      dataUrl,
      duration: decoded.duration,
      volume: 0.85,
      startOffset: 0,
      peaks: normalizedPeaks,
    };
  } finally {
    await audioCtx.close().catch(() => {});
  }
}
