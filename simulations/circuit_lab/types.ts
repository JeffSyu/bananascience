export type ComponentType =
  | 'battery'
  | 'resistor'
  | 'bulb'
  | 'wire'
  | 'switch'
  | 'voltmeter'
  | 'ammeter'
  | 'connector'
  | 'ground'
  | 'capacitor'
  | 'inductor'
  | 'ac_source';

export type ViewMode = '2d' | '3d';

export interface Component {
  id: string;
  type: ComponentType;
  x: number;
  y: number;
  rotation: number; // 0, 90, 180, 270
  properties: {
    voltage?: number;      // For battery (V)
    resistance?: number;   // For resistor and bulb (Ω)
    capacitance?: number;  // For capacitor (μF)
    inductance?: number;   // For inductor (mH)
    frequency?: number;    // For ac_source (Hz)
    amplitude?: number;    // For ac_source (V)
    isOn?: boolean;        // For switch
    portsCount?: number;   // For connector
    ammeterRange?: number;   // For ammeter: 0.1, 1, 10
    voltmeterRange?: number; // For voltmeter: 3, 10, 30
    bias?: number;         // For ground (voltage offset) & ac_source (DC offset), default 0
  };
}

// A connection point on a component
export interface Port {
  id: string;
  componentId: string;
  offsetX: number;
  offsetY: number;
}

// A wire connects two ports
export interface Connection {
  id: string;
  sourceId: string; // Port ID
  targetId: string; // Port ID
}

export interface GlobalSettings {
  animationSpeed: number;
  wireResistance: number;
  batteryResistance: number;
  ammeterLimit: number;
  timeScale: number; // Transient simulation time multiplier (sim seconds per real second)
  // 2D Visualization Settings
  showCurrent2D: boolean;
  showPotentials2D: boolean;
  showPower2D: boolean;
}

export interface View3DSettings {
  showPotentials: boolean;
  showCurrents: boolean;
  showValues: boolean; // Resistance and Power
}

export interface ComponentRms {
  vRms: number;
  iRms: number;
}

export interface WaveformSample {
  t: number;
  v: number;
  i: number;
}

// For the solver
export interface SimulationResult {
  nodeVoltages: Record<string, number>; // Node ID -> Voltage
  componentCurrents: Record<string, number>; // Component ID -> Current
  connectionCurrents: Record<string, number>; // Connection ID -> Current
  componentRms?: Record<string, ComponentRms>; // Component ID -> RMS metrics
}
