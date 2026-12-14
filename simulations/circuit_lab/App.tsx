import React, { useState, useEffect, useCallback, useMemo, useRef, Suspense } from 'react';
import { Toolbar } from './components/Toolbar';
import { PropertiesPanel } from './components/PropertiesPanel';
import { CircuitCanvas } from './components/CircuitCanvas';
import { Oscilloscope } from './components/Oscilloscope';
import { ClearConfirmModal, HelpModal, SettingsModal, ToastBanner, ToastMessage } from './components/AppModals';
import {
  Component,
  Connection,
  Port,
  ComponentType,
  ViewMode,
  GlobalSettings,
  View3DSettings,
  SimulationResult,
  ComponentRms,
  WaveformSample,
} from './types';
import {
  INITIAL_BATTERY_VOLTAGE,
  INITIAL_RESISTANCE,
  INITIAL_BULB_RESISTANCE,
  INITIAL_CAPACITANCE,
  INITIAL_INDUCTANCE,
  INITIAL_AC_FREQUENCY,
  INITIAL_AC_AMPLITUDE,
  INITIAL_AC_BIAS,
  INITIAL_CONNECTOR_PORTS,
  DEFAULT_AMMETER_RANGE,
  DEFAULT_VOLTMETER_RANGE,
  INITIAL_GROUND_BIAS,
  GRID_SIZE,
  DEFAULT_SETTINGS,
  MAX_HISTORY_LENGTH,
} from './constants';
import { solveCircuit, createTransientState, hasDynamicComponents, TransientState } from './utils/solver';
import { Play, Square, RotateCcw, Box, CircuitBoard, Settings, Download, Upload, HelpCircle, MoreVertical } from 'lucide-react';

export type { View3DSettings };

// Lazy load 3D visualizer to optimize initial bundle parsing and memory footprint
const Circuit3D = React.lazy(() => import('./components/Circuit3D').then((m) => ({ default: m.Circuit3D })));

const generateId = () => Math.random().toString(36).slice(2, 11);

interface HistoryState {
  components: Component[];
  connections: Connection[];
}

const EMPTY_SIMULATION: SimulationResult = {
  nodeVoltages: {},
  componentCurrents: {},
  connectionCurrents: {},
  componentRms: {},
};

const App: React.FC = () => {
  const [components, setComponents] = useState<Component[]>([]);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeTool, setActiveTool] = useState<ComponentType | 'select' | 'scissors'>('select');
  const [isSimulating, setIsSimulating] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>('2d');
  const [settings, setSettings] = useState<GlobalSettings>(DEFAULT_SETTINGS);
  const [showSettings, setShowSettings] = useState(false);
  const [showHelp, setShowHelp] = useState(true);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [showPropertiesPanel, setShowPropertiesPanel] = useState(true);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [view3DSettings, setView3DSettings] = useState<View3DSettings>({
    showPotentials: false,
    showCurrents: true,
    showValues: false,
  });

  const [history, setHistory] = useState<HistoryState[]>([{ components: [], connections: [] }]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const historyIndexRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importMode, setImportMode] = useState<'overwrite' | 'append'>('overwrite');

  // Mini oscilloscope & transient simulation states
  const [showOscilloscope, setShowOscilloscope] = useState(false);
  const [pinnedScopeId, setPinnedScopeId] = useState<string | null>(null);
  const hasAutoOpenedScopeRef = useRef(false);
  const transientStateRef = useRef<TransientState>(createTransientState());
  const waveformSamplesRef = useRef<Record<string, WaveformSample[]>>({});

  const [simulationResults, setSimulationResults] = useState<SimulationResult>(EMPTY_SIMULATION);

  const showToast = useCallback((message: string, type: ToastMessage['type'] = 'info') => {
    setToast({ message, type });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const saveToHistory = useCallback((newComponents: Component[], newConnections: Connection[]) => {
    setHistory((prev) => {
      const sliced = prev.slice(0, historyIndexRef.current + 1);
      const appended = [...sliced, { components: newComponents, connections: newConnections }];
      const trimmed =
        appended.length > MAX_HISTORY_LENGTH
          ? appended.slice(appended.length - MAX_HISTORY_LENGTH)
          : appended;
      const nextIdx = trimmed.length - 1;
      historyIndexRef.current = nextIdx;
      setHistoryIndex(nextIdx);
      return trimmed;
    });
  }, []);

  const undo = useCallback(() => {
    if (historyIndexRef.current > 0) {
      const prevIdx = historyIndexRef.current - 1;
      const prevState = history[prevIdx];
      if (!prevState) return;
      historyIndexRef.current = prevIdx;
      setHistoryIndex(prevIdx);
      setComponents(prevState.components);
      setConnections(prevState.connections);
      setSelectedIds([]);
    }
  }, [history]);

  // Auto-deselect when switching to Wire or Scissors tool
  useEffect(() => {
    if (activeTool === 'wire' || activeTool === 'scissors') {
      setSelectedIds([]);
    }
  }, [activeTool]);

  const getPorts = useCallback((c: Component): Port[] => {
    const cx = 40;
    const cy = 0;
    const rad = (c.rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    const rotatePoint = (x: number, y: number) => ({
      offsetX: (x - cx) * cos - (y - cy) * sin + cx,
      offsetY: (x - cx) * sin + (y - cy) * cos + cy,
    });

    if (c.type === 'connector') {
      const count = c.properties.portsCount || INITIAL_CONNECTOR_PORTS;
      const ports: Port[] = [];
      for (let i = 0; i < count; i++) {
        const p = rotatePoint(i * 40, 0);
        ports.push({
          id: `${c.id}_p${i}`,
          componentId: c.id,
          offsetX: p.offsetX,
          offsetY: p.offsetY,
        });
      }
      return ports;
    }

    if (c.type === 'ground') {
      const p = rotatePoint(40, 0);
      return [{ id: `${c.id}_p1`, componentId: c.id, offsetX: p.offsetX, offsetY: p.offsetY }];
    }

    const p1 = rotatePoint(0, 0);
    const p2 = rotatePoint(80, 0);
    return [
      { id: `${c.id}_p1`, componentId: c.id, offsetX: p1.offsetX, offsetY: p1.offsetY },
      { id: `${c.id}_p2`, componentId: c.id, offsetX: p2.offsetX, offsetY: p2.offsetY },
    ];
  }, []);

  // Keep latest refs so transient rAF loop and callbacks do not restart on component drag
  const componentsRef = useRef(components);
  const connectionsRef = useRef(connections);
  const settingsRef = useRef(settings);
  useEffect(() => {
    componentsRef.current = components;
  }, [components]);
  useEffect(() => {
    connectionsRef.current = connections;
  }, [connections]);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const hasDynamic = useMemo(() => hasDynamicComponents(components), [components]);

  // Compute rolling RMS values from buffered waveform samples
  const computeRmsMap = useCallback(
    (
      comps: Component[],
      nodeVoltages: Record<string, number>,
      componentCurrents: Record<string, number>
    ): Record<string, ComponentRms> => {
      const rmsMap: Record<string, ComponentRms> = {};
      let refFreq = 0;
      for (let i = 0; i < comps.length; i++) {
        if (comps[i].type === 'ac_source') {
          const f = comps[i].properties.frequency ?? INITIAL_AC_FREQUENCY;
          if (f > 0 && (refFreq === 0 || f < refFreq)) refFreq = f;
        }
      }
      const targetWindowSec = refFreq > 0 ? 1 / refFreq : 0;

      for (let i = 0; i < comps.length; i++) {
        const comp = comps[i];
        if (comp.type === 'connector' || comp.type === 'ground') continue;
        const samples = waveformSamplesRef.current[comp.id];

        if (samples && samples.length >= 2) {
          const latestT = samples[samples.length - 1].t;
          let startIdx = 0;
          if (targetWindowSec > 0) {
            const cutoff = latestT - targetWindowSec;
            for (let k = samples.length - 1; k >= 0; k--) {
              if (samples[k].t <= cutoff) {
                startIdx = k;
                break;
              }
            }
          } else {
            startIdx = Math.max(0, samples.length - 120);
          }

          let sumV2 = 0;
          let sumI2 = 0;
          let count = 0;
          for (let k = startIdx; k < samples.length; k++) {
            const s = samples[k];
            sumV2 += s.v * s.v;
            sumI2 += s.i * s.i;
            count++;
          }
          if (count > 0) {
            rmsMap[comp.id] = {
              vRms: Math.sqrt(sumV2 / count),
              iRms: Math.sqrt(sumI2 / count),
            };
            continue;
          }
        }

        const v1 = nodeVoltages[`${comp.id}_p1`] || 0;
        const v2 = nodeVoltages[`${comp.id}_p2`] || 0;
        rmsMap[comp.id] = {
          vRms: Math.abs(v1 - v2),
          iRms: Math.abs(componentCurrents[comp.id] || 0),
        };
      }

      return rmsMap;
    },
    []
  );

  const resetTransient = useCallback(() => {
    transientStateRef.current = createTransientState();
    waveformSamplesRef.current = {};
    if (!isSimulating) {
      setSimulationResults(EMPTY_SIMULATION);
    } else {
      const res = solveCircuit(
        componentsRef.current,
        connectionsRef.current,
        getPorts,
        settingsRef.current,
        transientStateRef.current,
        0
      );
      const rmsMap = computeRmsMap(componentsRef.current, res.nodeVoltages, res.componentCurrents);
      setSimulationResults({ ...res, componentRms: rmsMap });
    }
  }, [isSimulating, getPorts, computeRmsMap]);

  // Memoize topology key so pure-DC circuits avoid re-running the solver on (x, y) drag or visual-only settings
  const circuitTopologyKey = useMemo(() => {
    if (!isSimulating) return '';
    const compsKey = components
      .map(
        (c) =>
          `${c.id}:${c.type}:${c.rotation}:${c.properties.voltage}:${c.properties.resistance}:${c.properties.capacitance}:${c.properties.inductance}:${c.properties.frequency}:${c.properties.amplitude}:${c.properties.isOn}:${c.properties.portsCount}:${c.properties.bias}:${c.properties.ammeterRange}:${c.properties.voltmeterRange}`
      )
      .join('|');
    const connsKey = connections.map((cn) => `${cn.id}:${cn.sourceId}:${cn.targetId}`).join('|');
    return `${compsKey}__${connsKey}__${settings.wireResistance}__${settings.batteryResistance}`;
  }, [components, connections, isSimulating, settings.wireResistance, settings.batteryResistance]);

  // Static DC solver effect (zero idle CPU when no dynamic components exist)
  useEffect(() => {
    if (!isSimulating) {
      setSimulationResults(EMPTY_SIMULATION);
      return;
    }

    if (hasDynamic) return;

    const curComps = componentsRef.current;
    const curConns = connectionsRef.current;
    transientStateRef.current = createTransientState();
    waveformSamplesRef.current = {};
    const res = solveCircuit(curComps, curConns, getPorts, settingsRef.current);
    const rmsMap = computeRmsMap(curComps, res.nodeVoltages, res.componentCurrents);

    // Seed flat DC waveform samples so opening the oscilloscope on DC circuits shows clean lines
    for (let i = 0; i < curComps.length; i++) {
      const comp = curComps[i];
      if (comp.type === 'connector' || comp.type === 'ground') continue;
      const v1 = res.nodeVoltages[`${comp.id}_p1`] || 0;
      const v2 = res.nodeVoltages[`${comp.id}_p2`] || 0;
      const v = v1 - v2;
      const cur = res.componentCurrents[comp.id] || 0;
      waveformSamplesRef.current[comp.id] = [
        { t: 0, v, i: cur },
        { t: 0.05, v, i: cur },
      ];
    }

    setSimulationResults({ ...res, componentRms: rmsMap });
  }, [circuitTopologyKey, isSimulating, hasDynamic, getPorts, computeRmsMap]);

  // Real-time transient simulation loop (active only when dynamic components exist and simulating)
  useEffect(() => {
    if (!isSimulating || !hasDynamic) return;

    let rafId = 0;
    let lastFrameTime = performance.now();
    let lastUiUpdate = 0;
    const MAX_SAMPLES = 360;

    const tick = (now: number) => {
      const realDt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
      lastFrameTime = now;

      const curComps = componentsRef.current;
      const curConns = connectionsRef.current;
      const curSettings = settingsRef.current;
      const state = transientStateRef.current;

      const timeScale = Math.max(0.0001, curSettings.timeScale || DEFAULT_SETTINGS.timeScale);
      const simDtTotal = realDt * timeScale;

      let maxFreq = 0;
      for (let i = 0; i < curComps.length; i++) {
        if (curComps[i].type === 'ac_source') {
          const f = Math.abs(curComps[i].properties.frequency ?? INITIAL_AC_FREQUENCY);
          if (f > maxFreq) maxFreq = f;
        }
      }

      const targetMaxStep = maxFreq > 0 ? 1 / (maxFreq * 36) : simDtTotal / 8;
      const subSteps = Math.max(4, Math.min(32, Math.ceil(simDtTotal / Math.max(1e-7, targetMaxStep))));
      const dt = simDtTotal / subSteps;
      const sampleStride = Math.max(1, Math.floor(subSteps / 3));

      let latestRes = solveCircuit(curComps, curConns, getPorts, curSettings, state, dt);

      const recordSample = (res: typeof latestRes, t: number) => {
        const samplesDict = waveformSamplesRef.current;
        for (let i = 0; i < curComps.length; i++) {
          const comp = curComps[i];
          if (comp.type === 'connector' || comp.type === 'ground') continue;
          const v = (res.nodeVoltages[`${comp.id}_p1`] || 0) - (res.nodeVoltages[`${comp.id}_p2`] || 0);
          const cur = res.componentCurrents[comp.id] || 0;
          let arr = samplesDict[comp.id];
          if (!arr) {
            arr = [];
            samplesDict[comp.id] = arr;
          }
          arr.push({ t, v, i: cur });
          if (arr.length > MAX_SAMPLES) {
            arr.splice(0, arr.length - MAX_SAMPLES);
          }
        }
      };

      for (let step = 1; step < subSteps; step++) {
        if (step % sampleStride === 0) {
          recordSample(latestRes, state.time);
        }
        latestRes = solveCircuit(curComps, curConns, getPorts, curSettings, state, dt);
      }
      recordSample(latestRes, state.time);

      // Throttle React state sync to ~30fps while keeping waveform canvas at 60fps
      if (now - lastUiUpdate >= 33) {
        lastUiUpdate = now;
        const rmsMap = computeRmsMap(curComps, latestRes.nodeVoltages, latestRes.componentCurrents);
        setSimulationResults({
          ...latestRes,
          componentRms: rmsMap,
        });
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isSimulating, hasDynamic, getPorts, computeRmsMap]);

  const handleAddComponent = useCallback(
    (type: ComponentType, x: number, y: number) => {
      if (viewMode === '3d') {
        showToast('請切換回平面電路圖模式以新增元件。', 'info');
        return;
      }
      const newComp: Component = {
        id: generateId(),
        type,
        x,
        y,
        rotation: 0,
        properties: {
          voltage: type === 'battery' ? INITIAL_BATTERY_VOLTAGE : undefined,
          resistance: type === 'resistor' ? INITIAL_RESISTANCE : type === 'bulb' ? INITIAL_BULB_RESISTANCE : undefined,
          capacitance: type === 'capacitor' ? INITIAL_CAPACITANCE : undefined,
          inductance: type === 'inductor' ? INITIAL_INDUCTANCE : undefined,
          frequency: type === 'ac_source' ? INITIAL_AC_FREQUENCY : undefined,
          amplitude: type === 'ac_source' ? INITIAL_AC_AMPLITUDE : undefined,
          isOn: type === 'switch' ? false : undefined,
          portsCount: type === 'connector' ? INITIAL_CONNECTOR_PORTS : undefined,
          ammeterRange: type === 'ammeter' ? DEFAULT_AMMETER_RANGE : undefined,
          voltmeterRange: type === 'voltmeter' ? DEFAULT_VOLTMETER_RANGE : undefined,
          bias: type === 'ground' ? INITIAL_GROUND_BIAS : type === 'ac_source' ? INITIAL_AC_BIAS : undefined,
        },
      };
      const nextComponents = [...componentsRef.current, newComp];
      setComponents(nextComponents);
      saveToHistory(nextComponents, connectionsRef.current);

      if ((type === 'capacitor' || type === 'inductor' || type === 'ac_source') && !hasAutoOpenedScopeRef.current) {
        hasAutoOpenedScopeRef.current = true;
        setShowOscilloscope(true);
      }
    },
    [viewMode, saveToHistory, showToast]
  );

  const handleConnect = useCallback(
    (sourceId: string, targetId: string) => {
      if (sourceId === targetId) return;
      setConnections((prev) => {
        if (
          prev.some(
            (c) =>
              (c.sourceId === sourceId && c.targetId === targetId) ||
              (c.sourceId === targetId && c.targetId === sourceId)
          )
        ) {
          return prev;
        }
        const nextConnections = [...prev, { id: generateId(), sourceId, targetId }];
        saveToHistory(componentsRef.current, nextConnections);
        return nextConnections;
      });
    },
    [saveToHistory]
  );

  const handleUpdateComponent = useCallback(
    (idOrIds: string | string[], updates: Partial<Component['properties']>) => {
      const ids = Array.isArray(idOrIds) ? idOrIds : [idOrIds];
      const curComps = componentsRef.current;
      let nextConnections = connectionsRef.current;

      if (updates.portsCount !== undefined) {
        const portsToRemove = new Set<string>();
        curComps.forEach((conn) => {
          if (!ids.includes(conn.id) || conn.type !== 'connector') return;
          const currentCount = conn.properties.portsCount || INITIAL_CONNECTOR_PORTS;
          const newCount = updates.portsCount!;
          for (let i = newCount; i < currentCount; i++) {
            portsToRemove.add(`${conn.id}_p${i}`);
          }
        });

        if (portsToRemove.size > 0) {
          nextConnections = nextConnections.filter(
            (c) => !portsToRemove.has(c.sourceId) && !portsToRemove.has(c.targetId)
          );
          setConnections(nextConnections);
        }
      }

      const nextComponents = curComps.map((c) =>
        ids.includes(c.id) ? { ...c, properties: { ...c.properties, ...updates } } : c
      );
      setComponents(nextComponents);
      saveToHistory(nextComponents, nextConnections);
    },
    [saveToHistory]
  );

  const handleDelete = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      const curComps = componentsRef.current;
      const nextComponents = curComps.filter((c) => !idSet.has(c.id));

      const removedPorts = new Set<string>();
      curComps.forEach((c) => {
        if (idSet.has(c.id)) {
          getPorts(c).forEach((p) => removedPorts.add(p.id));
        }
      });

      const nextConnections = connectionsRef.current.filter(
        (c) => !idSet.has(c.id) && !removedPorts.has(c.sourceId) && !removedPorts.has(c.targetId)
      );

      setComponents(nextComponents);
      setConnections(nextConnections);
      setSelectedIds((prev) => prev.filter((id) => !idSet.has(id)));
      setPinnedScopeId((prev) => (prev && idSet.has(prev) ? null : prev));
      saveToHistory(nextComponents, nextConnections);
    },
    [getPorts, saveToHistory]
  );

  const handleMoveComponents = useCallback((updates: { id: string; x: number; y: number }[]) => {
    setComponents((prev) => {
      const updateMap = new Map(updates.map((u) => [u.id, u]));
      return prev.map((c) => {
        const update = updateMap.get(c.id);
        return update ? { ...c, x: update.x, y: update.y } : c;
      });
    });
  }, []);

  const handleMoveEnd = useCallback(() => {
    saveToHistory(componentsRef.current, connectionsRef.current);
  }, [saveToHistory]);

  const handleRotateComponent = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      const curComps = componentsRef.current;
      let nextComponents: Component[];

      if (ids.length === 1) {
        nextComponents = curComps.map((c) =>
          c.id === ids[0] ? { ...c, rotation: (c.rotation + 90) % 360 } : c
        );
      } else {
        const selectedComps = curComps.filter((c) => idSet.has(c.id));
        if (selectedComps.length === 0) return;

        const minX = Math.min(...selectedComps.map((c) => c.x));
        const maxX = Math.max(...selectedComps.map((c) => c.x));
        const minY = Math.min(...selectedComps.map((c) => c.y));
        const maxY = Math.max(...selectedComps.map((c) => c.y));
        const cx = (minX + maxX) / 2;
        const cy = (minY + maxY) / 2;

        nextComponents = curComps.map((c) => {
          if (!idSet.has(c.id)) return c;
          const dx = c.x - cx;
          const dy = c.y - cy;
          return {
            ...c,
            x: Math.round((cx - dy) / GRID_SIZE) * GRID_SIZE,
            y: Math.round((cy + dx) / GRID_SIZE) * GRID_SIZE,
            rotation: (c.rotation + 90) % 360,
          };
        });
      }

      setComponents(nextComponents);
      saveToHistory(nextComponents, connectionsRef.current);
    },
    [saveToHistory]
  );

  const handleDuplicate = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      const curComps = componentsRef.current;
      const curConns = connectionsRef.current;
      const selectedComps = curComps.filter((c) => idSet.has(c.id));
      if (selectedComps.length === 0) return;

      const offset = GRID_SIZE * 2; // 40px right & down
      const idMap = new Map<string, string>();
      const duplicatedComps: Component[] = selectedComps.map((c) => {
        const newId = generateId();
        idMap.set(c.id, newId);
        return {
          ...c,
          id: newId,
          x: c.x + offset,
          y: c.y + offset,
          properties: { ...c.properties },
        };
      });

      const parsePort = (pid: string) => {
        const idx = pid.lastIndexOf('_p');
        return idx === -1
          ? { compId: pid, suffix: '' }
          : { compId: pid.slice(0, idx), suffix: pid.slice(idx) };
      };

      // Only duplicate wires that are themselves selected AND whose both ends connect to selected components
      const duplicatedConns: Connection[] = [];
      curConns.forEach((conn) => {
        if (!idSet.has(conn.id)) return;
        const src = parsePort(conn.sourceId);
        const tgt = parsePort(conn.targetId);
        const newSrcCompId = idMap.get(src.compId);
        const newTgtCompId = idMap.get(tgt.compId);
        if (newSrcCompId && newTgtCompId) {
          duplicatedConns.push({
            id: generateId(),
            sourceId: `${newSrcCompId}${src.suffix}`,
            targetId: `${newTgtCompId}${tgt.suffix}`,
          });
        }
      });

      const nextComponents = [...curComps, ...duplicatedComps];
      const nextConnections = [...curConns, ...duplicatedConns];
      setComponents(nextComponents);
      setConnections(nextConnections);
      saveToHistory(nextComponents, nextConnections);
      setSelectedIds([
        ...duplicatedComps.map((c) => c.id),
        ...duplicatedConns.map((c) => c.id),
      ]);
    },
    [saveToHistory]
  );

  const handleSelect = useCallback((ids: string[], additive = false) => {
    if (additive) {
      setSelectedIds((prev) => {
        const newSet = new Set(prev);
        ids.forEach((id) => {
          if (newSet.has(id)) newSet.delete(id);
          else newSet.add(id);
        });
        return Array.from(newSet);
      });
    } else {
      setSelectedIds(ids);
    }
  }, []);

  const downloadJson = (data: unknown, filenamePrefix: string) => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${filenamePrefix}-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExport = () => {
    downloadJson(
      {
        version: 1,
        timestamp: new Date().toISOString(),
        components,
        connections,
        settings,
      },
      'circuit-all'
    );
    setShowMobileMenu(false);
  };

  const handleExportSelection = () => {
    if (selectedIds.length === 0) return;
    const idSet = new Set(selectedIds);
    const exportComps = components.filter((c) => idSet.has(c.id));
    const exportConns = connections.filter((conn) => {
      const sourceCompId = conn.sourceId.split('_p')[0];
      const targetCompId = conn.targetId.split('_p')[0];
      return idSet.has(sourceCompId) && idSet.has(targetCompId);
    });

    downloadJson(
      {
        version: 1,
        timestamp: new Date().toISOString(),
        components: exportComps,
        connections: exportConns,
      },
      'circuit-selection'
    );
    setShowMobileMenu(false);
  };

  const handleImportClick = (mode: 'overwrite' | 'append') => {
    setImportMode(mode);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
    setShowMobileMenu(false);
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const content = e.target?.result as string;
        const data = JSON.parse(content);

        if (Array.isArray(data.components) && Array.isArray(data.connections)) {
          setIsSimulating(false);

          let newComponents: Component[];
          let newConnections: Connection[];
          let finalSelectedIds: string[];

          if (importMode === 'overwrite') {
            newComponents = data.components;
            newConnections = data.connections;
            if (data.settings) setSettings({ ...DEFAULT_SETTINGS, ...data.settings });
            transientStateRef.current = createTransientState();
            waveformSamplesRef.current = {};
            finalSelectedIds = [];
          } else {
            const idMap = new Map<string, string>();
            const importedComponents = data.components.map((c: Component) => {
              const newId = generateId();
              idMap.set(c.id, newId);
              return { ...c, id: newId };
            });

            const importedConnections: Connection[] = [];
            data.connections.forEach((conn: Connection) => {
              const parsePort = (pid: string) => {
                const idx = pid.lastIndexOf('_p');
                return idx === -1
                  ? { compId: pid, suffix: '' }
                  : { compId: pid.slice(0, idx), suffix: pid.slice(idx) };
              };
              const src = parsePort(conn.sourceId);
              const tgt = parsePort(conn.targetId);
              const newSrcCompId = idMap.get(src.compId);
              const newTgtCompId = idMap.get(tgt.compId);

              if (newSrcCompId && newTgtCompId) {
                importedConnections.push({
                  id: generateId(),
                  sourceId: `${newSrcCompId}${src.suffix}`,
                  targetId: `${newTgtCompId}${tgt.suffix}`,
                });
              }
            });

            newComponents = [...componentsRef.current, ...importedComponents];
            newConnections = [...connectionsRef.current, ...importedConnections];
            finalSelectedIds = importedComponents.map((c: Component) => c.id);
          }

          setComponents(newComponents);
          setConnections(newConnections);
          saveToHistory(newComponents, newConnections);
          setSelectedIds(finalSelectedIds);
        } else {
          showToast('無效的電路檔案格式', 'error');
        }
      } catch (err) {
        console.error(err);
        showToast('讀取檔案時發生錯誤', 'error');
      }
    };
    reader.readAsText(file);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showHelp || showSettings || showClearConfirm) {
          setShowHelp(false);
          setShowSettings(false);
          setShowClearConfirm(false);
          return;
        }
        if (activeTool !== 'select') {
          setActiveTool('select');
          return;
        }
        if (selectedIds.length > 0) {
          setSelectedIds([]);
        }
        return;
      }

      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return;

      if (e.key === 'Delete' || e.key === 'Backspace') {
        handleDelete(selectedIds);
      }

      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undo();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key.toLowerCase() === 'd' || e.code === 'KeyD')) {
        if (viewMode === '2d') {
          e.preventDefault();
          handleDuplicate(selectedIds);
        }
        return;
      }

      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key.toLowerCase() === 'r' || e.code === 'KeyR')) {
        if (viewMode === '2d') {
          e.preventDefault();
          const idSet = new Set(selectedIds);
          const selectedCompIds = componentsRef.current
            .filter((c) => idSet.has(c.id))
            .map((c) => c.id);
          if (selectedCompIds.length > 0) {
            handleRotateComponent(selectedCompIds);
          }
        }
        return;
      }

      if (viewMode === '2d' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const key = e.key.toLowerCase();
        if (e.shiftKey) {
          if (key === 'w') setActiveTool('scissors');
          else if (key === 'p') setActiveTool('ac_source');
        } else {
          switch (key) {
            case ' ':
              setActiveTool('select');
              e.preventDefault();
              break;
            case 'w': setActiveTool('wire'); break;
            case 'p': setActiveTool('battery'); break;
            case 'r': setActiveTool('resistor'); break;
            case 'c': setActiveTool('capacitor'); break;
            case 'l': setActiveTool('inductor'); break;
            case 'b': setActiveTool('bulb'); break;
            case 's': setActiveTool('switch'); break;
            case 'k': setActiveTool('connector'); break;
            case 'v': setActiveTool('voltmeter'); break;
            case 'a': setActiveTool('ammeter'); break;
            case 'g': setActiveTool('ground'); break;
            case 'o': setShowOscilloscope((prev) => !prev); break;
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    handleDelete,
    handleDuplicate,
    handleRotateComponent,
    selectedIds,
    undo,
    viewMode,
    activeTool,
    showHelp,
    showSettings,
    showClearConfirm,
  ]);

  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedComponentObjs = useMemo(
    () => components.filter((c) => selectedIdSet.has(c.id)),
    [components, selectedIdSet]
  );
  const selectedConnectionObjs = useMemo(
    () => connections.filter((c) => selectedIdSet.has(c.id)),
    [connections, selectedIdSet]
  );

  // Determine which component the mini oscilloscope is currently observing
  const scopeTargetComponent = useMemo(() => {
    if (pinnedScopeId) {
      const pinned = components.find(
        (c) => c.id === pinnedScopeId && c.type !== 'connector' && c.type !== 'ground'
      );
      if (pinned) return pinned;
    }
    return selectedComponentObjs.find((c) => c.type !== 'connector' && c.type !== 'ground') || null;
  }, [pinnedScopeId, components, selectedComponentObjs]);

  const scopeLiveStats = useMemo(() => {
    if (!scopeTargetComponent) return { v: 0, i: 0, rms: undefined };
    const v1 = simulationResults.nodeVoltages[`${scopeTargetComponent.id}_p1`] || 0;
    const v2 = simulationResults.nodeVoltages[`${scopeTargetComponent.id}_p2`] || 0;
    return {
      v: v1 - v2,
      i: simulationResults.componentCurrents[scopeTargetComponent.id] || 0,
      rms: simulationResults.componentRms?.[scopeTargetComponent.id],
    };
  }, [scopeTargetComponent, simulationResults]);

  const headerIconClass = 'w-4 h-4 md:w-5 md:h-5';

  return (
    <div className="flex flex-col h-full w-full relative overflow-hidden pb-[env(safe-area-inset-bottom)]">
      {/* Header: z-50 to ensure dropdowns are above PropertiesPanel (z-40) */}
      <div className="h-10 md:h-14 bg-white border-b flex items-center px-2 md:px-4 shadow-sm z-50 justify-between flex-shrink-0 relative">
        <div className="flex items-center gap-2">
          <h1 className="font-bold text-xl text-gray-800 tracking-tight hidden md:block">電路實驗室</h1>
          <div className="mx-2 h-6 w-px bg-gray-200 hidden md:block" />

          <button
            onClick={() => setIsSimulating(!isSimulating)}
            className={`flex items-center gap-2 px-2 py-1 md:px-3 md:py-1.5 rounded-full text-sm font-semibold transition-colors ${
              isSimulating
                ? 'bg-red-100 text-red-700 hover:bg-red-200'
                : 'bg-green-100 text-green-700 hover:bg-green-200'
            }`}
          >
            {isSimulating ? (
              <Square className={headerIconClass} fill="currentColor" />
            ) : (
              <Play className={headerIconClass} fill="currentColor" />
            )}
            <span className="hidden sm:inline text-xs md:text-sm">{isSimulating ? '停止模擬' : '開始模擬'}</span>
          </button>

          <button
            onClick={resetTransient}
            className="flex items-center gap-1.5 px-2 py-1 md:px-3 md:py-1.5 rounded-full text-sm font-semibold bg-gray-100 text-gray-700 hover:bg-gray-200 transition-colors"
            title="重置模擬時間與電容電感儲能 (t = 0)"
          >
            <RotateCcw className={headerIconClass} />
            <span className="hidden sm:inline text-xs md:text-sm">重置時間</span>
          </button>

          <div className="flex bg-gray-100 rounded-lg p-1 ml-2 md:ml-4">
            <button
              onClick={() => setViewMode('2d')}
              className={`flex items-center gap-1 md:gap-2 px-2 md:px-3 py-1 text-xs font-medium rounded-md transition-all ${
                viewMode === '2d' ? 'bg-white shadow text-blue-600' : 'text-gray-500 hover:text-gray-700'
              }`}
              title="平面電路圖"
            >
              <CircuitBoard className="w-4 h-4" />
              <span className="hidden md:inline">平面電路圖</span>
            </button>
            <button
              onClick={() => setViewMode('3d')}
              className={`flex items-center gap-1 md:gap-2 px-2 md:px-3 py-1 text-xs font-medium rounded-md transition-all ${
                viewMode === '3d' ? 'bg-white shadow text-blue-600' : 'text-gray-500 hover:text-gray-700'
              }`}
              title="立體電位模擬"
            >
              <Box className="w-4 h-4" />
              <span className="hidden md:inline">立體電位模擬</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1 md:gap-2">
          <div className="h-4 md:h-6 w-px bg-gray-200 mx-1 hidden md:block" />

          {/* Desktop Actions */}
          <div className="hidden md:flex items-center gap-2">
            <button
              onClick={handleExport}
              className="text-gray-600 hover:bg-gray-100 p-2 rounded-full transition-colors"
              title="下載專案"
            >
              <Download className={headerIconClass} />
            </button>
            <button
              onClick={() => handleImportClick('overwrite')}
              className="text-gray-600 hover:bg-gray-100 p-2 rounded-full transition-colors"
              title="上傳專案"
            >
              <Upload className={headerIconClass} />
            </button>
            <button
              onClick={() => setShowHelp(true)}
              className="text-gray-600 hover:bg-gray-100 p-2 rounded-full transition-colors"
              title="幫助"
            >
              <HelpCircle className={headerIconClass} />
            </button>
            <button
              onClick={() => setShowSettings(true)}
              className="text-gray-600 hover:bg-gray-100 p-2 rounded-full transition-colors"
              title="設定"
            >
              <Settings className={headerIconClass} />
            </button>
          </div>

          {/* Mobile "More" Menu */}
          <div className="md:hidden relative">
            <button
              onClick={() => setShowMobileMenu(!showMobileMenu)}
              className="p-1.5 text-gray-600 hover:bg-gray-100 rounded-md"
              aria-label="更多選項"
            >
              <MoreVertical className="w-5 h-5" />
            </button>

            {showMobileMenu && (
              <>
                <div className="absolute right-0 top-full mt-2 w-48 bg-white rounded-lg shadow-xl border border-gray-200 py-1 z-50 flex flex-col">
                  <button
                    onClick={() => {
                      setShowHelp(true);
                      setShowMobileMenu(false);
                    }}
                    className="flex items-center gap-3 px-4 py-3 text-sm text-gray-700 hover:bg-gray-50 text-left border-b border-gray-100"
                  >
                    <HelpCircle size={16} /> 幫助
                  </button>
                  <button
                    onClick={() => {
                      setShowSettings(true);
                      setShowMobileMenu(false);
                    }}
                    className="flex items-center gap-3 px-4 py-3 text-sm text-gray-700 hover:bg-gray-50 text-left border-b border-gray-100"
                  >
                    <Settings size={16} /> 設定
                  </button>
                  <button
                    onClick={handleExport}
                    className="flex items-center gap-3 px-4 py-3 text-sm text-gray-700 hover:bg-gray-50 text-left"
                  >
                    <Download size={16} /> 下載專案
                  </button>
                  <button
                    onClick={() => handleImportClick('overwrite')}
                    className="flex items-center gap-3 px-4 py-3 text-sm text-gray-700 hover:bg-gray-50 text-left"
                  >
                    <Upload size={16} /> 上傳專案
                  </button>
                </div>
                <div className="fixed inset-0 z-40 bg-transparent" onClick={() => setShowMobileMenu(false)} />
              </>
            )}
          </div>

          <input
            type="file"
            accept=".json"
            ref={fileInputRef}
            className="hidden"
            onChange={handleFileChange}
          />
        </div>
      </div>

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      {showHelp && <HelpModal onClose={() => setShowHelp(false)} />}
      {showSettings && (
        <SettingsModal
          settings={settings}
          onChangeSettings={setSettings}
          view3DSettings={view3DSettings}
          onChangeView3DSettings={setView3DSettings}
          onClose={() => setShowSettings(false)}
        />
      )}
      {showClearConfirm && (
        <ClearConfirmModal
          onCancel={() => setShowClearConfirm(false)}
          onConfirm={() => {
            saveToHistory([], []);
            setComponents([]);
            setConnections([]);
            setSelectedIds([]);
            setPinnedScopeId(null);
            transientStateRef.current = createTransientState();
            waveformSamplesRef.current = {};
            setShowClearConfirm(false);
          }}
        />
      )}

      <div className="flex flex-1 min-h-0 overflow-hidden">
        {viewMode === '2d' && (
          <Toolbar
            activeTool={activeTool}
            onSelectTool={setActiveTool}
            onClear={() => {
              if (components.length === 0 && connections.length === 0) return;
              setShowClearConfirm(true);
            }}
            onUndo={undo}
            canUndo={historyIndex > 0}
            onImportComponents={() => handleImportClick('append')}
            onExportSelection={handleExportSelection}
            canExportSelection={selectedIds.length > 0}
          />
        )}

        <div className="relative flex-1 min-h-0 flex overflow-hidden">
          {viewMode === '2d' ? (
            <CircuitCanvas
              components={components}
              connections={connections}
              activeTool={activeTool}
              selectedIds={selectedIds}
              onAddComponent={handleAddComponent}
              onConnect={handleConnect}
              onSelect={handleSelect}
              onMoveComponents={handleMoveComponents}
              onMoveEnd={handleMoveEnd}
              onDelete={handleDelete}
              nodeVoltages={simulationResults.nodeVoltages}
              componentCurrents={simulationResults.componentCurrents}
              connectionCurrents={simulationResults.connectionCurrents}
              getPorts={getPorts}
              isSimulating={isSimulating}
              settings={settings}
            />
          ) : (
            <Suspense
              fallback={
                <div className="flex-1 flex flex-col items-center justify-center bg-slate-100 text-slate-500">
                  <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mb-3" />
                  <p className="text-sm font-medium">載入3D物理引擎與模型中...</p>
                </div>
              }
            >
              <Circuit3D
                components={components}
                connections={connections}
                nodeVoltages={simulationResults.nodeVoltages}
                componentCurrents={simulationResults.componentCurrents}
                connectionCurrents={simulationResults.connectionCurrents}
                getPorts={getPorts}
                isSimulating={isSimulating}
                viewSettings={view3DSettings}
                settings={settings}
              />
            </Suspense>
          )}

          <Oscilloscope
            isOpen={showOscilloscope}
            onToggleOpen={() => setShowOscilloscope((prev) => !prev)}
            isSimulating={isSimulating}
            onToggleSimulating={() => setIsSimulating((prev) => !prev)}
            onResetTransient={resetTransient}
            timeScale={settings.timeScale}
            onChangeTimeScale={(scale) => setSettings((prev) => ({ ...prev, timeScale: scale }))}
            targetComponent={scopeTargetComponent}
            isPinned={Boolean(pinnedScopeId && scopeTargetComponent?.id === pinnedScopeId)}
            onTogglePin={() => {
              if (!scopeTargetComponent) return;
              setPinnedScopeId((prev) => (prev === scopeTargetComponent.id ? null : scopeTargetComponent.id));
            }}
            samplesRef={waveformSamplesRef}
            liveVoltage={scopeLiveStats.v}
            liveCurrent={scopeLiveStats.i}
            rms={scopeLiveStats.rms}
            hasDynamic={hasDynamic}
          />
        </div>

        <PropertiesPanel
          selectedComponents={selectedComponentObjs}
          selectedConnections={selectedConnectionObjs}
          onUpdate={handleUpdateComponent}
          onDelete={handleDelete}
          onRotate={handleRotateComponent}
          onDuplicate={handleDuplicate}
          simulationResults={simulationResults}
          getPorts={getPorts}
          viewMode={viewMode}
          isOpen={showPropertiesPanel}
          onToggle={() => setShowPropertiesPanel(!showPropertiesPanel)}
          onInspectWaveform={(compId) => {
            setPinnedScopeId(compId);
            setShowOscilloscope(true);
          }}
        />
      </div>
    </div>
  );
};

export default App;