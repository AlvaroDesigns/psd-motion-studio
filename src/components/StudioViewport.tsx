import React, { useEffect, useRef, useState } from 'react';
import type { SceneLayer, SceneProject } from '../types/scene';
import {
  computeCameraTransform,
  computeLayerState,
  renderLayerToCanvas,
} from '../engine/motionEngine';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  MousePointer,
  Move3d,
  Hand,
  Type,
  Repeat,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from 'lucide-react';

type ViewportTool = 'select' | 'transform' | 'hand' | 'text';

interface StudioViewportProps {
  project: SceneProject;
  currentTime: number;
  isPlaying: boolean;
  loopEnabled: boolean;
  onToggleLoop: () => void;
  onTogglePlay: () => void;
  onRewind: () => void;
  onSeek: (time: number) => void;
  selectedLayerId: string | null;
  onSelectLayer: (id: string | null) => void;
  onUpdateLayer: (layer: SceneLayer, recordHistory?: boolean) => void;
  onAddTextLayer: (x?: number, y?: number) => void;
  onDropFile: (file: File) => void;
}

export const StudioViewport: React.FC<StudioViewportProps> = ({
  project,
  currentTime,
  isPlaying,
  loopEnabled,
  onToggleLoop,
  onTogglePlay,
  onRewind,
  onSeek,
  selectedLayerId,
  onSelectLayer,
  onUpdateLayer,
  onAddTextLayer,
  onDropFile,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [activeTool, setActiveTool] = useState<ViewportTool>('select');
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragOver, setIsDragOver] = useState(false);

  const dragRef = useRef<{
    mode: 'move' | 'scale' | 'pan';
    layerId?: string;
    startClientX: number;
    startClientY: number;
    initialX: number;
    initialY: number;
    initialW: number;
    initialH: number;
    initialPanX: number;
    initialPanY: number;
  } | null>(null);

  const clientToCanvasCoords = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = project.settings.width / Math.max(1, rect.width);
    const scaleY = project.settings.height / Math.max(1, rect.height);
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = project.settings.backgroundColor || '#030907';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (project.layers.length === 0) {
      ctx.strokeStyle = 'rgba(35, 200, 60, 0.12)';
      ctx.lineWidth = 1;
      for (let x = 0; x < canvas.width; x += 120) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvas.height);
        ctx.stroke();
      }
      for (let y = 0; y < canvas.height; y += 120) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
        ctx.stroke();
      }

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#a2c2b0';
      ctx.font = '700 38px "Outfit", sans-serif';
      ctx.fillText(
        `LIENZO (${project.settings.width}×${project.settings.height})`,
        canvas.width / 2,
        canvas.height / 2 - 40
      );
      ctx.fillStyle = '#627c6f';
      ctx.font = '400 28px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(
        'Arrastra un archivo PSD aquí o usa "Import PSD"',
        canvas.width / 2,
        canvas.height / 2 + 20
      );
      ctx.restore();
      return;
    }

    const cam = computeCameraTransform(
      project.camera,
      currentTime,
      project.settings.duration
    );

    ctx.save();
    if (cam.scale !== 1 || cam.translateX !== 0 || cam.translateY !== 0 || cam.rotation !== 0) {
      ctx.translate(canvas.width / 2 + cam.translateX, canvas.height / 2 + cam.translateY);
      if (cam.rotation !== 0) ctx.rotate((cam.rotation * Math.PI) / 180);
      ctx.scale(cam.scale, cam.scale);
      ctx.translate(-canvas.width / 2, -canvas.height / 2);
    }

    for (const layer of project.layers) {
      if (!layer.visible) continue;
      const state = computeLayerState(layer, currentTime, project.settings.duration);
      renderLayerToCanvas(ctx, layer, state);

      if (layer.id === selectedLayerId && state.visible && !isPlaying) {
        ctx.save();
        ctx.strokeStyle = layer.locked ? 'rgba(245, 158, 11, 0.85)' : 'rgba(35, 200, 60, 0.85)';
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 6]);
        const cx = layer.x + layer.width / 2 + state.translateX;
        const cy = layer.y + layer.height / 2 + state.translateY;
        ctx.translate(cx, cy);
        if (state.rotation !== 0) ctx.rotate((state.rotation * Math.PI) / 180);
        ctx.scale(state.scaleX, state.scaleY);
        ctx.strokeRect(-layer.width / 2 - 4, -layer.height / 2 - 4, layer.width + 8, layer.height + 8);

        if (!layer.locked) {
          ctx.setLineDash([]);
          ctx.fillStyle = '#23c83c';
          const hs = 14;
          const corners = [
            [-layer.width / 2 - 4, -layer.height / 2 - 4],
            [layer.width / 2 + 4, -layer.height / 2 - 4],
            [-layer.width / 2 - 4, layer.height / 2 + 4],
            [layer.width / 2 + 4, layer.height / 2 + 4],
          ];
          for (const [hx, hy] of corners) {
            ctx.fillRect(hx - hs / 2, hy - hs / 2, hs, hs);
          }
        }
        ctx.restore();
      }
    }
    ctx.restore();
  }, [project, currentTime, selectedLayerId, isPlaying]);

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (activeTool === 'hand' || e.button === 1) {
      dragRef.current = {
        mode: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        initialX: 0,
        initialY: 0,
        initialW: 0,
        initialH: 0,
        initialPanX: pan.x,
        initialPanY: pan.y,
      };
      return;
    }

    const pt = clientToCanvasCoords(e.clientX, e.clientY);

    if (activeTool === 'text') {
      onAddTextLayer(Math.round(pt.x), Math.round(pt.y));
      setActiveTool('select');
      return;
    }

    const selLayer = project.layers.find((l) => l.id === selectedLayerId);
    if (selLayer && !selLayer.locked && selLayer.visible) {
      const state = computeLayerState(selLayer, currentTime, project.settings.duration);
      const rx = selLayer.x + selLayer.width + state.translateX;
      const ry = selLayer.y + selLayer.height + state.translateY;
      if (Math.abs(pt.x - rx) < 28 && Math.abs(pt.y - ry) < 28) {
        dragRef.current = {
          mode: 'scale',
          layerId: selLayer.id,
          startClientX: e.clientX,
          startClientY: e.clientY,
          initialX: selLayer.x,
          initialY: selLayer.y,
          initialW: selLayer.width,
          initialH: selLayer.height,
          initialPanX: pan.x,
          initialPanY: pan.y,
        };
        return;
      }
    }

    let hitLayer: SceneLayer | null = null;
    for (let i = project.layers.length - 1; i >= 0; i--) {
      const l = project.layers[i];
      if (!l.visible) continue;
      const state = computeLayerState(l, currentTime, project.settings.duration);
      if (!state.visible) continue;
      const lx = l.x + state.translateX;
      const ly = l.y + state.translateY;
      if (pt.x >= lx && pt.x <= lx + l.width && pt.y >= ly && pt.y <= ly + l.height) {
        hitLayer = l;
        break;
      }
    }

    if (hitLayer) {
      onSelectLayer(hitLayer.id);
      if (!hitLayer.locked) {
        dragRef.current = {
          mode: 'move',
          layerId: hitLayer.id,
          startClientX: e.clientX,
          startClientY: e.clientY,
          initialX: hitLayer.x,
          initialY: hitLayer.y,
          initialW: hitLayer.width,
          initialH: hitLayer.height,
          initialPanX: pan.x,
          initialPanY: pan.y,
        };
      }
    } else {
      onSelectLayer(null);
    }
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      const drag = dragRef.current;
      if (!drag) return;

      if (drag.mode === 'pan') {
        setPan({
          x: drag.initialPanX + (e.clientX - drag.startClientX),
          y: drag.initialPanY + (e.clientY - drag.startClientY),
        });
        return;
      }

      const canvas = canvasRef.current;
      if (!canvas || !drag.layerId) return;
      const rect = canvas.getBoundingClientRect();
      const scaleX = project.settings.width / Math.max(1, rect.width);
      const scaleY = project.settings.height / Math.max(1, rect.height);
      const dx = (e.clientX - drag.startClientX) * scaleX;
      const dy = (e.clientY - drag.startClientY) * scaleY;

      const target = project.layers.find((l) => l.id === drag.layerId);
      if (!target) return;

      if (drag.mode === 'move') {
        onUpdateLayer(
          {
            ...target,
            x: Math.round(drag.initialX + dx),
            y: Math.round(drag.initialY + dy),
          },
          false
        );
      } else if (drag.mode === 'scale') {
        const aspect = drag.initialH / Math.max(1, drag.initialW);
        const newW = Math.max(24, Math.round(drag.initialW + dx));
        const newH = Math.max(24, Math.round(newW * aspect));
        onUpdateLayer(
          {
            ...target,
            width: newW,
            height: newH,
          },
          false
        );
      }
    };

    const handleMouseUp = () => {
      if (dragRef.current && (dragRef.current.mode === 'move' || dragRef.current.mode === 'scale')) {
        const target = project.layers.find((l) => l.id === dragRef.current?.layerId);
        if (target) onUpdateLayer(target, true);
      }
      dragRef.current = null;
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [project.layers, project.settings.width, project.settings.height, onUpdateLayer]);

  const currentFrame = Math.round(currentTime * project.settings.fps);
  const formattedFrame = currentFrame.toString().padStart(6, '0');

  const formatTimecode = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    const ms = Math.floor((sec % 1) * 100);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${ms.toString().padStart(2, '0')}`;
  };

  const aspectLabel =
    project.settings.width === project.settings.height
      ? '1:1 Square'
      : project.settings.width > project.settings.height
        ? '16:9 Landscape'
        : '9:16 Vertical';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', width: '100%' }}>
      <div className="am-canvas-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div className="am-canvas-dropdown">
            <span>
              {project.settings.name} ({project.settings.width}×{project.settings.height})
            </span>
          </div>
          <div
            className="am-canvas-dropdown"
            style={{ color: project.camera?.enabled ? 'var(--movent-bright)' : 'var(--am-text-dim)' }}
          >
            <span>Camera 1 {project.camera?.enabled ? '• ON' : ''}</span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: 'var(--am-text-dim)' }}>
          <button
            className="am-tool-btn"
            style={{ height: 22, padding: '0 6px' }}
            onClick={() => setZoom((z) => Math.max(0.4, Number((z - 0.15).toFixed(2))))}
            title="Alejar zoom"
          >
            <ZoomOut size={12} />
          </button>
          <span style={{ minWidth: 38, textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
          <button
            className="am-tool-btn"
            style={{ height: 22, padding: '0 6px' }}
            onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.15).toFixed(2))))}
            title="Acercar zoom"
          >
            <ZoomIn size={12} />
          </button>
          {(zoom !== 1 || pan.x !== 0 || pan.y !== 0) && (
            <button
              className="am-tool-btn"
              style={{ height: 22, padding: '0 6px' }}
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              title="Restablecer vista"
            >
              <RotateCcw size={11} />
            </button>
          )}
          <span>{project.settings.fps} FPS</span>
          <span style={{ color: 'var(--movent-bright)' }}>{aspectLabel}</span>
        </div>
      </div>

      <div
        className="am-viewport-stage"
        style={{
          position: 'relative',
          overflow: 'hidden',
          outline: isDragOver ? '2px dashed var(--movent-bright)' : 'none',
          cursor: activeTool === 'hand' ? 'grab' : activeTool === 'text' ? 'crosshair' : 'default',
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          const file = e.dataTransfer.files?.[0];
          if (file) onDropFile(file);
        }}
        onWheel={(e) => {
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            const delta = e.deltaY > 0 ? -0.1 : 0.1;
            setZoom((z) => Math.min(2.5, Math.max(0.4, Number((z + delta).toFixed(2)))));
          }
        }}
      >
        <div
          className="am-canvas-frame"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'center center',
          }}
        >
          <canvas
            ref={canvasRef}
            width={project.settings.width}
            height={project.settings.height}
            onMouseDown={handleCanvasMouseDown}
          />
        </div>

        {isDragOver && (
          <div
            style={{
              position: 'absolute',
              inset: 12,
              background: 'rgba(10, 20, 15, 0.75)',
              borderRadius: 12,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--movent-bright)',
              fontWeight: 700,
              fontSize: 15,
              pointerEvents: 'none',
            }}
          >
            Suelta el archivo (.psd o imagen) para cargarlo
          </div>
        )}
      </div>

      <div className="am-transport-bar">
        <div className="am-tools-group">
          <button
            className={`am-tool-btn ${activeTool === 'select' ? 'active' : ''}`}
            onClick={() => setActiveTool('select')}
            title="Select & Move Tool (A)"
          >
            <MousePointer size={13} />
          </button>
          <button
            className={`am-tool-btn ${activeTool === 'transform' ? 'active' : ''}`}
            onClick={() => setActiveTool('transform')}
            title="Transform Tool"
          >
            <Move3d size={13} />
          </button>
          <button
            className={`am-tool-btn ${activeTool === 'hand' ? 'active' : ''}`}
            onClick={() => setActiveTool('hand')}
            title="Hand Pan Tool (H)"
          >
            <Hand size={13} />
          </button>
          <button
            className={`am-tool-btn ${activeTool === 'text' ? 'active' : ''}`}
            onClick={() => setActiveTool('text')}
            title="Añadir Capa de Texto (T)"
          >
            <Type size={13} />
          </button>
        </div>

        <div className="am-transport-controls">
          <button className="am-tool-btn" onClick={onRewind} title="First Frame (Home)">
            <SkipBack size={13} />
          </button>

          <button
            className="am-tool-btn"
            style={{
              background: isPlaying ? 'rgba(35, 200, 60, 0.2)' : '#262833',
              color: isPlaying ? 'var(--movent-bright)' : '#fff',
              borderRadius: '50%',
              width: 28,
              height: 28,
              padding: 0,
              justifyContent: 'center',
            }}
            onClick={onTogglePlay}
            title={isPlaying ? 'Pausa (Space)' : 'Play (Space)'}
          >
            {isPlaying ? <Pause size={14} /> : <Play size={14} style={{ marginLeft: 2 }} />}
          </button>

          <button
            className="am-tool-btn"
            onClick={() => onSeek(Math.min(project.settings.duration, currentTime + 0.1))}
            title="Step Forward"
          >
            <SkipForward size={13} />
          </button>

          <button
            className={`am-tool-btn ${loopEnabled ? 'active' : ''}`}
            onClick={onToggleLoop}
            title={loopEnabled ? 'Bucle activado' : 'Bucle desactivado'}
            style={{ color: loopEnabled ? 'var(--movent-bright)' : 'var(--am-text-dim)' }}
          >
            <Repeat size={13} />
          </button>

          <div className="am-timecode-box">
            <span>{formattedFrame}</span>
            <span style={{ color: 'var(--am-text-faint)', fontSize: 10 }}>F</span>
          </div>

          <div style={{ fontSize: 11, fontFamily: 'JetBrains Mono', color: 'var(--am-text-dim)', marginLeft: 4 }}>
            {formatTimecode(currentTime)}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: 140 }}>
          <input
            type="range"
            min="0"
            max={project.settings.duration}
            step="0.03"
            value={currentTime}
            onChange={(e) => onSeek(parseFloat(e.target.value))}
            style={{ width: '100%', accentColor: 'var(--movent-bright)', cursor: 'pointer' }}
          />
        </div>
      </div>
    </div>
  );
};
