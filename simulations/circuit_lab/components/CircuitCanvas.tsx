import React, { useRef, useState, useMemo, useEffect } from 'react';
import { Component, Connection, Port, ComponentType, GlobalSettings } from '../types';
import {
  GRID_SIZE,
  COLORS,
  SHORT_CIRCUIT_CURRENT,
  COLOR_VOLTAGE_LOW,
  COLOR_VOLTAGE_HIGH,
  INITIAL_CONNECTOR_PORTS,
  INITIAL_CAPACITANCE,
  INITIAL_INDUCTANCE,
  INITIAL_AC_FREQUENCY,
  INITIAL_AC_AMPLITUDE,
} from '../constants';

interface CircuitCanvasProps {
  components: Component[];
  connections: Connection[];
  activeTool: ComponentType | 'select' | 'scissors';
  selectedIds: string[];
  onAddComponent: (type: ComponentType, x: number, y: number) => void;
  onConnect: (sourceId: string, targetId: string) => void;
  onSelect: (ids: string[], additive?: boolean) => void;
  onMoveComponents: (updates: { id: string, x: number, y: number }[]) => void;
  onMoveEnd: () => void;
  onDelete: (ids: string[]) => void;
  nodeVoltages: Record<string, number>;
  componentCurrents: Record<string, number>;
  connectionCurrents: Record<string, number>;
  getPorts: (c: Component) => Port[];
  isSimulating: boolean;
  settings: GlobalSettings;
}

export const CircuitCanvas: React.FC<CircuitCanvasProps> = ({
  components,
  connections,
  activeTool,
  selectedIds,
  onAddComponent,
  onConnect,
  onSelect,
  onMoveComponents,
  onMoveEnd,
  onDelete,
  nodeVoltages,
  componentCurrents,
  connectionCurrents,
  getPorts,
  isSimulating,
  settings
}) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const [isTouchLayout, setIsTouchLayout] = useState(false);

  useEffect(() => {
    const mql = window.matchMedia("(max-width: 768px), (pointer: coarse)");
    setIsTouchLayout(mql.matches);
    const onChange = (e: MediaQueryListEvent) => setIsTouchLayout(e.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  // Track recent touch timestamp to suppress synthetic mouse events emitted after touch gestures
  const lastTouchTimeRef = useRef<number>(0);
  const wireActionJustHandledRef = useRef<boolean>(false);

  const isSyntheticMouseEvent = () => Date.now() - lastTouchTimeRef.current < 700;

  // Update drag state to include touch specific info
  const [dragState, setDragState] = useState<{ 
    startX: number; 
    startY: number; 
    initialPositions: Record<string, { x: number; y: number }>;
    hasMoved: boolean; 
    touchedId?: string; // ID of the component that initiated the touch
    wasSelectedAtStart?: boolean; // Was this component selected when touch started?
  } | null>(null);
  
  const [tempWire, setTempWire] = useState<{
    startPortId: string;
    endX: number;
    endY: number;
    hasDragged: boolean;
    awaitingSecondClick: boolean;
  } | null>(null);
  const [selectionBox, setSelectionBox] = useState<{ startX: number, startY: number, endX: number, endY: number } | null>(null);

  useEffect(() => {
    if (activeTool !== 'wire') {
      setTempWire(null);
      wireActionJustHandledRef.current = false;
    }
  }, [activeTool]);

  // Pre-calculate port positions in O(N) map to avoid O(N*P) nested loops on every single line and gradient
  const portPositionMap = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    components.forEach(c => {
      const ports = getPorts(c);
      ports.forEach(p => {
        map.set(p.id, { x: c.x + p.offsetX, y: c.y + p.offsetY });
      });
    });
    return map;
  }, [components, getPorts]);

  const getPortPosition = (portId: string): { x: number, y: number } => {
    return portPositionMap.get(portId) || { x: 0, y: 0 };
  };

  // Check for Short Circuit Globally to trigger effect
  const hasGlobalShortCircuit = useMemo(() => {
    if (!isSimulating) return false;
    const highWire = Object.values(connectionCurrents).some(c => Math.abs(c) > SHORT_CIRCUIT_CURRENT);
    const highComp = Object.values(componentCurrents).some(c => Math.abs(c) > SHORT_CIRCUIT_CURRENT);
    return highWire || highComp;
  }, [componentCurrents, connectionCurrents, isSimulating]);

  // Calculate global min/max voltage for color scaling
  const { minVoltage, maxVoltage } = useMemo<{ minVoltage: number; maxVoltage: number }>(() => {
    const rawValues = Object.values(nodeVoltages);
    // Convert to numbers explicitly to handle any potential type issues
    const values = rawValues.map(v => Number(v)).filter(n => !isNaN(n));
    
    if (values.length === 0) return { minVoltage: 0, maxVoltage: 9 };
    
    // Use loop instead of spread operator to avoid TS errors with large arrays or type inference issues
    let min = values[0];
    let max = values[0];
    
    for (let i = 1; i < values.length; i++) {
        const v = values[i];
        if (v < min) min = v;
        if (v > max) max = v;
    }
    
    if (max - min < 0.1) {
       max = min + 1; 
    }
    return { minVoltage: min, maxVoltage: max };
  }, [nodeVoltages]);

  const getVoltageColor = (voltage: number) => {
    const t = Math.max(0, Math.min(1, (voltage - minVoltage) / (maxVoltage - minVoltage)));
    const r = Math.round(COLOR_VOLTAGE_LOW[0] + t * (COLOR_VOLTAGE_HIGH[0] - COLOR_VOLTAGE_LOW[0]));
    const g = Math.round(COLOR_VOLTAGE_LOW[1] + t * (COLOR_VOLTAGE_HIGH[1] - COLOR_VOLTAGE_LOW[1]));
    const b = Math.round(COLOR_VOLTAGE_LOW[2] + t * (COLOR_VOLTAGE_HIGH[2] - COLOR_VOLTAGE_LOW[2]));
    return `rgb(${r}, ${g}, ${b})`;
  };

  const getMousePos = (e: React.MouseEvent): { x: number; y: number } => {
    if (!svgRef.current) return { x: 0, y: 0 };
    const CTM = svgRef.current.getScreenCTM();
    if (!CTM) return { x: 0, y: 0 };
    
    const x = (e.clientX - CTM.e) / CTM.a;
    const y = (e.clientY - CTM.f) / CTM.d;
    return { x, y };
  };

  // Helper for Touch Coordinates
  const getTouchPos = (e: React.TouchEvent): { x: number; y: number } => {
    if (!svgRef.current) return { x: 0, y: 0 };
    const CTM = svgRef.current.getScreenCTM();
    if (!CTM || e.changedTouches.length === 0) return { x: 0, y: 0 };
    
    const touch = e.changedTouches[0];
    const x = (touch.clientX - CTM.e) / CTM.a;
    const y = (touch.clientY - CTM.f) / CTM.d;
    return { x, y };
  };

  const snapToGrid = (val: number) => Math.round(val / GRID_SIZE) * GRID_SIZE;

  const getComponentBounds = (c: Component) => {
    let localLeft = 0;
    let localRight = 80;
    let localTop = -25;
    let localBottom = 25;

    if (c.type === 'connector') {
      const count = c.properties.portsCount || INITIAL_CONNECTOR_PORTS;
      localLeft = -15;
      localRight = (count - 1) * 40 + 15;
      localTop = -20;
      localBottom = 20;
    } else if (c.type === 'ground') {
      localLeft = 17.5;
      localRight = 62.5;
      localTop = -12;
      localBottom = 42;
    }

    const rad = (c.rotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const cx = 40;
    const cy = 0;

    const corners = [
      { x: localLeft, y: localTop },
      { x: localRight, y: localTop },
      { x: localRight, y: localBottom },
      { x: localLeft, y: localBottom },
    ].map((pt) => {
      const dx = pt.x - cx;
      const dy = pt.y - cy;
      return {
        x: c.x + cx + dx * cos - dy * sin,
        y: c.y + cy + dx * sin + dy * cos,
      };
    });

    return {
      left: Math.min(...corners.map((p) => p.x)),
      right: Math.max(...corners.map((p) => p.x)),
      top: Math.min(...corners.map((p) => p.y)),
      bottom: Math.max(...corners.map((p) => p.y)),
    };
  };

  const getIdsInBox = (x1: number, y1: number, x2: number, y2: number): string[] => {
    const ids: string[] = [];
    components.forEach((c) => {
      const { left, right, top, bottom } = getComponentBounds(c);
      const intersects = !(left > x2 || right < x1 || top > y2 || bottom < y1);
      if (intersects) {
        ids.push(c.id);
      }
    });

    connections.forEach((conn) => {
      const start = getPortPosition(conn.sourceId);
      const end = getPortPosition(conn.targetId);
      const p1Inside = start.x >= x1 && start.x <= x2 && start.y >= y1 && start.y <= y2;
      const p2Inside = end.x >= x1 && end.x <= x2 && end.y >= y1 && end.y <= y2;
      if (p1Inside && p2Inside) {
        ids.push(conn.id);
      }
    });

    return ids;
  };

  const findNearestPortId = (x: number, y: number, radius: number, excludePortId?: string): string | null => {
    let bestPortId: string | null = null;
    let bestDist = radius;
    for (const [portId, pos] of portPositionMap.entries()) {
      if (portId === excludePortId) continue;
      const dist = Math.hypot(pos.x - x, pos.y - y);
      if (dist < bestDist) {
        bestDist = dist;
        bestPortId = portId;
      }
    }
    return bestPortId;
  };

  // --- MOUSE HANDLERS ---

  const handleMouseDown = (e: React.MouseEvent) => {
    if (isSyntheticMouseEvent()) return;
    const { x, y } = getMousePos(e);

    // Wire Mode: clicking empty canvas cancels pending click-to-connect wire
    if (activeTool === 'wire') {
      if (tempWire) {
        setTempWire(null);
        wireActionJustHandledRef.current = true;
      }
      return;
    }

    // Add Component Mode
    if (activeTool !== 'select' && activeTool !== 'scissors' && !(e.target as Element).closest('g')) {
      onAddComponent(activeTool, snapToGrid(x), snapToGrid(y));
      return;
    }

    // Scissors Mode
    if (activeTool === 'scissors') return;

    // Selection Mode - Box Select Start
    if (activeTool === 'select') {
      if (e.target === svgRef.current) {
        setSelectionBox({ startX: x, startY: y, endX: x, endY: y });
      }
    }
  };

  const handlePortMouseDown = (e: React.MouseEvent, portId: string) => {
    if (isSyntheticMouseEvent()) return;
    e.stopPropagation();
    if (activeTool !== 'wire') return;

    // Second click completes (or cancels if same port) click-to-connect
    if (tempWire) {
      if (tempWire.startPortId !== portId) {
        onConnect(tempWire.startPortId, portId);
      }
      setTempWire(null);
      wireActionJustHandledRef.current = true;
      return;
    }

    const startPos = getPortPosition(portId);
    setTempWire({
      startPortId: portId,
      endX: startPos.x,
      endY: startPos.y,
      hasDragged: false,
      awaitingSecondClick: false,
    });
  };

  const handlePortMouseUp = (e: React.MouseEvent, portId: string) => {
    if (isSyntheticMouseEvent()) return;
    e.stopPropagation();
    if (activeTool !== 'wire') return;

    if (wireActionJustHandledRef.current) {
      wireActionJustHandledRef.current = false;
      return;
    }

    if (!tempWire) return;

    if (tempWire.startPortId !== portId) {
      // Released on a different port -> complete drag-to-connect
      onConnect(tempWire.startPortId, portId);
      setTempWire(null);
    } else if (!tempWire.hasDragged) {
      // Single click on first port -> stay active and wait for second port click
      setTempWire((prev) => (prev ? { ...prev, awaitingSecondClick: true } : null));
    } else {
      // Dragged away and returned to same port -> cancel
      setTempWire(null);
    }
  };

  const handleComponentMouseDown = (e: React.MouseEvent, id: string) => {
    if (isSyntheticMouseEvent()) return;
    e.stopPropagation();
    if (activeTool === 'scissors') {
      onDelete([id]);
      return;
    }

    if (activeTool === 'wire') {
      if (tempWire) {
        setTempWire(null);
        wireActionJustHandledRef.current = true;
      }
      return;
    }

    // Only allow drag moving in select mode
    if (activeTool === 'select') {
      const { x, y } = getMousePos(e);

      // Only components in selected state can be dragged
      if (selectedIds.includes(id)) {
        const initialPositions: Record<string, { x: number; y: number }> = {};

        components.forEach((c) => {
          if (selectedIds.includes(c.id)) {
            initialPositions[c.id] = { x: c.x, y: c.y };
          }
        });

        setDragState({
          startX: x,
          startY: y,
          initialPositions,
          hasMoved: false,
        });
      }
    }
  };

  const handleComponentMouseUp = (e: React.MouseEvent, id: string) => {
    if (isSyntheticMouseEvent()) return;
    e.stopPropagation();

    if (wireActionJustHandledRef.current) {
      wireActionJustHandledRef.current = false;
      return;
    }

    if (activeTool === 'wire' && tempWire) {
      if (tempWire.hasDragged) {
        setTempWire(null);
      } else if (!tempWire.awaitingSecondClick) {
        setTempWire((prev) => (prev ? { ...prev, awaitingSecondClick: true } : null));
      }
      return;
    }

    if (dragState && dragState.hasMoved) {
      onMoveEnd();
      setDragState(null);
      return;
    }

    // Logic for Static Click
    if (activeTool === 'select') {
      const isSelected = selectedIds.includes(id);

      if (!isSelected) {
        onSelect([id], e.shiftKey);
      } else {
        if (selectedIds.length === 1 && selectedIds[0] === id) {
          if (!e.shiftKey) onSelect([]);
        } else {
          if (!e.shiftKey) onSelect([id]);
          else onSelect([id], true);
        }
      }
    }

    setDragState(null);
  };

  const handleWireClick = (e: React.MouseEvent, id: string) => {
    if (isSyntheticMouseEvent()) return;
    e.stopPropagation();
    if (activeTool === 'scissors') {
      onDelete([id]);
    } else if (activeTool === 'select') {
      onSelect([id], e.shiftKey);
    }
  };

  const applyDragMove = (x: number, y: number, threshold: number) => {
    if (!dragState) return;
    let moved = dragState.hasMoved;
    if (!moved && Math.hypot(x - dragState.startX, y - dragState.startY) > threshold) {
      moved = true;
      setDragState((prev) => (prev ? { ...prev, hasMoved: true } : null));
    }
    if (!moved) return;

    const dx = x - dragState.startX;
    const dy = y - dragState.startY;
    const updates = Object.entries(dragState.initialPositions).map(([compId, initPos]) => ({
      id: compId,
      x: snapToGrid(initPos.x + dx),
      y: snapToGrid(initPos.y + dy),
    }));
    onMoveComponents(updates);
  };

  const handleTouchWirePort = (portId: string) => {
    if (tempWire) {
      if (tempWire.startPortId !== portId) {
        onConnect(tempWire.startPortId, portId);
      }
      setTempWire(null);
      wireActionJustHandledRef.current = true;
      return;
    }

    const startPos = getPortPosition(portId);
    setTempWire({
      startPortId: portId,
      endX: startPos.x,
      endY: startPos.y,
      hasDragged: false,
      awaitingSecondClick: false,
    });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isSyntheticMouseEvent()) return;
    const { x, y } = getMousePos(e);

    if (dragState && e.buttons === 0) {
      if (dragState.hasMoved) onMoveEnd();
      setDragState(null);
      return;
    }

    applyDragMove(x, y, 2);

    if (tempWire) {
      const startPos = getPortPosition(tempWire.startPortId);
      const isDraggingButton = !tempWire.awaitingSecondClick && e.buttons !== 0;
      const draggedNow = tempWire.hasDragged || (isDraggingButton && Math.hypot(x - startPos.x, y - startPos.y) > 12);
      setTempWire({
        ...tempWire,
        endX: x,
        endY: y,
        hasDragged: draggedNow,
      });
    }

    if (selectionBox) {
      setSelectionBox((prev) => (prev ? { ...prev, endX: x, endY: y } : null));
    }
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    if (isSyntheticMouseEvent()) return;

    if (wireActionJustHandledRef.current) {
      wireActionJustHandledRef.current = false;
      return;
    }

    if (dragState && dragState.hasMoved) {
      onMoveEnd();
    }
    setDragState(null);

    if (tempWire) {
      if (tempWire.hasDragged) {
        // Released in empty space after press-drag -> cancel wire
        setTempWire(null);
      } else if (!tempWire.awaitingSecondClick) {
        // Released close to start port without dragging -> enter click-to-connect mode
        setTempWire((prev) => (prev ? { ...prev, awaitingSecondClick: true } : null));
      }
    }

    if (selectionBox) {
      const x1 = Math.min(selectionBox.startX, selectionBox.endX);
      const x2 = Math.max(selectionBox.startX, selectionBox.endX);
      const y1 = Math.min(selectionBox.startY, selectionBox.endY);
      const y2 = Math.max(selectionBox.startY, selectionBox.endY);

      const isClick =
        Math.abs(selectionBox.endX - selectionBox.startX) < 5 &&
        Math.abs(selectionBox.endY - selectionBox.startY) < 5;

      if (isClick) {
        if (!e.shiftKey) onSelect([]);
      } else {
        const ids = getIdsInBox(x1, y1, x2, y2);
        if (ids.length > 0) {
          onSelect(ids, e.shiftKey);
        } else if (!e.shiftKey) {
          onSelect([]);
        }
      }
      setSelectionBox(null);
    }
  };

  const handleMouseLeave = () => {
    if (isSyntheticMouseEvent()) return;
    if (dragState && dragState.hasMoved) {
      onMoveEnd();
    }
    setDragState(null);
    setSelectionBox(null);
    if (tempWire && !tempWire.awaitingSecondClick) {
      setTempWire(null);
    }
  };

  // --- TOUCH HANDLERS (Optimized for Touch Devices) ---

  const handleComponentTouchStart = (e: React.TouchEvent, id: string) => {
    lastTouchTimeRef.current = Date.now();
    e.stopPropagation();

    if (activeTool === 'scissors') {
      onDelete([id]);
      return;
    }

    const { x, y } = getTouchPos(e);

    // In wire mode, allow generous proximity snapping to nearby ports even if finger hits component body
    if (activeTool === 'wire') {
      const nearbyPortId = findNearestPortId(x, y, 26);
      if (nearbyPortId) {
        handleTouchWirePort(nearbyPortId);
      } else if (tempWire) {
        setTempWire(null);
        wireActionJustHandledRef.current = true;
      }
      return;
    }

    if (activeTool === 'select') {
      const wasSelected = selectedIds.includes(id);

      let targets = selectedIds;
      if (!wasSelected) {
        onSelect([id]);
        targets = [id];
      }

      const initialPositions: Record<string, { x: number; y: number }> = {};
      components.forEach((c) => {
        if (targets.includes(c.id)) {
          initialPositions[c.id] = { x: c.x, y: c.y };
        }
      });

      setDragState({
        startX: x,
        startY: y,
        initialPositions,
        hasMoved: false,
        touchedId: id,
        wasSelectedAtStart: wasSelected,
      });
    }
  };

  const handlePortTouchStart = (e: React.TouchEvent, portId: string) => {
    lastTouchTimeRef.current = Date.now();
    e.stopPropagation();
    if (activeTool !== 'wire') return;
    handleTouchWirePort(portId);
  };

  const handleWireTouchStart = (e: React.TouchEvent, id: string) => {
    lastTouchTimeRef.current = Date.now();
    e.stopPropagation();
    if (activeTool === 'scissors') {
      onDelete([id]);
    } else if (activeTool === 'select') {
      onSelect([id]);
    }
  };

  const handleCanvasTouchStart = (e: React.TouchEvent) => {
    lastTouchTimeRef.current = Date.now();
    if (e.touches.length > 1) return;

    const { x, y } = getTouchPos(e);

    if (activeTool === 'wire') {
      const nearbyPortId = findNearestPortId(x, y, 26);
      if (nearbyPortId) {
        handleTouchWirePort(nearbyPortId);
      } else if (tempWire) {
        setTempWire(null);
        wireActionJustHandledRef.current = true;
      }
      return;
    }

    if (activeTool === 'select') {
      setSelectionBox({ startX: x, startY: y, endX: x, endY: y });
    } else if (activeTool !== 'scissors') {
      onAddComponent(activeTool, snapToGrid(x), snapToGrid(y));
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    lastTouchTimeRef.current = Date.now();
    if (e.touches.length > 1) return;

    const { x, y } = getTouchPos(e);

    applyDragMove(x, y, 8);

    // Dragging Wire (press-and-drag mode)
    if (tempWire && !tempWire.awaitingSecondClick) {
      const startPos = getPortPosition(tempWire.startPortId);
      const draggedNow = tempWire.hasDragged || Math.hypot(x - startPos.x, y - startPos.y) > 16;
      setTempWire({
        ...tempWire,
        endX: x,
        endY: y,
        hasDragged: draggedNow,
      });
    }

    // Box Selection on empty space
    if (selectionBox) {
      setSelectionBox((prev) => (prev ? { ...prev, endX: x, endY: y } : null));
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    lastTouchTimeRef.current = Date.now();

    if (wireActionJustHandledRef.current) {
      wireActionJustHandledRef.current = false;
      return;
    }

    // Finish Dragging / Single-Tap Selection
    if (dragState) {
      if (dragState.hasMoved) {
        onMoveEnd();
      } else if (dragState.touchedId && activeTool === 'select') {
        if (dragState.wasSelectedAtStart) {
          if (selectedIds.length > 1) {
            onSelect([dragState.touchedId]);
          } else {
            onSelect([]);
          }
        }
      }
      setDragState(null);
    }

    // Finish Wire (support both press-drag AND single-tap start -> second-tap end)
    if (tempWire && !tempWire.awaitingSecondClick) {
      const { x, y } = getTouchPos(e);

      if (tempWire.hasDragged) {
        const targetPortId = findNearestPortId(x, y, 32, tempWire.startPortId);
        if (targetPortId) {
          onConnect(tempWire.startPortId, targetPortId);
        }
        setTempWire(null);
      } else {
        // Single tap on Port 1 -> keep start port active waiting for second tap
        const startPos = getPortPosition(tempWire.startPortId);
        setTempWire({
          startPortId: tempWire.startPortId,
          endX: startPos.x,
          endY: startPos.y,
          hasDragged: false,
          awaitingSecondClick: true,
        });
      }
    }

    // Finish Selection Box (tap empty space -> deselect; drag -> multi-select)
    if (selectionBox) {
      const x1 = Math.min(selectionBox.startX, selectionBox.endX);
      const x2 = Math.max(selectionBox.startX, selectionBox.endX);
      const y1 = Math.min(selectionBox.startY, selectionBox.endY);
      const y2 = Math.max(selectionBox.startY, selectionBox.endY);

      const isTap =
        Math.abs(selectionBox.endX - selectionBox.startX) < 8 &&
        Math.abs(selectionBox.endY - selectionBox.startY) < 8;

      if (isTap) {
        onSelect([]);
      } else {
        const ids = getIdsInBox(x1, y1, x2, y2);
        if (ids.length > 0) onSelect(ids);
        else onSelect([]);
      }
      setSelectionBox(null);
    }
  };


  const getFlowStyle = (current: number) => {
    if (!isSimulating || Math.abs(current) < 0.01) return {};
    // Adjust animation speed based on settings
    const baseDuration = Math.max(0.2, 2 / Math.abs(current)); 
    const duration = baseDuration / settings.animationSpeed;

    return {
      strokeDasharray: '5, 5',
      animation: `${current > 0 ? 'flow' : 'flow-reverse'} ${duration}s linear infinite`,
      opacity: 0.8
    };
  };

  const renderComponentShape = (comp: Component) => {
      const isSelected = selectedIds.includes(comp.id);
      const current = isSimulating ? (componentCurrents[comp.id] || 0) : 0;
      const isShortCircuit = Math.abs(current) > SHORT_CIRCUIT_CURRENT;
      const strokeColor = isShortCircuit ? COLORS.wireShort : (isSelected ? COLORS.selected : 'black');
      const strokeWidth = isShortCircuit ? "4" : "2";
      
      const flowLine = (isSimulating && Math.abs(current) > 0.01) ? (
        <line x1="0" y1="0" x2="80" y2="0" stroke="yellow" strokeWidth="2" 
              style={getFlowStyle(current)} pointerEvents="none" />
      ) : null;
      
      // Default hit area for most components
      const defaultHitArea = <rect x="0" y="-20" width="80" height="40" fill="transparent" />;

      let shape = null;
      let hitArea = defaultHitArea;

      switch (comp.type) {
          case 'resistor':
              shape = (
                  <g>
                      <path d="m0 0 10 0 5-10 10 20 10-20 10 20 10-20 10 20 5-10 10 0"
                            fill="none" stroke={strokeColor} strokeWidth={strokeWidth} />
                      {flowLine}
                  </g>
              );
              break;
          case 'battery':
              shape = (
                  <g>
                      <path d="M0,0 L35,0 M35,-15 L35,15 M45,-8 L45,8 M45,0 L80,0" 
                            fill="none" stroke={strokeColor} strokeWidth={strokeWidth} />
                      <text x="25" y="-20" fontSize="10" fill="gray">+</text>
                      {isSimulating && Math.abs(current) > 0.01 && (
                        <>
                           <line x1="0" y1="0" x2="35" y2="0" stroke="yellow" strokeWidth="2" style={getFlowStyle(current)} />
                           <line x1="45" y1="0" x2="80" y2="0" stroke="yellow" strokeWidth="2" style={getFlowStyle(current)} />
                        </>
                      )}
                  </g>
              );
              break;
          case 'bulb':
              const brightness = isSimulating ? Math.min(1, Math.abs(current) * 2) : 0;
              const bulbFill = brightness > 0 ? `rgba(255, 230, 0, ${brightness})` : 'white';
              
              shape = (
                  <g>
                      <line x1="0" y1="0" x2="26" y2="0" stroke={strokeColor} strokeWidth={strokeWidth} />
                      <line x1="54" y1="0" x2="80" y2="0" stroke={strokeColor} strokeWidth={strokeWidth} />
                      <circle cx="40" cy="0" r="14" fill={bulbFill} stroke={strokeColor} strokeWidth={strokeWidth} />
                      <g transform="translate(40, 0)">
                        <line x1="-9" y1="-9" x2="9" y2="9" stroke={strokeColor} strokeWidth={strokeWidth} />
                        <line x1="9" y1="-9" x2="-9" y2="9" stroke={strokeColor} strokeWidth={strokeWidth} />
                      </g>
                      {isSimulating && brightness > 0 && (
                           <circle cx="40" cy="0" r="22" fill={`rgba(255, 230, 0, ${brightness * 0.4})`} filter="blur(4px)" pointerEvents="none" />
                      )}
                      {isSimulating && Math.abs(current) > 0.01 && (
                          <>
                            <line x1="0" y1="0" x2="26" y2="0" stroke="yellow" strokeWidth="2" style={getFlowStyle(current)} pointerEvents="none"/>
                            <line x1="54" y1="0" x2="80" y2="0" stroke="yellow" strokeWidth="2" style={getFlowStyle(current)} pointerEvents="none"/>
                          </>
                      )}
                  </g>
              );
              break;
          case 'switch':
              const angle = comp.properties.isOn ? 0 : -30;
              shape = (
                  <g>
                      <line x1="0" y1="0" x2="30" y2="0" stroke={strokeColor} strokeWidth={strokeWidth} />
                      <line x1="50" y1="0" x2="80" y2="0" stroke={strokeColor} strokeWidth={strokeWidth} />
                      <circle cx="30" cy="0" r="2" fill="black" />
                      <line x1="30" y1="0" x2="50" y2="0" stroke={strokeColor} strokeWidth={strokeWidth} transform={`rotate(${angle} 30 0)`} />
                      {comp.properties.isOn && flowLine}
                  </g>
              );
              break;
          case 'ac_source': {
              const p1 = `${comp.id}_p1`;
              const p2 = `${comp.id}_p2`;
              const vInst = isSimulating ? ((nodeVoltages[p1] || 0) - (nodeVoltages[p2] || 0)) : 0;
              const amp = Math.max(0.1, Math.abs(comp.properties.amplitude ?? INITIAL_AC_AMPLITUDE));
              const norm = Math.max(-1, Math.min(1, vInst / amp));
              const circleFill = isSimulating
                ? norm >= 0
                  ? `rgba(245, 158, 11, ${Math.abs(norm) * 0.25})`
                  : `rgba(59, 130, 246, ${Math.abs(norm) * 0.25})`
                : '#faf5ff';
              shape = (
                  <g>
                      <line x1="0" y1="0" x2="25" y2="0" stroke={strokeColor} strokeWidth={strokeWidth} />
                      <line x1="55" y1="0" x2="80" y2="0" stroke={strokeColor} strokeWidth={strokeWidth} />
                      <circle cx="40" cy="0" r="15" fill={circleFill} stroke={strokeColor} strokeWidth={strokeWidth} />
                      <path
                        d="M31,0 C34,-9 37,-9 40,0 C43,9 46,9 49,0"
                        fill="none"
                        stroke={isSelected ? COLORS.selected : COLORS.ac_source}
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                      <text x="19" y="-12" fontSize="9" fill="#6b7280">+</text>
                      {isSimulating && Math.abs(current) > 0.01 && (
                        <>
                          <line x1="0" y1="0" x2="25" y2="0" stroke="yellow" strokeWidth="2" style={getFlowStyle(current)} pointerEvents="none" />
                          <line x1="55" y1="0" x2="80" y2="0" stroke="yellow" strokeWidth="2" style={getFlowStyle(current)} pointerEvents="none" />
                        </>
                      )}
                  </g>
              );
              break;
          }
          case 'capacitor': {
              const p1 = `${comp.id}_p1`;
              const p2 = `${comp.id}_p2`;
              const vCap = isSimulating ? ((nodeVoltages[p1] || 0) - (nodeVoltages[p2] || 0)) : 0;
              const chargeAlpha = Math.min(0.45, Math.abs(vCap) / 15);
              const plateStrokeWidth = isShortCircuit ? "4" : "3";
              shape = (
                  <g>
                      {isSimulating && Math.abs(vCap) > 0.05 && (
                        <rect
                          x="35"
                          y="-14"
                          width="10"
                          height="28"
                          fill={vCap > 0 ? `rgba(2, 132, 199, ${chargeAlpha})` : `rgba(245, 158, 11, ${chargeAlpha})`}
                          pointerEvents="none"
                        />
                      )}
                      <line x1="0" y1="0" x2="35" y2="0" stroke={strokeColor} strokeWidth={strokeWidth} />
                      <line x1="45" y1="0" x2="80" y2="0" stroke={strokeColor} strokeWidth={strokeWidth} />
                      <line x1="35" y1="-15" x2="35" y2="15" stroke={isSelected ? COLORS.selected : COLORS.capacitor} strokeWidth={plateStrokeWidth} strokeLinecap="round" />
                      <line x1="45" y1="-15" x2="45" y2="15" stroke={isSelected ? COLORS.selected : COLORS.capacitor} strokeWidth={plateStrokeWidth} strokeLinecap="round" />
                      {isSimulating && Math.abs(current) > 0.01 && (
                        <>
                          <line x1="0" y1="0" x2="35" y2="0" stroke="yellow" strokeWidth="2" style={getFlowStyle(current)} pointerEvents="none" />
                          <line x1="45" y1="0" x2="80" y2="0" stroke="yellow" strokeWidth="2" style={getFlowStyle(current)} pointerEvents="none" />
                        </>
                      )}
                  </g>
              );
              break;
          }
          case 'inductor': {
              const magAlpha = isSimulating ? Math.min(0.4, Math.abs(current) * 0.25) : 0;
              shape = (
                  <g>
                      {isSimulating && magAlpha > 0.02 && (
                        <rect
                          x="16"
                          y="-12"
                          width="48"
                          height="16"
                          rx="6"
                          fill={`rgba(217, 119, 6, ${magAlpha})`}
                          pointerEvents="none"
                        />
                      )}
                      <path
                        d="M0,0 L16,0 A6,10 0 0,1 28,0 A6,10 0 0,1 40,0 A6,10 0 0,1 52,0 A6,10 0 0,1 64,0 L80,0"
                        fill="none"
                        stroke={isShortCircuit ? COLORS.wireShort : (isSelected ? COLORS.selected : COLORS.inductor)}
                        strokeWidth={strokeWidth}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <line x1="18" y1="-13" x2="62" y2="-13" stroke={strokeColor} strokeWidth="1.5" opacity="0.45" />
                      {isSimulating && Math.abs(current) > 0.01 && (
                        <>
                          <line x1="0" y1="0" x2="16" y2="0" stroke="yellow" strokeWidth="2" style={getFlowStyle(current)} pointerEvents="none" />
                          <line x1="64" y1="0" x2="80" y2="0" stroke="yellow" strokeWidth="2" style={getFlowStyle(current)} pointerEvents="none" />
                        </>
                      )}
                  </g>
              );
              break;
          }
          case 'voltmeter': {
              const p1 = `${comp.id}_p1`;
              const p2 = `${comp.id}_p2`;
              const rawVal = isSimulating ? ((nodeVoltages[p1] || 0) - (nodeVoltages[p2] || 0)) : 0;
              const val = Math.abs(rawVal) < 0.005 ? 0 : rawVal;
              const textVal = `${val.toFixed(2)}V`;
              shape = (
                  <g>
                      <line x1="0" y1="0" x2="18" y2="0" stroke={strokeColor} strokeWidth={strokeWidth} />
                      <line x1="62" y1="0" x2="80" y2="0" stroke={strokeColor} strokeWidth={strokeWidth} />
                      <rect x="18" y="-15" width="44" height="30" fill="#f3f4f6" stroke={strokeColor} strokeWidth={strokeWidth} rx="4" />
                      <text x="40" y="-2" textAnchor="middle" fontSize={textVal.length > 6 ? "8.5" : "9.5"} fontWeight="bold" fill="#374151">{textVal}</text>
                      <text x="40" y="10" textAnchor="middle" fontSize="8" fill="#6b7280">VOLT</text>
                  </g>
              );
              break;
          }
          case 'ammeter': {
              const rawVal = isSimulating ? current : 0;
              const absVal = Math.abs(rawVal);
              const val = absVal < 0.005 ? 0 : rawVal;
              const limit = settings.ammeterLimit || 10;
              const displayVal = absVal > limit ? "OL" : `${val.toFixed(2)}A`;
              const textColor = absVal > limit ? 'red' : '#374151';
              shape = (
                  <g>
                      <line x1="0" y1="0" x2="18" y2="0" stroke={strokeColor} strokeWidth={strokeWidth} />
                      <line x1="62" y1="0" x2="80" y2="0" stroke={strokeColor} strokeWidth={strokeWidth} />
                      <rect x="18" y="-15" width="44" height="30" fill="#f3f4f6" stroke={strokeColor} strokeWidth={strokeWidth} rx="4" />
                      <text x="40" y="-2" textAnchor="middle" fontSize={displayVal.length > 6 ? "8.5" : "9.5"} fontWeight="bold" fill={textColor}>{displayVal}</text>
                      <text x="40" y="10" textAnchor="middle" fontSize="8" fill="#6b7280">AMP</text>
                      {flowLine}
                  </g>
              );
              break;
          }
          case 'connector': {
              const count = comp.properties.portsCount || INITIAL_CONNECTOR_PORTS;
              // Spacing 40px
              const width = (count - 1) * 40;
              // Reduce hit area height to 43px (centered at y=0, so -21.5 to +21.5)
              const hitHeight = 43;
              const hitY = -hitHeight / 2;
              const paddingX = 20;
              
              // Expanded hit area but smaller height
              hitArea = <rect x={-paddingX} y={hitY} width={width + (paddingX * 2)} height={hitHeight} fill="rgba(0,0,0,0)" pointerEvents="all" />;
              
              shape = (
                  <g>
                      <line x1="0" y1="0" x2={width} y2="0" stroke={COLORS.connector} strokeWidth={strokeWidth} strokeLinecap="round" />
                      {/* Highlight if selected - matches hitArea dimensions */}
                      {isSelected && (
                          <rect 
                              x={-paddingX} 
                              y={hitY} 
                              width={width + (paddingX * 2)} 
                              height={hitHeight} 
                              fill="transparent" 
                              stroke={COLORS.selected} 
                              strokeWidth="1" 
                              strokeDasharray="4 2" 
                              rx="4" 
                          />
                      )}
                  </g>
              );
              break;
          }
          case 'ground': {
              const bias = comp.properties.bias || 0;
              // Port is at (40, 0).
              // Draw short wire from (40, 0) down to (40, 15)
              // Symbol below (40, 15)
              hitArea = <rect x="17.5" y="-12" width="45" height="54" fill="transparent" />;
              shape = (
                  <g>
                      <line x1="40" y1="0" x2="40" y2="15" stroke={COLORS.ground} strokeWidth="2" />
                      {/* Ground Symbol Lines */}
                      <line x1="30" y1="15" x2="50" y2="15" stroke={COLORS.ground} strokeWidth="2" />
                      <line x1="34" y1="19" x2="46" y2="19" stroke={COLORS.ground} strokeWidth="2" />
                      <line x1="38" y1="23" x2="42" y2="23" stroke={COLORS.ground} strokeWidth="2" />
                      
                      {/* Label or Value */}
                      <text x="40" y="35" textAnchor="middle" fontSize="10" fontWeight="bold" fill="#4b5563">
                          {bias === 0 ? "GND" : `${bias}V`}
                      </text>
                  </g>
              );
              break;
          }
      }
      return <>{hitArea}{shape}</>;
  };

  return (
    <div className="flex-1 bg-white overflow-hidden relative select-none">
      <div className="absolute inset-0 pointer-events-none opacity-10" 
           style={{ backgroundImage: `radial-gradient(circle, #000 1px, transparent 1px)`, backgroundSize: `${GRID_SIZE}px ${GRID_SIZE}px` }} 
      />
      
      {/* Short Circuit Global Visual Warning */}
      {hasGlobalShortCircuit && (
          <div className="absolute inset-0 pointer-events-none z-50 animate-pulse" 
               style={{ boxShadow: 'inset 0 0 100px rgba(239, 68, 68, 0.4)' }}>
          </div>
      )}
      
      <svg 
        ref={svgRef}
        className={`w-full h-full ${activeTool === 'select' ? 'cursor-default' : activeTool === 'scissors' ? 'cursor-crosshair' : activeTool === 'wire' ? 'cursor-crosshair' : 'cursor-pointer'}`}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseLeave}
        
        onTouchStart={handleCanvasTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        
        style={{ touchAction: 'none' }}
      >
        <defs>
          {connections.map(conn => {
            if (!isSimulating) return null;
            const current = connectionCurrents[conn.id] || 0;
            if (Math.abs(current) > SHORT_CIRCUIT_CURRENT) return null;

            const start = getPortPosition(conn.sourceId);
            const end = getPortPosition(conn.targetId);
            const v1 = nodeVoltages[conn.sourceId] || 0;
            const v2 = nodeVoltages[conn.targetId] || 0;
            
            return (
              <linearGradient 
                key={`grad-${conn.id}`} 
                id={`grad-${conn.id}`} 
                gradientUnits="userSpaceOnUse"
                x1={start.x} y1={start.y}
                x2={end.x} y2={end.y}
              >
                <stop offset="0%" stopColor={getVoltageColor(v1)} />
                <stop offset="100%" stopColor={getVoltageColor(v2)} />
              </linearGradient>
            );
          })}
        </defs>

        {/* Wires */}
        {connections.map(conn => {
            const start = getPortPosition(conn.sourceId);
            const end = getPortPosition(conn.targetId);
            const current = isSimulating ? (connectionCurrents[conn.id] || 0) : 0;
            const isShortCircuit = Math.abs(current) > SHORT_CIRCUIT_CURRENT;
            const isSelected = selectedIds.includes(conn.id);
            
            let strokeStyle = COLORS.wire;
            if (isSelected) strokeStyle = COLORS.selected;

            if (isSimulating) {
               if (isShortCircuit) {
                  strokeStyle = COLORS.wireShort;
               } else if (!isSelected) {
                  strokeStyle = `url(#grad-${conn.id})`;
               }
            }

            const width = isShortCircuit ? "4" : (isSelected ? "4" : "3");
            
            return (
                <g key={conn.id} onClick={(e) => handleWireClick(e, conn.id)} onTouchStart={(e) => handleWireTouchStart(e, conn.id)}>
                    <line 
                        x1={start.x} y1={start.y}
                        x2={end.x} y2={end.y}
                        stroke="transparent"
                        strokeWidth="20"
                        strokeLinecap="round"
                        className="hover:stroke-gray-200 hover:opacity-30 cursor-pointer"
                    />
                    <line 
                        x1={start.x} y1={start.y}
                        x2={end.x} y2={end.y}
                        stroke={strokeStyle}
                        strokeWidth={width}
                        strokeLinecap="round"
                    />
                    {isSimulating && Math.abs(current) > 0.01 && (
                        <line 
                            x1={start.x} y1={start.y}
                            x2={end.x} y2={end.y}
                            stroke={isShortCircuit ? 'white' : '#fbbf24'}
                            strokeWidth="2"
                            strokeLinecap="round"
                            style={getFlowStyle(current)}
                            pointerEvents="none"
                        />
                    )}
                </g>
            );
        })}

        {tempWire && (() => {
            const start = getPortPosition(tempWire.startPortId);
            const len = Math.hypot(tempWire.endX - start.x, tempWire.endY - start.y);
            if (len <= 4) return null;
            return (
              <line 
                  x1={start.x}
                  y1={start.y}
                  x2={tempWire.endX}
                  y2={tempWire.endY}
                  stroke={COLORS.wireActive}
                  strokeWidth="2"
                  strokeDasharray="5,5"
                  pointerEvents="none"
              />
            );
        })()}

        {components.map(comp => {
            const ports = getPorts(comp);
            const isSelected = selectedIds.includes(comp.id);
            const current = isSimulating ? (componentCurrents[comp.id] || 0) : 0;
            let power = 0;
            if (isSimulating && (comp.type === 'resistor' || comp.type === 'bulb')) {
               const resistance = comp.properties.resistance || 0;
               power = current * current * resistance;
            }

            // Larger touch hit area on phones/tablets/coarse pointers for reliable port tapping
            const portHitRadius = isTouchLayout ? 20 : 13.5;

            return (
                <g 
                    key={comp.id} 
                    transform={`translate(${comp.x}, ${comp.y}) rotate(${comp.rotation}, 40, 0)`}
                    onMouseDown={(e) => handleComponentMouseDown(e, comp.id)}
                    onMouseUp={(e) => handleComponentMouseUp(e, comp.id)}
                    onTouchStart={(e) => handleComponentTouchStart(e, comp.id)}
                    className={`hover:opacity-80 ${activeTool === 'scissors' ? 'cursor-pointer' : activeTool === 'select' ? 'cursor-move' : 'cursor-default'}`}
                >
                    {isSelected && comp.type === 'ground' && (
                         <rect x="17.5" y="-12" width="45" height="54" fill="transparent" stroke={COLORS.selected} strokeWidth="1" strokeDasharray="4 2" rx="4" />
                    )}
                    {isSelected && comp.type !== 'connector' && comp.type !== 'ground' && (
                         <rect x="-5" y="-25" width="90" height="50" fill="transparent" stroke={COLORS.selected} strokeWidth="1" strokeDasharray="4 2" rx="4" />
                    )}

                    {renderComponentShape(comp)}

                    {/* 2D Visualization Data: Current */}
                    {settings.showCurrent2D && comp.type !== 'connector' && comp.type !== 'ground' && isSimulating && (
                        <text x="40" y="-35" textAnchor="middle" fontSize="9" fontWeight="bold" fill="#2563eb" className="pointer-events-none select-none" transform={`rotate(${-comp.rotation} 40 -35)`}>
                            {Math.abs(current).toFixed(2)}A
                        </text>
                    )}

                    {/* 2D Visualization Data: Power */}
                    {settings.showPower2D && (comp.type === 'resistor' || comp.type === 'bulb') && isSimulating && (
                         <text x="40" y="-25" textAnchor="middle" fontSize="9" fontWeight="bold" fill="#d97706" className="pointer-events-none select-none" transform={`rotate(${-comp.rotation} 40 -25)`}>
                             {power.toFixed(2)}W
                         </text>
                    )}
                    
                    {ports.map((port, idx) => {
                        // Updated localX for 40px spacing on connector
                        let localX = 0;
                        if (comp.type === 'connector') {
                            localX = idx * 40;
                        } else if (comp.type === 'ground') {
                            localX = 40;
                        } else {
                            localX = (port.id.endsWith('_p1') ? 0 : 80);
                        }
                        
                        const v = isSimulating ? (nodeVoltages[port.id] || 0) : 0;
                        const portFill = isSimulating ? getVoltageColor(v) : COLORS.port;
                        const isWireStartPort = tempWire?.startPortId === port.id;
                        
                        return (
                            <g key={port.id}>
                                {/* Only render the interactive hit area circle when using Wire Tool. 
                                    This prevents it from blocking component selection clicks in Cursor Tool. */}
                                {activeTool === 'wire' && (
                                    <circle 
                                        cx={localX}
                                        cy={0}
                                        r={portHitRadius} 
                                        fill="transparent"
                                        className="cursor-crosshair"
                                        onMouseDown={(e) => handlePortMouseDown(e, port.id)}
                                        onMouseUp={(e) => handlePortMouseUp(e, port.id)}
                                        onTouchStart={(e) => handlePortTouchStart(e, port.id)}
                                    />
                                )}
                                {isWireStartPort && (
                                    <circle
                                        cx={localX}
                                        cy={0}
                                        r={11}
                                        fill="rgba(245, 158, 11, 0.22)"
                                        stroke={COLORS.wireActive}
                                        strokeWidth="2.5"
                                        className="pointer-events-none"
                                    />
                                )}
                                <circle 
                                    cx={localX}
                                    cy={0}
                                    r={6}
                                    fill={isWireStartPort ? COLORS.wireActive : portFill}
                                    stroke="white"
                                    strokeWidth="1"
                                    className="pointer-events-none transition-colors"
                                />
                                {/* 2D Visualization Data: Potentials */}
                                {settings.showPotentials2D && isSimulating && (
                                     <text x={localX} y={-15} textAnchor="middle" fontSize="9" fontWeight="bold" fill="#16a34a" className="pointer-events-none select-none" transform={`rotate(${-comp.rotation} ${localX} -15)`}>
                                        {v.toFixed(1)}V
                                     </text>
                                )}
                            </g>
                        );
                    })}
                    {(comp.type === 'battery' || comp.type === 'resistor' || comp.type === 'capacitor' || comp.type === 'inductor' || comp.type === 'ac_source') && (
                        <text x="40" y="30" textAnchor="middle" fontSize="10" className="pointer-events-none select-none text-gray-500" transform={`rotate(${-comp.rotation} 40 30)`}>
                            {comp.type === 'battery' ? `${comp.properties.voltage}V` :
                             comp.type === 'resistor' ? `${comp.properties.resistance}Ω` :
                             comp.type === 'capacitor' ? `${comp.properties.capacitance ?? INITIAL_CAPACITANCE}μF` :
                             comp.type === 'inductor' ? `${comp.properties.inductance ?? INITIAL_INDUCTANCE}mH` :
                             comp.type === 'ac_source' ? `${comp.properties.amplitude ?? INITIAL_AC_AMPLITUDE}V ${comp.properties.frequency ?? INITIAL_AC_FREQUENCY}Hz` : ''}
                        </text>
                    )}
                </g>
            );
        })}

        {selectionBox && (
            <rect 
                x={Math.min(selectionBox.startX, selectionBox.endX)}
                y={Math.min(selectionBox.startY, selectionBox.endY)}
                width={Math.abs(selectionBox.endX - selectionBox.startX)}
                height={Math.abs(selectionBox.endY - selectionBox.startY)}
                fill="rgba(59, 130, 246, 0.1)"
                stroke="#3b82f6"
                strokeWidth="1"
                strokeDasharray="4,4"
            />
        )}
      </svg>
    </div>
  );
};