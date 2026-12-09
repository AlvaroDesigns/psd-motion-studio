import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import type { CameraConfig, MasterSceneSettings, SceneProject, SceneLayer, AIProposal, TextLayerConfig } from './types/scene';
import { createEmptyProject, createMoventBrandProject, SAMPLE_PROJECTS_LIST } from './utils/sampleProjects';
import { MOTION_TEMPLATES } from './templates';
import { parsePsdFile } from './utils/psdParser';
import { renderTextLayerCanvas } from './engine/motionEngine';
import {
  loadAudioFile,
  loadImageFileAsLayer,
  loadProjectFromIndexedDB,
  saveProjectToIndexedDB,
} from './utils/projectStorage';
import { StudioViewport } from './components/StudioViewport';
import { Timeline } from './components/Timeline';
import { LayerInspector } from './components/LayerInspector';
import { ProjectSettingsPane } from './components/ProjectSettingsPane';
import { AIDirectorModal } from './components/AIDirectorModal';
import { ExportModal } from './components/ExportModal';
import { TemplatesModal } from './components/TemplatesModal';
import { CustomDropdown } from './components/CustomDropdown';
import './styles/studio.css';
import logoImg from './assets/logo-white.png';
import {
  Upload,
  Sparkles,
  Layers,
  Check,
  Lock,
  Unlock,
  Sliders,
  Film,
  Music,
  FolderTree,
  FolderOpen,
  Share2,
  Play,
  Undo2,
  Redo2,
  Copy,
  Trash2,
  ArrowUp,
  ArrowDown,
  ImagePlus,
  Type,
  Volume2,
} from 'lucide-react';

const NEON_TEMPLATE_IDS = [
  'neon_cyber_glow',
  'neon_acid_toxic',
  'neon_nightclub_vip',
];

const FESTIVAL_TEMPLATE_IDS = [
  'festival_rave',
  'techno_warehouse',
  'bass_drop_strobe',
  'mainstage_pyro',
  'psytrance_dimension',
  'urban_trap_distortion',
  'sunset_ibiza_melodic',
  'dynamic_hype',
  'cyberpunk_glitch',
  'poster_reveal',
];

export function App() {
  const [project, setProject] = useState<SceneProject>(() => createEmptyProject());
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [isAIModalOpen, setIsAIModalOpen] = useState<boolean>(false);
  const [isTemplatesModalOpen, setIsTemplatesModalOpen] = useState<boolean>(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState<boolean>(false);
  const [exportRequestId, setExportRequestId] = useState(0);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [leftTab, setLeftTab] = useState<'layers' | 'media' | 'audio'>('layers');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [activePane, setActivePane] = useState<'project' | 'inspector'>('inspector');
  const [loopEnabled, setLoopEnabled] = useState<boolean>(true);
  const [canUndo, setCanUndo] = useState<boolean>(false);
  const [canRedo, setCanRedo] = useState<boolean>(false);

  const pastRef = useRef<SceneProject[]>([]);
  const futureRef = useRef<SceneProject[]>([]);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const isRestoredRef = useRef<boolean>(false);

  const commitProject = useCallback((updater: SceneProject | ((prev: SceneProject) => SceneProject), recordHistory = true) => {
    setProject((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      if (recordHistory) {
        pastRef.current = [...pastRef.current.slice(-29), prev];
        futureRef.current = [];
        setCanUndo(true);
        setCanRedo(false);
      }
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    if (pastRef.current.length === 0) return;
    setProject((curr) => {
      const previous = pastRef.current[pastRef.current.length - 1];
      pastRef.current = pastRef.current.slice(0, -1);
      futureRef.current = [curr, ...futureRef.current.slice(0, 29)];
      setCanUndo(pastRef.current.length > 0);
      setCanRedo(true);
      return previous;
    });
  }, []);

  const handleRedo = useCallback(() => {
    if (futureRef.current.length === 0) return;
    setProject((curr) => {
      const next = futureRef.current[0];
      futureRef.current = futureRef.current.slice(1);
      pastRef.current = [...pastRef.current.slice(-29), curr];
      setCanUndo(true);
      setCanRedo(futureRef.current.length > 0);
      return next;
    });
  }, []);

  const templateDropdownGroups = useMemo(
    () => [
      {
        label: '🌴 MOTION FLYERS (MotionDesignArt)',
        items: MOTION_TEMPLATES.filter((t) => t.category === 'motion_flyers').map((t) => ({
          value: t.id,
          label: t.name,
        })),
      },
      {
        label: '💡 EFECTO NEÓN & CYBER GLOW',
        items: MOTION_TEMPLATES.filter((t) => NEON_TEMPLATE_IDS.includes(t.id)).map((t) => ({
          value: t.id,
          label: t.name,
        })),
      },
      {
        label: '🎞️ DIAPOSITIVAS (MULTI-ESCENA)',
        items: MOTION_TEMPLATES.filter((t) => t.id === 'two_slides_neon_flyer').map((t) => ({
          value: t.id,
          label: t.name,
        })),
      },
      {
        label: '⚡ ENERGÍA, FESTIVALES & RAVE (10 Estilos)',
        items: MOTION_TEMPLATES.filter((t) => FESTIVAL_TEMPLATE_IDS.includes(t.id)).map((t) => ({
          value: t.id,
          label: t.name,
        })),
      },
      {
        label: '🌊 MOVIMIENTOS SUAVES & CINE (8 Estilos)',
        items: MOTION_TEMPLATES.filter(
          (t) =>
            t.id !== 'two_slides_neon_flyer' &&
            t.category !== 'motion_flyers' &&
            !NEON_TEMPLATE_IDS.includes(t.id) &&
            !FESTIVAL_TEMPLATE_IDS.includes(t.id)
        ).map((t) => ({
          value: t.id,
          label: t.name,
        })),
      },
    ],
    []
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number | null>(null);

  // Restore autosaved project from IndexedDB on mount
  useEffect(() => {
    loadProjectFromIndexedDB().then((saved) => {
      isRestoredRef.current = true;
      if (saved && saved.layers.length > 0) {
        setProject(saved);
        setSelectedLayerId(saved.layers[0]?.id || null);
      }
    });
  }, []);

  // Debounced autosave to IndexedDB
  useEffect(() => {
    if (!isRestoredRef.current) return;
    const timer = window.setTimeout(() => {
      saveProjectToIndexedDB(project).catch(() => {});
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [project]);

  // Global keyboard shortcuts (Space, Cmd+Z, Cmd+Shift+Z)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  // Sync audio element with playhead
  useEffect(() => {
    const el = audioElRef.current;
    if (!el || !project.audio) return;
    el.volume = project.audio.volume;
    if (isPlaying) {
      const targetTime = Math.max(0, currentTime - project.audio.startOffset);
      if (Math.abs(el.currentTime - targetTime) > 0.25) {
        el.currentTime = targetTime;
      }
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, [isPlaying, project.audio, currentTime]);

  // Playhead Clock Engine (RAF)
  useEffect(() => {
    if (!isPlaying) {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      lastTimeRef.current = null;
      return;
    }

    const tick = (now: number) => {
      if (lastTimeRef.current !== null) {
        const delta = (now - lastTimeRef.current) / 1000;
        setCurrentTime((prev) => {
          const next = prev + delta;
          if (next >= project.settings.duration) {
            if (loopEnabled) return 0;
            setIsPlaying(false);
            return project.settings.duration;
          }
          return next;
        });
      }
      lastTimeRef.current = now;
      animFrameRef.current = requestAnimationFrame(tick);
    };

    animFrameRef.current = requestAnimationFrame(tick);
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [isPlaying, project.settings.duration, loopEnabled]);

  const handleUpdateLayer = useCallback((updatedLayer: SceneLayer, recordHistory = true) => {
    commitProject(
      (prev) => ({
        ...prev,
        layers: prev.layers.map((l) => (l.id === updatedLayer.id ? updatedLayer : l)),
      }),
      recordHistory
    );
  }, [commitProject]);

  const handleMoveLayer = (layerId: string, direction: 'up' | 'down') => {
    commitProject((prev) => {
      const idx = prev.layers.findIndex((l) => l.id === layerId);
      if (idx === -1) return prev;
      const targetIdx = direction === 'up' ? idx + 1 : idx - 1;
      if (targetIdx < 0 || targetIdx >= prev.layers.length) return prev;
      const copy = [...prev.layers];
      const [item] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, item);
      return { ...prev, layers: copy };
    });
  };

  const handleDuplicateLayer = (layer: SceneLayer) => {
    const clone: SceneLayer = {
      ...layer,
      id: `layer_copy_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: `${layer.name} (copia)`,
      x: layer.x + 24,
      y: layer.y + 24,
      locked: false,
    };
    commitProject((prev) => ({
      ...prev,
      layers: [...prev.layers, clone],
    }));
    setSelectedLayerId(clone.id);
  };

  const handleDeleteLayer = (layerId: string) => {
    commitProject((prev) => ({
      ...prev,
      layers: prev.layers.filter((l) => l.id !== layerId),
    }));
    if (selectedLayerId === layerId) setSelectedLayerId(null);
  };

  const handleAddTextLayer = (x?: number, y?: number) => {
    const textCfg: TextLayerConfig = {
      text: 'NUEVO TÍTULO',
      fontFamily: '"Outfit", sans-serif',
      fontSize: 84,
      fontWeight: '800',
      color: '#ffffff',
      align: 'center',
    };
    const canvas = renderTextLayerCanvas(textCfg);
    const layer: SceneLayer = {
      id: `text_${Date.now()}`,
      name: 'Texto',
      role: 'title',
      x: x !== undefined ? Math.round(x - canvas.width / 2) : Math.round((project.settings.width - canvas.width) / 2),
      y: y !== undefined ? Math.round(y - canvas.height / 2) : Math.round((project.settings.height - canvas.height) / 2),
      width: canvas.width,
      height: canvas.height,
      rotation: 0,
      opacity: 1,
      blendMode: 'source-over',
      visible: true,
      locked: false,
      textConfig: textCfg,
      canvas,
      inAnimation: { type: 'smoothSlideUp', start: 0.2, duration: 0.9, easing: 'easeOutExpo' },
      loopAnimation: { type: 'none', start: 1.1, duration: Math.max(1, project.settings.duration - 1.1), intensity: 0.6, speed: 0.8 },
      outAnimation: { type: 'none', start: project.settings.duration - 0.8, duration: 0.8, easing: 'easeInOutSine' },
      effects: [],
    };
    commitProject((prev) => ({ ...prev, layers: [...prev.layers, layer] }));
    setSelectedLayerId(layer.id);
    setActivePane('inspector');
  };

  const handleDropFile = async (file: File) => {
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.psd')) {
      try {
        setIsUploading(true);
        const parsedProject = await parsePsdFile(file);
        commitProject(parsedProject);
        setSelectedLayerId(parsedProject.layers[0]?.id || null);
        setCurrentTime(0);
        setIsPlaying(true);
      } catch (err) {
        console.error('Error parsing PSD:', err);
        alert('Error al procesar el archivo PSD.');
      } finally {
        setIsUploading(false);
      }
    } else if (/\.(png|jpe?g|webp|svg)$/i.test(lower)) {
      try {
        const newLayer = await loadImageFileAsLayer(file, project.settings.width, project.settings.height);
        commitProject((prev) => ({ ...prev, layers: [...prev.layers, newLayer] }));
        setSelectedLayerId(newLayer.id);
      } catch (err) {
        console.error('Error loading image:', err);
        alert('No se pudo cargar la imagen.');
      }
    }
  };

  const handleMediaUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await handleDropFile(file);
    if (mediaInputRef.current) mediaInputRef.current.value = '';
  };

  const handleAudioUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const track = await loadAudioFile(file);
      commitProject((prev) => ({ ...prev, audio: track }));
    } catch (err) {
      console.error('Error loading audio:', err);
      alert('No se pudo decodificar el archivo de audio.');
    } finally {
      if (audioInputRef.current) audioInputRef.current.value = '';
    }
  };

  const handleUpdateSettings = (patch: Partial<MasterSceneSettings>) => {
    commitProject((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  };

  const handleUpdateCamera = (camera: CameraConfig) => {
    commitProject((prev) => ({ ...prev, camera }));
  };

  const handleClearAllOutAnimations = () => {
    commitProject((prev) => ({
      ...prev,
      layers: prev.layers.map((l) => ({
        ...l,
        outAnimation: { ...l.outAnimation, type: 'none' },
      })),
    }));
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) await handleDropFile(file);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setIsUploading(true);
      const parsedProject = await parsePsdFile(file);
      setProject(parsedProject);
      setSelectedLayerId(parsedProject.layers[0]?.id || null);
      setCurrentTime(0);
      setIsPlaying(true);
    } catch (err) {
      console.error('Error parsing PSD:', err);
      alert('Error al procesar el archivo PSD.');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Apply Animation Template to loaded layers
  const handleApplyTemplate = (templateId: string) => {
    if (!templateId) return;
    setSelectedTemplateId(templateId);
    const template = MOTION_TEMPLATES.find((t) => t.id === templateId);
    if (!template) return;

    setProject((prev) => {
      const baseLayers = prev.layers.length > 0 ? prev.layers : createMoventBrandProject().layers;
      const isNeonTemplate = template.category === 'neon' || template.id.startsWith('neon_');
      const cleanBase = isNeonTemplate
        ? baseLayers
        : baseLayers.map((l) => ({
            ...l,
            effects: l.effects.filter((e) => e.type !== 'glowNeon'),
          }));
      return {
        ...prev,
        layers: template.apply(cleanBase, prev.settings.duration),
      };
    });

    setCurrentTime(0);
    setIsPlaying(true);
  };

  // Preview Button Handler (Rewinds to 0 and plays)
  const handleTriggerPreview = () => {
    setCurrentTime(0);
    setIsPlaying(true);
  };

  const handleLoadDemoProject = (demoId: string) => {
    const demo = SAMPLE_PROJECTS_LIST.find((dp) => dp.id === demoId);
    if (!demo) return;
    const newProj = demo.create();
    setProject(newProj);
    setSelectedLayerId(newProj.layers[0]?.id || null);
    setCurrentTime(0);
    setIsPlaying(true);
  };

  const handleApplyAIProposal = (proposal: AIProposal) => {
    setProject((prev) => {
      const updatedLayers = prev.layers.map((layer) => {
        const cfg = proposal.layerConfigs[layer.role] || proposal.layerConfigs['hero'];
        if (!cfg) return layer;

        return {
          ...layer,
          inAnimation: { ...cfg.inAnimation },
          loopAnimation: { ...cfg.loopAnimation },
          outAnimation: { ...cfg.outAnimation },
          effects: cfg.effects ? [...cfg.effects] : layer.effects,
        };
      });

      return {
        ...prev,
        layers: updatedLayers,
      };
    });
    setCurrentTime(0);
    setIsPlaying(true);
  };

  const handleApplyCustomMix = (mixMap: Record<string, string>) => {
    import('./utils/sampleProjects').then(({ getAIProposals }) => {
      const allProposals = getAIProposals();
      setProject((prev) => {
        const updatedLayers = prev.layers.map((layer) => {
          const propId = mixMap[layer.id];
          const targetProp = allProposals.find((p) => p.id === propId) || allProposals[0];
          const cfg = targetProp.layerConfigs[layer.role] || targetProp.layerConfigs['hero'];
          if (!cfg) return layer;

          return {
            ...layer,
            inAnimation: { ...cfg.inAnimation },
            loopAnimation: { ...cfg.loopAnimation },
            outAnimation: { ...cfg.outAnimation },
            effects: cfg.effects ? [...cfg.effects] : layer.effects,
          };
        });

        return {
          ...prev,
          layers: updatedLayers,
        };
      });
      setCurrentTime(0);
      setIsPlaying(true);
    });
  };

  const selectedLayer = project.layers.find((l) => l.id === selectedLayerId) || null;

  return (
    <div className="motion-app" onDragOver={handleDragOver} onDrop={handleDrop}>
      {/* Hidden Media & Audio File Inputs */}
      <input
        type="file"
        ref={mediaInputRef}
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        style={{ display: 'none' }}
        onChange={handleMediaUpload}
      />
      <input
        type="file"
        ref={audioInputRef}
        accept="audio/*"
        style={{ display: 'none' }}
        onChange={handleAudioUpload}
      />
      {project.audio && (
        <audio ref={audioElRef} src={project.audio.dataUrl} preload="auto" style={{ display: 'none' }} />
      )}
      <input
        type="file"
        ref={fileInputRef}
        accept=".psd"
        style={{ display: 'none' }}
        onChange={handleFileUpload}
      />

      {/* TOP TOOLBAR - Apple Motion Style */}
      <header className="am-topbar">
        {/* Left: Brand Logo (NO BORDER) & Segmented View Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div className="am-brand" title="Movent Motion">
            <div className="am-brand-logo">
              <img src={logoImg} alt="Movent" />
            </div>
          </div>

          <div className="am-segmented-group">
            <button
              className={`am-tool-btn ${activePane === 'project' ? 'active' : ''}`}
              onClick={() => setActivePane('project')}
            >
              <FolderTree size={12} /> Project Pane
            </button>
            <button
              className={`am-tool-btn ${activePane === 'inspector' ? 'active' : ''}`}
              onClick={() => setActivePane('inspector')}
            >
              <Sliders size={12} /> Inspector
            </button>
          </div>

          <button
            className="am-tool-btn"
            style={{ background: '#262833', border: '1px solid #363845' }}
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
          >
            <Upload size={12} color="#94a3b8" />
            {isUploading ? 'Importando...' : 'Import PSD'}
          </button>

          <div className="am-segmented-group">
            <button
              className="am-tool-btn"
              onClick={handleUndo}
              disabled={!canUndo}
              title="Deshacer (Cmd+Z)"
              style={{ opacity: canUndo ? 1 : 0.35 }}
            >
              <Undo2 size={13} />
            </button>
            <button
              className="am-tool-btn"
              onClick={handleRedo}
              disabled={!canRedo}
              title="Rehacer (Cmd+Shift+Z)"
              style={{ opacity: canRedo ? 1 : 0.35 }}
            >
              <Redo2 size={13} />
            </button>
          </div>
        </div>

        {/* Center: Animation Templates & Behaviors */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {/* BOTÓN GALERÍA VISUAL DE PLANTILLAS */}
          <button
            className="am-btn-ai"
            style={{
              background: 'linear-gradient(90deg, rgba(0, 212, 255, 0.22), rgba(255, 107, 0, 0.22))',
              border: '1px solid rgba(0, 212, 255, 0.45)',
              color: '#fff',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '0 12px',
              height: 28,
              fontSize: 11,
              fontWeight: 800,
            }}
            onClick={() => setIsTemplatesModalOpen(true)}
            title="Abrir Biblioteca Visual de Plantillas (MotionDesignArt)"
          >
            <Sparkles size={13} color="#00d4ff" /> Plantillas
          </button>

          {/* PLANTILLAS DE ANIMACIÓN CUSTOM DROPDOWN */}
          <CustomDropdown
            id="am-template-select"
            value={selectedTemplateId}
            placeholder="Seleccionar Estilo..."
            groups={templateDropdownGroups}
            onChange={(val) => handleApplyTemplate(val)}
            width={260}
          />

          {/* BOTÓN DEMO ÚNICO */}
          <button
            className="am-tool-btn"
            onClick={() => handleLoadDemoProject('movent_brand')}
            title="Cargar Proyecto Demo (Movent Brand)"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '0 10px',
              height: 28,
              fontSize: 11,
              borderRadius: 'var(--radius-pill)',
            }}
          >
            <FolderOpen size={13} /> Demo
          </button>

          <button className="am-btn-ai" onClick={() => setIsAIModalOpen(true)}>
            <Sparkles size={13} /> IA
          </button>
        </div>

        {/* Right: PREVIEW BUTTON & Share / Export */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {/* BOTON DE PREVIEW DESTACADO */}
          <button
            className="am-btn-preview"
            onClick={handleTriggerPreview}
            title="Iniciar Vista Previa desde el segundo 0"
          >
            <Play size={13} fill="#fff" /> Preview
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--am-text-dim)' }}>
            <span>{project.settings.width}×{project.settings.height}</span>
            <span>• {project.settings.duration.toFixed(1)}s</span>
          </div>

          <button
            className="am-btn-primary"
            onClick={() => {
              setExportRequestId((requestId) => requestId + 1);
              setIsExportModalOpen(true);
            }}
          >
            <Share2 size={13} /> Export
          </button>
        </div>
      </header>

      {/* MAIN 3-PANE WORKSPACE */}
      <div className="am-workspace">
        {/* LEFT PANE: Layers / Media / Audio */}
        <aside className="am-pane-left">
          <div className="am-pane-tabs">
            <button
              className={`am-tab-item ${leftTab === 'layers' ? 'active' : ''}`}
              onClick={() => setLeftTab('layers')}
            >
              <Layers size={12} /> Layers
            </button>
            <button
              className={`am-tab-item ${leftTab === 'media' ? 'active' : ''}`}
              onClick={() => setLeftTab('media')}
            >
              <Film size={12} /> Media
            </button>
            <button
              className={`am-tab-item ${leftTab === 'audio' ? 'active' : ''}`}
              onClick={() => setLeftTab('audio')}
            >
              <Music size={12} /> Audio
            </button>
          </div>

          <div className="am-layers-container">
            {leftTab === 'layers' && (
              project.layers.length === 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '30px 16px', textAlign: 'center', height: '100%', color: 'var(--am-text-dim)' }}>
                  <Layers size={32} style={{ marginBottom: 12, opacity: 0.3 }} />
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--am-text)', marginBottom: 4 }}>
                    Sin capas cargadas
                  </div>
                  <p style={{ fontSize: 11, lineHeight: 1.4, marginBottom: 14 }}>
                    Importa un archivo PSD para extraer sus capas automáticamente.
                  </p>
                  <button
                    className="am-btn-primary"
                    style={{ fontSize: 11, padding: '6px 14px' }}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload size={12} /> Importar PSD
                  </button>
                </div>
              ) : (
                [...project.layers].reverse().map((layer, revIdx) => {
                  const isSelected = layer.id === selectedLayerId;
                  const isTop = revIdx === 0;
                  const isBottom = revIdx === project.layers.length - 1;
                  return (
                    <div
                      key={layer.id}
                      className={`am-layer-row ${isSelected ? 'selected' : ''}`}
                      onClick={() => setSelectedLayerId(layer.id)}
                    >
                      <div
                        className={`am-check-box ${layer.visible ? 'checked' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleUpdateLayer({ ...layer, visible: !layer.visible });
                        }}
                        title="Visibilidad de capa"
                      >
                        {layer.visible && <Check size={10} strokeWidth={3} />}
                      </div>

                      <div className="am-layer-icon">
                        {layer.canvas ? (
                          <canvas
                            ref={(node) => {
                              if (node && layer.canvas) {
                                node.width = 22;
                                node.height = 22;
                                const ctx = node.getContext('2d');
                                if (ctx) {
                                  ctx.clearRect(0, 0, 22, 22);
                                  ctx.drawImage(layer.canvas, 0, 0, 22, 22);
                                }
                              }
                            }}
                          />
                        ) : (
                          <Layers size={12} color="var(--am-text-dim)" />
                        )}
                      </div>

                      <div className="am-layer-title" title={layer.groupName ? `${layer.groupName}/${layer.name}` : layer.name}>
                        <span>{layer.name}</span>
                        {layer.groupName && (
                          <span style={{ display: 'block', fontSize: 9, color: 'var(--am-text-faint)' }}>
                            {layer.groupName}
                          </span>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 3 }} onClick={(e) => e.stopPropagation()}>
                        <button
                          className="am-tool-btn"
                          style={{ padding: 2, height: 18, opacity: isTop ? 0.2 : 0.7 }}
                          disabled={isTop}
                          onClick={() => handleMoveLayer(layer.id, 'up')}
                          title="Subir capa"
                        >
                          <ArrowUp size={10} />
                        </button>
                        <button
                          className="am-tool-btn"
                          style={{ padding: 2, height: 18, opacity: isBottom ? 0.2 : 0.7 }}
                          disabled={isBottom}
                          onClick={() => handleMoveLayer(layer.id, 'down')}
                          title="Bajar capa"
                        >
                          <ArrowDown size={10} />
                        </button>
                        <button
                          className="am-tool-btn"
                          style={{ padding: 2, height: 18, opacity: 0.7 }}
                          onClick={() => handleDuplicateLayer(layer)}
                          title="Duplicar capa"
                        >
                          <Copy size={10} />
                        </button>
                        <button
                          className="am-tool-btn"
                          style={{ padding: 2, height: 18, opacity: 0.7, color: '#f87171' }}
                          onClick={() => handleDeleteLayer(layer.id)}
                          title="Eliminar capa"
                        >
                          <Trash2 size={10} />
                        </button>
                        <div
                          style={{ cursor: 'pointer', opacity: layer.locked ? 1 : 0.4, marginLeft: 2 }}
                          onClick={() => handleUpdateLayer({ ...layer, locked: !layer.locked })}
                          title={layer.locked ? 'Bloqueada' : 'Desbloqueada'}
                        >
                          {layer.locked ? <Lock size={11} color="#f59e0b" /> : <Unlock size={11} />}
                        </div>
                      </div>
                    </div>
                  );
                })
              )
            )}

            {leftTab === 'media' && (
              <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontSize: 11, color: 'var(--am-text-dim)', lineHeight: 1.4 }}>
                  Añade imágenes PNG/JPG/WebP/SVG o capas de texto editables directamente sobre la composición.
                </div>
                <button
                  className="am-btn-primary"
                  style={{ justifyContent: 'center', height: 32, fontSize: 11 }}
                  onClick={() => mediaInputRef.current?.click()}
                >
                  <ImagePlus size={13} /> Importar Imagen (PNG / JPG / SVG)
                </button>
                <button
                  className="am-tool-btn"
                  style={{ justifyContent: 'center', height: 32, fontSize: 11, border: '1px solid var(--am-border)' }}
                  onClick={() => handleAddTextLayer()}
                >
                  <Type size={13} /> Añadir Capa de Texto
                </button>
              </div>
            )}

            {leftTab === 'audio' && (
              <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ fontSize: 11, color: 'var(--am-text-dim)', lineHeight: 1.4 }}>
                  Carga una pista de música (MP3, WAV, OGG) para sincronizar tu animación durante la vista previa.
                </div>
                <button
                  className="am-btn-primary"
                  style={{ justifyContent: 'center', height: 32, fontSize: 11 }}
                  onClick={() => audioInputRef.current?.click()}
                >
                  <Music size={13} /> {project.audio ? 'Cambiar Pista de Audio' : 'Cargar Audio (MP3 / WAV)'}
                </button>

                {project.audio && (
                  <div style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid var(--am-border)', borderRadius: 8, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 11, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {project.audio.name}
                      </span>
                      <span className="am-field-value-badge">{project.audio.duration.toFixed(1)}s</span>
                    </div>

                    {project.audio.peaks && (
                      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 1, height: 32, padding: '4px 0' }}>
                        {project.audio.peaks.map((pk, idx) => (
                          <div
                            key={idx}
                            style={{
                              flex: 1,
                              height: `${Math.max(12, Math.round(pk * 100))}%`,
                              background: 'var(--movent-bright)',
                              opacity: 0.75,
                              borderRadius: 1,
                            }}
                          />
                        ))}
                      </div>
                    )}

                    <div className="am-field-group">
                      <div className="am-field-label-row">
                        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <Volume2 size={11} /> Volumen
                        </span>
                        <span className="am-field-value-badge">{Math.round(project.audio.volume * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.05"
                        className="am-slider"
                        value={project.audio.volume}
                        onChange={(e) =>
                          commitProject((prev) => ({
                            ...prev,
                            audio: prev.audio ? { ...prev.audio, volume: parseFloat(e.target.value) } : null,
                          }))
                        }
                      />
                    </div>

                    <button
                      className="am-tool-btn"
                      style={{ justifyContent: 'center', height: 26, fontSize: 11, color: '#f87171' }}
                      onClick={() => commitProject((prev) => ({ ...prev, audio: null }))}
                    >
                      <Trash2 size={11} /> Quitar Audio
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>

        {/* CENTER PANE: Project Settings or Layer Inspector */}
        <aside className="am-pane-inspector">
          {activePane === 'project' ? (
            <ProjectSettingsPane
              project={project}
              onUpdateSettings={handleUpdateSettings}
              onUpdateCamera={handleUpdateCamera}
              onClearAllOutAnimations={handleClearAllOutAnimations}
              onResetProject={() => {
                commitProject(createEmptyProject());
                setSelectedLayerId(null);
                setCurrentTime(0);
                setIsPlaying(false);
              }}
            />
          ) : (
            <LayerInspector
              layer={selectedLayer}
              onUpdateLayer={handleUpdateLayer}
              totalDuration={project.settings.duration}
            />
          )}
        </aside>

        {/* RIGHT PANE: Canvas Stage & Sub-Canvas Transport Bar */}
        <main className="am-pane-canvas">
          <StudioViewport
            project={project}
            currentTime={currentTime}
            isPlaying={isPlaying}
            loopEnabled={loopEnabled}
            onToggleLoop={() => setLoopEnabled((l) => !l)}
            onTogglePlay={() => setIsPlaying(!isPlaying)}
            onRewind={() => setCurrentTime(0)}
            onSeek={(t) => setCurrentTime(t)}
            selectedLayerId={selectedLayerId}
            onSelectLayer={(id) => setSelectedLayerId(id)}
            onUpdateLayer={handleUpdateLayer}
            onAddTextLayer={handleAddTextLayer}
            onDropFile={handleDropFile}
          />
        </main>
      </div>

      {/* BOTTOM PANE: Apple Motion Timeline with Functional Keyframes View */}
      <Timeline
        project={project}
        currentTime={currentTime}
        duration={project.settings.duration}
        selectedLayerId={selectedLayerId}
        onSelectLayer={(id) => setSelectedLayerId(id)}
        onSeek={(t) => setCurrentTime(t)}
        onUpdateLayer={handleUpdateLayer}
      />

      {/* AI Creative Behaviors Modal */}
      <AIDirectorModal
        isOpen={isAIModalOpen}
        onClose={() => setIsAIModalOpen(false)}
        project={project}
        onApplyProposal={handleApplyAIProposal}
        onApplyCustomMix={handleApplyCustomMix}
      />

      {/* Templates Gallery Modal (MotionDesignArt Collection) */}
      <TemplatesModal
        isOpen={isTemplatesModalOpen}
        onClose={() => setIsTemplatesModalOpen(false)}
        project={project}
        onApplyTemplate={handleApplyTemplate}
        onLoadDemoProject={handleLoadDemoProject}
      />

      {/* Video & JSON Export Modal (Fixed UI) */}
      <ExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        project={project}
        renderRequestId={exportRequestId}
      />
    </div>
  );
}

export default App;
