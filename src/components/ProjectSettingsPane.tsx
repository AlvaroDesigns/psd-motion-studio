import React from 'react';
import type { CameraConfig, MasterSceneSettings, SceneProject } from '../types/scene';
import { Sliders, Camera, Clock, Maximize2, Ban, RotateCcw } from 'lucide-react';

interface ProjectSettingsPaneProps {
  project: SceneProject;
  onUpdateSettings: (patch: Partial<MasterSceneSettings>) => void;
  onUpdateCamera: (camera: CameraConfig) => void;
  onClearAllOutAnimations: () => void;
  onResetProject: () => void;
}

const ASPECT_PRESETS = [
  { label: '9:16 Stories / Reels (1080×1920)', width: 1080, height: 1920 },
  { label: '4:5 Instagram Feed (1080×1350)', width: 1080, height: 1350 },
  { label: '1:1 Cuadrado (1080×1080)', width: 1080, height: 1080 },
  { label: '16:9 Horizontal / YT (1920×1080)', width: 1920, height: 1080 },
];

export const ProjectSettingsPane: React.FC<ProjectSettingsPaneProps> = ({
  project,
  onUpdateSettings,
  onUpdateCamera,
  onClearAllOutAnimations,
  onResetProject,
}) => {
  const { settings } = project;
  const camera: CameraConfig = project.camera || {
    enabled: false,
    zoomStart: 1.0,
    zoomEnd: 1.08,
    panX: 0,
    panY: 0,
    shakeIntensity: 0,
  };

  const currentAspectValue = `${settings.width}x${settings.height}`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflowY: 'auto' }}>
      <div className="am-inspector-header">
        <div className="am-inspector-layer-title">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Sliders size={14} color="var(--am-accent-green)" />
            <span style={{ fontWeight: 700, fontSize: 13 }}>PROYECTO & CÁMARA 2D</span>
          </div>
          <span className="am-field-value-badge">
            {settings.width}×{settings.height}
          </span>
        </div>
      </div>

      <div className="am-inspector-scroll" style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Nombre y Formato */}
        <div className="am-inspector-section">
          <div className="am-section-header">
            <span className="am-section-title">
              <Maximize2 size={12} /> LIENZO Y FORMATO
            </span>
          </div>

          <div className="am-field-group">
            <div className="am-field-label-row">
              <span>Nombre del Proyecto</span>
            </div>
            <input
              type="text"
              className="am-select"
              value={settings.name}
              onChange={(e) => onUpdateSettings({ name: e.target.value })}
            />
          </div>

          <div className="am-field-group">
            <div className="am-field-label-row">
              <span>Relación de Aspecto</span>
            </div>
            <select
              className="am-select"
              value={currentAspectValue}
              onChange={(e) => {
                const [w, h] = e.target.value.split('x').map(Number);
                if (w && h) onUpdateSettings({ width: w, height: h });
              }}
            >
              {ASPECT_PRESETS.map((p) => (
                <option key={p.label} value={`${p.width}x${p.height}`}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div className="am-field-group">
            <div className="am-field-label-row">
              <span>Color de Fondo</span>
              <span className="am-field-value-badge">{settings.backgroundColor}</span>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                type="color"
                value={settings.backgroundColor}
                onChange={(e) => onUpdateSettings({ backgroundColor: e.target.value })}
                style={{ width: 34, height: 28, border: 'none', background: 'transparent', cursor: 'pointer' }}
              />
              <input
                type="text"
                className="am-select"
                value={settings.backgroundColor}
                onChange={(e) => onUpdateSettings({ backgroundColor: e.target.value })}
              />
            </div>
          </div>
        </div>

        {/* Tiempo y FPS */}
        <div className="am-inspector-section">
          <div className="am-section-header">
            <span className="am-section-title">
              <Clock size={12} /> DURACIÓN Y FPS
            </span>
          </div>

          <div className="am-field-group">
            <div className="am-field-label-row">
              <span>Duración Total</span>
              <span className="am-field-value-badge">{settings.duration.toFixed(1)}s</span>
            </div>
            <input
              type="range"
              min="3"
              max="30"
              step="0.5"
              className="am-slider"
              value={settings.duration}
              onChange={(e) => onUpdateSettings({ duration: parseFloat(e.target.value) })}
            />
          </div>

          <div className="am-field-group">
            <div className="am-field-label-row">
              <span>Fotogramas por Segundo (FPS)</span>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              {[24, 30, 60].map((fps) => (
                <button
                  key={fps}
                  type="button"
                  className={settings.fps === fps ? 'am-btn-primary' : 'am-tool-btn'}
                  style={{ flex: 1, justifyContent: 'center', height: 28, fontSize: 11 }}
                  onClick={() => onUpdateSettings({ fps })}
                >
                  {fps} FPS
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Cámara 2D Global */}
        <div className="am-inspector-section">
          <div className="am-section-header">
            <span className="am-section-title">
              <Camera size={12} /> CÁMARA 2D VIRTUAL
            </span>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={camera.enabled}
                onChange={(e) => onUpdateCamera({ ...camera, enabled: e.target.checked })}
              />
              Activa
            </label>
          </div>

          {camera.enabled && (
            <>
              <div className="am-field-group">
                <div className="am-field-label-row">
                  <span>Zoom Inicial</span>
                  <span className="am-field-value-badge">{camera.zoomStart.toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min="0.8"
                  max="1.5"
                  step="0.01"
                  className="am-slider"
                  value={camera.zoomStart}
                  onChange={(e) => onUpdateCamera({ ...camera, zoomStart: parseFloat(e.target.value) })}
                />
              </div>

              <div className="am-field-group">
                <div className="am-field-label-row">
                  <span>Zoom Final</span>
                  <span className="am-field-value-badge">{camera.zoomEnd.toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min="0.8"
                  max="1.6"
                  step="0.01"
                  className="am-slider"
                  value={camera.zoomEnd}
                  onChange={(e) => onUpdateCamera({ ...camera, zoomEnd: parseFloat(e.target.value) })}
                />
              </div>

              <div className="am-field-group">
                <div className="am-field-label-row">
                  <span>Paneo Horizontal (X)</span>
                  <span className="am-field-value-badge">{camera.panX}px</span>
                </div>
                <input
                  type="range"
                  min="-180"
                  max="180"
                  step="5"
                  className="am-slider"
                  value={camera.panX}
                  onChange={(e) => onUpdateCamera({ ...camera, panX: parseFloat(e.target.value) })}
                />
              </div>

              <div className="am-field-group">
                <div className="am-field-label-row">
                  <span>Paneo Vertical (Y)</span>
                  <span className="am-field-value-badge">{camera.panY}px</span>
                </div>
                <input
                  type="range"
                  min="-240"
                  max="240"
                  step="5"
                  className="am-slider"
                  value={camera.panY}
                  onChange={(e) => onUpdateCamera({ ...camera, panY: parseFloat(e.target.value) })}
                />
              </div>

              <div className="am-field-group">
                <div className="am-field-label-row">
                  <span>Vibración / Hand-held Shake</span>
                  <span className="am-field-value-badge">{Math.round(camera.shakeIntensity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  className="am-slider"
                  value={camera.shakeIntensity}
                  onChange={(e) => onUpdateCamera({ ...camera, shakeIntensity: parseFloat(e.target.value) })}
                />
              </div>
            </>
          )}
        </div>

        {/* Acciones en Lote */}
        <div className="am-inspector-section">
          <div className="am-section-header">
            <span className="am-section-title">ACCIONES GLOBALES</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button
              type="button"
              className="am-tool-btn"
              style={{ justifyContent: 'center', height: 32, gap: 6, fontSize: 11 }}
              onClick={onClearAllOutAnimations}
            >
              <Ban size={13} /> Quitar animaciones de salida en todas las capas
            </button>
            <button
              type="button"
              className="am-tool-btn"
              style={{ justifyContent: 'center', height: 32, gap: 6, fontSize: 11, color: '#f87171' }}
              onClick={onResetProject}
            >
              <RotateCcw size={13} /> Nuevo proyecto vacío
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
