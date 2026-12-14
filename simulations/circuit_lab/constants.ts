import { GlobalSettings } from './types';

export const GRID_SIZE = 20;
export const MAX_HISTORY_LENGTH = 50;

export const COLORS = {
  wire: '#374151', // gray-700
  wireActive: '#fbbf24', // amber-400
  wireShort: '#ef4444', // red-500
  capacitor: '#0284c7', // sky-600
  inductor: '#d97706', // amber-600
  ac_source: '#7c3aed', // violet-600
  connector: '#1f2937', // gray-800
  ground: '#4b5563', // gray-600
  selected: '#8b5cf6', // violet-500
  port: '#ef4444', // red-500
};

export const COLOR_VOLTAGE_LOW: [number, number, number] = [23, 37, 84]; // blue-950 (Dark Blue)
export const COLOR_VOLTAGE_HIGH: [number, number, number] = [245, 158, 11]; // amber-500 (Orange/Yellow)

export const COMPONENT_LABELS: Record<string, string> = {
  battery: '電池',
  ac_source: '交流電源',
  resistor: '電阻',
  capacitor: '電容',
  inductor: '電感',
  bulb: '燈泡',
  switch: '開關',
  voltmeter: '伏特計',
  ammeter: '安培計',
  connector: '連接器',
  ground: '接地',
  wire: '導線',
};

export const getComponentLabel = (type: string): string => COMPONENT_LABELS[type] || type;

export const INITIAL_BATTERY_VOLTAGE = 9;
export const INITIAL_RESISTANCE = 10;
export const INITIAL_BULB_RESISTANCE = 5;
export const INITIAL_CAPACITANCE = 100; // μF
export const INITIAL_INDUCTANCE = 100; // mH
export const INITIAL_AC_FREQUENCY = 60; // Hz
export const INITIAL_AC_AMPLITUDE = 9; // V
export const INITIAL_AC_BIAS = 0; // V
export const INITIAL_CONNECTOR_PORTS = 3;
export const INITIAL_GROUND_BIAS = 0;
export const DEFAULT_AMMETER_RANGE = 10; // 10A
export const DEFAULT_VOLTMETER_RANGE = 30; // 30V
export const SHORT_CIRCUIT_CURRENT = 100; // Amps
export const DEFAULT_TIME_SCALE = 0.005; // 5ms sim time per real second

export const TIME_SCALE_OPTIONS = [
  { value: 0.001, label: '0.001x (極慢)' },
  { value: 0.002, label: '0.002x' },
  { value: 0.005, label: '0.005x (預設)' },
  { value: 0.01, label: '0.01x' },
  { value: 0.02, label: '0.02x' },
  { value: 0.05, label: '0.05x' },
  { value: 0.1, label: '0.1x' },
  { value: 0.5, label: '0.5x' },
  { value: 1, label: '1x (即時)' },
];

export const DEFAULT_SETTINGS: GlobalSettings = {
  animationSpeed: 1,
  wireResistance: 0,
  batteryResistance: 0,
  ammeterLimit: 10,
  timeScale: DEFAULT_TIME_SCALE,
  showCurrent2D: false,
  showPotentials2D: false,
  showPower2D: false,
};
