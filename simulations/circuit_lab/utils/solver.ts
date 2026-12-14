import { Component, Connection, Port, GlobalSettings } from '../types';
import {
  INITIAL_BATTERY_VOLTAGE,
  INITIAL_CAPACITANCE,
  INITIAL_INDUCTANCE,
  INITIAL_AC_FREQUENCY,
  INITIAL_AC_AMPLITUDE,
  INITIAL_AC_BIAS,
} from '../constants';

export interface TransientState {
  time: number; // Simulation time in seconds
  capacitorVoltages: Record<string, number>; // compId -> V(p1) - V(p2)
  inductorCurrents: Record<string, number>; // compId -> I (p1 -> p2)
}

export function createTransientState(): TransientState {
  return {
    time: 0,
    capacitorVoltages: {},
    inductorCurrents: {},
  };
}

export function hasDynamicComponents(components: Component[]): boolean {
  return components.some(
    (c) => c.type === 'capacitor' || c.type === 'inductor' || c.type === 'ac_source'
  );
}

// Fast Gaussian elimination with partial pivoting using flat Float64Array
function solveLinearSystem(M: Float64Array, x: Float64Array, n: number): Float64Array {
  if (n === 0) return new Float64Array(0);

  for (let i = 0; i < n; i++) {
    // Pivot selection
    let maxEl = Math.abs(M[i * n + i]);
    let maxRow = i;
    for (let k = i + 1; k < n; k++) {
      const val = Math.abs(M[k * n + i]);
      if (val > maxEl) {
        maxEl = val;
        maxRow = k;
      }
    }

    // Swap rows if needed
    if (maxRow !== i) {
      const rowI = i * n;
      const rowMax = maxRow * n;
      for (let j = i; j < n; j++) {
        const tmp = M[rowI + j];
        M[rowI + j] = M[rowMax + j];
        M[rowMax + j] = tmp;
      }
      const tmpX = x[i];
      x[i] = x[maxRow];
      x[maxRow] = tmpX;
    }

    const pivot = M[i * n + i];
    if (Math.abs(pivot) < 1e-18) continue;

    // Eliminate column i below pivot
    const rowI = i * n;
    const xI = x[i];
    for (let k = i + 1; k < n; k++) {
      const rowK = k * n;
      const factor = M[rowK + i] / pivot;
      if (!isFinite(factor) || factor === 0) continue;
      M[rowK + i] = 0;
      for (let j = i + 1; j < n; j++) {
        M[rowK + j] -= factor * M[rowI + j];
      }
      x[k] -= factor * xI;
    }
  }

  // Back substitution
  const result = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    const rowI = i * n;
    let sum = 0;
    for (let j = i + 1; j < n; j++) {
      sum += M[rowI + j] * result[j];
    }
    const pivot = M[rowI + i];
    const val = Math.abs(pivot) > 1e-18 ? (x[i] - sum) / pivot : 0;
    result[i] = isFinite(val) ? val : 0;
  }

  return result;
}

function getComponentResistance(comp: Component): number {
  if (comp.type === 'switch') return comp.properties.isOn ? 0.001 : 1e9;
  if (comp.type === 'voltmeter') return 10e6; // 10 MegaOhm (Ideal Voltmeter)
  if (comp.type === 'ammeter') return 0.001; // 1 milliOhm (Ideal Ammeter)
  return comp.properties.resistance || 1e-6;
}

export interface SolveCircuitOutput {
  nodeVoltages: Record<string, number>;
  componentCurrents: Record<string, number>;
  connectionCurrents: Record<string, number>;
}

/**
 * Solves the circuit for either static DC (dt === 0 / no transientState) or one Backward-Euler
 * transient time step (dt > 0 with transientState mutated in-place for high performance).
 */
export function solveCircuit(
  components: Component[],
  connections: Connection[],
  getPorts: (c: Component) => Port[],
  settings: GlobalSettings,
  transientState?: TransientState,
  dt: number = 0
): SolveCircuitOutput {
  const uniqueNodes = new Set<string>();
  const portsCache = new Map<string, Port[]>();

  for (let i = 0; i < components.length; i++) {
    const c = components[i];
    const ports = getPorts(c);
    portsCache.set(c.id, ports);
    for (let j = 0; j < ports.length; j++) {
      uniqueNodes.add(ports[j].id);
    }
  }

  const nodesArray = Array.from(uniqueNodes);
  const nodeMap = new Map<string, number>();
  for (let i = 0; i < nodesArray.length; i++) {
    nodeMap.set(nodesArray[i], i);
  }

  const hasExplicitGround = components.some((c) => c.type === 'ground');
  if (nodesArray.length < 2 && !hasExplicitGround) {
    return { nodeVoltages: {}, componentCurrents: {}, connectionCurrents: {} };
  }

  // Advance simulation time if stepping transiently
  const simTime = transientState ? transientState.time + dt : 0;
  if (transientState && dt > 0) {
    transientState.time = simTime;
  }

  // Voltage sources (DC Battery & AC Source) and Inductors get MNA branch current rows
  const voltageSources: Component[] = [];
  const inductors: Component[] = [];
  const capacitors: Component[] = [];

  for (let i = 0; i < components.length; i++) {
    const c = components[i];
    if (c.type === 'battery' || c.type === 'ac_source') {
      voltageSources.push(c);
    } else if (c.type === 'inductor') {
      inductors.push(c);
    } else if (c.type === 'capacitor') {
      capacitors.push(c);
    }
  }

  const numNodes = nodesArray.length;
  const numVSources = voltageSources.length;
  const numInductors = inductors.length;
  const size = numNodes + numVSources + numInductors;

  const matrix = new Float64Array(size * size);
  const rhs = new Float64Array(size);

  const addConductance = (n1: number, n2: number, G: number) => {
    matrix[n1 * size + n1] += G;
    matrix[n1 * size + n2] -= G;
    matrix[n2 * size + n1] -= G;
    matrix[n2 * size + n2] += G;
  };

  // 1. Passive resistive elements & connectors
  for (let i = 0; i < components.length; i++) {
    const comp = components[i];
    if (
      comp.type === 'resistor' ||
      comp.type === 'bulb' ||
      comp.type === 'switch' ||
      comp.type === 'voltmeter' ||
      comp.type === 'ammeter'
    ) {
      const ports = portsCache.get(comp.id);
      if (!ports || ports.length !== 2) continue;
      const n1 = nodeMap.get(ports[0].id);
      const n2 = nodeMap.get(ports[1].id);
      if (n1 === undefined || n2 === undefined) continue;

      const R = getComponentResistance(comp);
      addConductance(n1, n2, 1 / R);
    } else if (comp.type === 'connector') {
      const ports = portsCache.get(comp.id);
      if (!ports) continue;
      for (let j = 0; j < ports.length - 1; j++) {
        const n1 = nodeMap.get(ports[j].id);
        const n2 = nodeMap.get(ports[j + 1].id);
        if (n1 !== undefined && n2 !== undefined) {
          addConductance(n1, n2, 100); // 0.01 Ohm bus bar
        }
      }
    }
  }

  // 2. Capacitors (Backward Euler companion model: Geq = C/dt in parallel with Ieq = Geq * Vprev)
  for (let i = 0; i < capacitors.length; i++) {
    const comp = capacitors[i];
    const ports = portsCache.get(comp.id);
    if (!ports || ports.length !== 2) continue;
    const n1 = nodeMap.get(ports[0].id);
    const n2 = nodeMap.get(ports[1].id);
    if (n1 === undefined || n2 === undefined) continue;

    if (dt > 0 && transientState) {
      const C = Math.max(1e-12, (comp.properties.capacitance ?? INITIAL_CAPACITANCE) * 1e-6);
      const Geq = C / dt;
      const vPrev = transientState.capacitorVoltages[comp.id] ?? 0;
      const Ieq = Geq * vPrev;

      addConductance(n1, n2, Geq);
      // Current leaving n1 into capacitor is Geq*(V1 - V2) - Ieq => move -Ieq to RHS
      rhs[n1] += Ieq;
      rhs[n2] -= Ieq;
    } else {
      // Static DC fallback: open circuit with tiny leakage
      addConductance(n1, n2, 1e-12);
    }
  }

  // 3. Wires (Connections)
  const wireR = Math.max(1e-6, settings.wireResistance);
  const WIRE_G = 1 / wireR;

  for (let i = 0; i < connections.length; i++) {
    const conn = connections[i];
    const n1 = nodeMap.get(conn.sourceId);
    const n2 = nodeMap.get(conn.targetId);
    if (n1 !== undefined && n2 !== undefined) {
      addConductance(n1, n2, WIRE_G);
    }
  }

  // 4. Voltage Sources (Batteries & AC Power Sources)
  const internalR = Math.max(0, settings.batteryResistance);
  for (let i = 0; i < numVSources; i++) {
    const comp = voltageSources[i];
    const ports = portsCache.get(comp.id);
    if (!ports || ports.length !== 2) continue;

    const nPositive = nodeMap.get(ports[0].id);
    const nNegative = nodeMap.get(ports[1].id);
    if (nPositive === undefined || nNegative === undefined) continue;

    const sourceIdx = numNodes + i;
    let voltage = 0;
    if (comp.type === 'battery') {
      voltage = comp.properties.voltage ?? INITIAL_BATTERY_VOLTAGE;
    } else {
      const freq = Math.max(0, comp.properties.frequency ?? INITIAL_AC_FREQUENCY);
      const amp = comp.properties.amplitude ?? INITIAL_AC_AMPLITUDE;
      const bias = comp.properties.bias ?? INITIAL_AC_BIAS;
      voltage = bias + amp * Math.sin(2 * Math.PI * freq * simTime);
    }

    // KCL convention: I_src enters nPositive from external circuit (so I_src = -I_out)
    // Terminal voltage drop under load: Vpos - Vneg = V_source - I_out * R_int = V_source + I_src * R_int
    // => Vpos - Vneg - R_int * I_src = V_source
    matrix[sourceIdx * size + nPositive] = 1;
    matrix[sourceIdx * size + nNegative] = -1;
    matrix[sourceIdx * size + sourceIdx] = -internalR;
    rhs[sourceIdx] = voltage;

    matrix[nPositive * size + sourceIdx] += 1;
    matrix[nNegative * size + sourceIdx] -= 1;
  }

  // 5. Inductors (MNA branch current I_L flowing p1 -> p2)
  // Backward Euler: V1 - V2 = R_series * I_L + (L/dt) * (I_L - I_prev)
  // => V1 - V2 - (R_series + L/dt) * I_L = -(L/dt) * I_prev
  for (let i = 0; i < numInductors; i++) {
    const comp = inductors[i];
    const ports = portsCache.get(comp.id);
    if (!ports || ports.length !== 2) continue;

    const n1 = nodeMap.get(ports[0].id);
    const n2 = nodeMap.get(ports[1].id);
    if (n1 === undefined || n2 === undefined) continue;

    const indIdx = numNodes + numVSources + i;
    const Rseries = 1e-4;

    if (dt > 0 && transientState) {
      const L = Math.max(1e-9, (comp.properties.inductance ?? INITIAL_INDUCTANCE) * 1e-3);
      const iPrev = transientState.inductorCurrents[comp.id] ?? 0;
      const LOverDt = L / dt;
      const Req = Rseries + LOverDt;

      matrix[indIdx * size + n1] = 1;
      matrix[indIdx * size + n2] = -1;
      matrix[indIdx * size + indIdx] = -Req;
      rhs[indIdx] = -LOverDt * iPrev;
    } else {
      // Static DC fallback: short circuit with tiny series resistance
      matrix[indIdx * size + n1] = 1;
      matrix[indIdx * size + n2] = -1;
      matrix[indIdx * size + indIdx] = -Rseries;
      rhs[indIdx] = 0;
    }

    // Current leaving n1 into inductor is +I_L, entering n2 is -I_L
    matrix[n1 * size + indIdx] += 1;
    matrix[n2 * size + indIdx] -= 1;
  }

  // 6. Ground Constraint and Floating Node Stability
  for (let i = 0; i < numNodes; i++) {
    matrix[i * size + i] += 1e-9;
  }

  let hasGround = false;
  for (let i = 0; i < components.length; i++) {
    const gComp = components[i];
    if (gComp.type !== 'ground') continue;
    const ports = portsCache.get(gComp.id);
    if (ports && ports.length > 0) {
      const nodeIdx = nodeMap.get(ports[0].id);
      if (nodeIdx !== undefined) {
        const rowOffset = nodeIdx * size;
        for (let j = 0; j < size; j++) matrix[rowOffset + j] = 0;
        matrix[rowOffset + nodeIdx] = 1;
        rhs[nodeIdx] = gComp.properties.bias || 0;
        hasGround = true;
      }
    }
  }

  // Fallback: If no explicit ground, reference Negative terminal of first voltage source (battery or AC source)
  if (!hasGround && numVSources > 0) {
    const ports = portsCache.get(voltageSources[0].id);
    if (ports && ports.length > 1) {
      const idx = nodeMap.get(ports[1].id);
      if (idx !== undefined) {
        const rowOffset = idx * size;
        for (let j = 0; j < size; j++) matrix[rowOffset + j] = 0;
        matrix[rowOffset + idx] = 1;
        rhs[idx] = 0;
      }
    }
  }

  // Solve linear system
  const solution = solveLinearSystem(matrix, rhs, size);

  // Parse node voltages
  const nodeVoltages: Record<string, number> = {};
  for (let i = 0; i < numNodes; i++) {
    nodeVoltages[nodesArray[i]] = solution[i];
  }

  const componentCurrents: Record<string, number> = {};
  const connectionCurrents: Record<string, number> = {};

  // Calculate resistive, capacitor, connector, and ground currents
  for (let i = 0; i < components.length; i++) {
    const comp = components[i];
    if (
      comp.type === 'resistor' ||
      comp.type === 'bulb' ||
      comp.type === 'switch' ||
      comp.type === 'voltmeter' ||
      comp.type === 'ammeter'
    ) {
      const ports = portsCache.get(comp.id);
      if (ports && ports.length === 2) {
        const v1 = nodeVoltages[ports[0].id] || 0;
        const v2 = nodeVoltages[ports[1].id] || 0;
        const R = getComponentResistance(comp);
        componentCurrents[comp.id] = (v1 - v2) / R;
      }
    } else if (comp.type === 'capacitor') {
      const ports = portsCache.get(comp.id);
      if (ports && ports.length === 2) {
        const v1 = nodeVoltages[ports[0].id] || 0;
        const v2 = nodeVoltages[ports[1].id] || 0;
        const vNew = v1 - v2;
        if (dt > 0 && transientState) {
          const C = Math.max(1e-12, (comp.properties.capacitance ?? INITIAL_CAPACITANCE) * 1e-6);
          const vPrev = transientState.capacitorVoltages[comp.id] ?? 0;
          const iNew = (C / dt) * (vNew - vPrev);
          transientState.capacitorVoltages[comp.id] = isFinite(vNew) ? vNew : 0;
          componentCurrents[comp.id] = isFinite(iNew) ? iNew : 0;
        } else {
          componentCurrents[comp.id] = 0;
        }
      }
    } else if (comp.type === 'connector' || comp.type === 'ground') {
      componentCurrents[comp.id] = 0;
    }
  }

  // Voltage Source currents
  for (let i = 0; i < numVSources; i++) {
    const comp = voltageSources[i];
    componentCurrents[comp.id] = solution[numNodes + i];
  }

  // Inductor currents + update state
  for (let i = 0; i < numInductors; i++) {
    const comp = inductors[i];
    const iNew = solution[numNodes + numVSources + i];
    const safeI = isFinite(iNew) ? iNew : 0;
    componentCurrents[comp.id] = safeI;
    if (transientState) {
      transientState.inductorCurrents[comp.id] = safeI;
    }
  }

  // Wire currents
  for (let i = 0; i < connections.length; i++) {
    const conn = connections[i];
    const v1 = nodeVoltages[conn.sourceId] || 0;
    const v2 = nodeVoltages[conn.targetId] || 0;
    connectionCurrents[conn.id] = (v1 - v2) / wireR;
  }

  return { nodeVoltages, componentCurrents, connectionCurrents };
}
