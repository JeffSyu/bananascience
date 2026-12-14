import React, { useRef } from 'react';
import { Component, Connection, ViewMode, Port, SimulationResult } from '../types';
import {
  RotateCw,
  Copy,
  Trash2,
  Layers,
  Battery,
  Activity,
  Lightbulb,
  ToggleLeft,
  Gauge,
  CircuitBoard,
  GripHorizontal,
  Plus,
  Minus,
  ArrowDownToLine,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import {
  DEFAULT_AMMETER_RANGE,
  DEFAULT_VOLTMETER_RANGE,
  INITIAL_CAPACITANCE,
  INITIAL_INDUCTANCE,
  INITIAL_AC_FREQUENCY,
  INITIAL_AC_AMPLITUDE,
  INITIAL_AC_BIAS,
  getComponentLabel,
} from '../constants';
import { WheelNumberInput, useWheelAdjust } from './WheelNumberInput';
import { AcSourceIcon, CapacitorIcon, InductorIcon } from './CircuitIcons';

const ConnectorPortsControl: React.FC<{
  portsCount: number;
  onChange: (nextCount: number) => void;
}> = ({ portsCount, onChange }) => {
  const containerRef = useRef<HTMLDivElement>(null);

  useWheelAdjust(containerRef, {
    value: portsCount,
    step: 1,
    min: 3,
    onValueChange: (nextVal) => onChange(Math.max(3, Math.round(nextVal))),
  });

  return (
    <div
      ref={containerRef}
      title="可直接使用滑鼠滾輪調整連接點數量"
      className="flex items-center justify-between border rounded p-1 bg-gray-50"
    >
      <button
        onClick={() => {
          if (portsCount > 3) onChange(portsCount - 1);
        }}
        disabled={portsCount <= 3}
        className="p-1 hover:bg-white rounded shadow-sm disabled:opacity-30 transition-all text-gray-600"
      >
        <Minus size={14} />
      </button>
      <span className="font-mono font-bold text-sm text-gray-800">{portsCount}</span>
      <button
        onClick={() => onChange(portsCount + 1)}
        className="p-1 hover:bg-white rounded shadow-sm transition-all text-gray-600"
      >
        <Plus size={14} />
      </button>
    </div>
  );
};

interface PropertiesPanelProps {
  selectedComponents: Component[];
  selectedConnections: Connection[];
  onUpdate: (idOrIds: string | string[], updates: Partial<Component['properties']>) => void;
  onDelete: (ids: string[]) => void;
  onRotate: (ids: string[]) => void;
  onDuplicate: (ids: string[]) => void;
  viewMode: ViewMode;
  simulationResults: SimulationResult;
  getPorts: (c: Component) => Port[];
  isOpen: boolean;
  onToggle: () => void;
  onInspectWaveform?: (componentId: string) => void;
}

const ComponentActionBar: React.FC<{
  onRotate: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  canRotate?: boolean;
  canDuplicate?: boolean;
  isMulti?: boolean;
}> = ({ onRotate, onDuplicate, onDelete, canRotate = true, canDuplicate = true, isMulti = false }) => (
  <div className="p-3 border-t bg-white flex-shrink-0 grid grid-cols-3 gap-2 shadow-[0_-1px_3px_rgba(0,0,0,0.05)]">
    <button
      type="button"
      onClick={onRotate}
      disabled={!canRotate}
      className="h-9 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center justify-center border border-blue-100"
      title={isMulti ? '整體旋轉 90° (Alt+R)' : '旋轉 90° (Alt+R)'}
      aria-label={isMulti ? '整體旋轉' : '旋轉'}
    >
      <RotateCw size={16} />
    </button>
    <button
      type="button"
      onClick={onDuplicate}
      disabled={!canDuplicate}
      className="h-9 rounded bg-gray-100 text-gray-700 hover:bg-gray-200 disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center justify-center border border-gray-200"
      title="拷貝 (Ctrl+D)"
      aria-label="拷貝"
    >
      <Copy size={16} />
    </button>
    <button
      type="button"
      onClick={onDelete}
      className="h-9 rounded bg-red-50 text-red-600 hover:bg-red-100 transition-colors flex items-center justify-center border border-red-100"
      title="刪除 (Delete)"
      aria-label="刪除"
    >
      <Trash2 size={16} />
    </button>
  </div>
);

const getIconForType = (type: string) => {
  switch (type) {
    case 'battery': return <Battery size={14} />;
    case 'ac_source': return <AcSourceIcon size={14} />;
    case 'resistor': return <Activity size={14} />;
    case 'capacitor': return <CapacitorIcon size={14} />;
    case 'inductor': return <InductorIcon size={14} />;
    case 'bulb': return <Lightbulb size={14} />;
    case 'switch': return <ToggleLeft size={14} />;
    case 'voltmeter': return <Gauge size={14} />;
    case 'ammeter': return <CircuitBoard size={14} />;
    case 'connector': return <GripHorizontal size={14} />;
    case 'ground': return <ArrowDownToLine size={14} />;
    default: return null;
  }
};

const cleanZero = (v: number) => (Math.abs(v) < 0.0005 ? 0 : v);

const NumericField: React.FC<{
  label: string;
  unit?: string;
  value: number | undefined;
  onChange: (val: number) => void;
  step?: number;
  min?: number;
  compact?: boolean;
  helperText?: string;
}> = ({ label, unit, value, onChange, step = 1, min, compact = false, helperText }) => {
  const inputClass = compact
    ? 'w-full border rounded px-2 py-1 text-sm bg-gray-50 focus:bg-white focus:ring-1 focus:ring-blue-500 outline-none transition-all'
    : 'w-full border rounded px-2 py-1 text-sm focus:ring-1 focus:ring-blue-500 outline-none';

  return (
    <div>
      <label
        className={
          compact
            ? 'block text-[10px] font-medium text-gray-500 uppercase mb-0.5'
            : 'block text-xs font-medium text-gray-700 mb-1'
        }
      >
        {label}
      </label>
      <div className={unit ? 'flex items-center gap-1' : undefined}>
        <WheelNumberInput
          value={value}
          onValueChange={onChange}
          className={inputClass}
          step={step}
          min={min}
        />
        {unit && <span className="text-xs text-gray-400">{unit}</span>}
      </div>
      {!compact && helperText && <p className="text-[10px] text-gray-400 mt-1">{helperText}</p>}
    </div>
  );
};

const ComponentPropertyFields: React.FC<{
  comp: Component;
  onUpdate: (id: string, updates: Partial<Component['properties']>) => void;
  compact?: boolean;
}> = ({ comp, onUpdate, compact = false }) => {
  const { type, properties } = comp;
  const isResistive = type === 'resistor' || type === 'bulb';

  if (type === 'battery') {
    return (
      <NumericField
        label={compact ? '電壓 (Voltage)' : '電壓 (V)'}
        unit={compact ? 'V' : undefined}
        value={properties.voltage}
        onChange={(nextVal) => onUpdate(comp.id, { voltage: nextVal })}
        step={0.5}
        compact={compact}
      />
    );
  }

  if (type === 'ac_source') {
    return (
      <div className={compact ? 'space-y-1.5' : 'space-y-3'}>
        <NumericField
          label={compact ? '頻率 (Frequency)' : '頻率 (Hz)'}
          unit={compact ? 'Hz' : undefined}
          value={properties.frequency ?? INITIAL_AC_FREQUENCY}
          onChange={(nextVal) => onUpdate(comp.id, { frequency: Math.max(0.1, nextVal) })}
          min={0.1}
          step={1}
          compact={compact}
        />
        <NumericField
          label={compact ? '振幅 (Amplitude)' : '振幅 (V)'}
          unit={compact ? 'V' : undefined}
          value={properties.amplitude ?? INITIAL_AC_AMPLITUDE}
          onChange={(nextVal) => onUpdate(comp.id, { amplitude: Math.max(0, nextVal) })}
          min={0}
          step={0.5}
          compact={compact}
        />
        <NumericField
          label={compact ? '偏壓 (DC Offset)' : '偏壓 (DC Offset) (V)'}
          unit={compact ? 'V' : undefined}
          value={properties.bias ?? INITIAL_AC_BIAS}
          onChange={(nextVal) => onUpdate(comp.id, { bias: nextVal })}
          step={0.5}
          compact={compact}
        />
        {!compact && (
          <p className="text-[10px] text-gray-400">輸出波形：V(t) = 偏壓 + 振幅 × sin(2πft)</p>
        )}
      </div>
    );
  }

  if (isResistive) {
    return (
      <NumericField
        label={compact ? '電阻 (Resistance)' : '電阻 (Ω)'}
        unit={compact ? 'Ω' : undefined}
        value={properties.resistance}
        onChange={(nextVal) => onUpdate(comp.id, { resistance: nextVal })}
        min={0.1}
        step={1}
        compact={compact}
      />
    );
  }

  if (type === 'capacitor') {
    return (
      <NumericField
        label={compact ? '電容 (Capacitance)' : '電容 (μF)'}
        unit={compact ? 'μF' : undefined}
        value={properties.capacitance ?? INITIAL_CAPACITANCE}
        onChange={(nextVal) => onUpdate(comp.id, { capacitance: Math.max(0.1, nextVal) })}
        min={0.1}
        step={10}
        compact={compact}
        helperText="單位為微法拉 (μF)，預設 100 μF。"
      />
    );
  }

  if (type === 'inductor') {
    return (
      <NumericField
        label={compact ? '電感 (Inductance)' : '電感 (mH)'}
        unit={compact ? 'mH' : undefined}
        value={properties.inductance ?? INITIAL_INDUCTANCE}
        onChange={(nextVal) => onUpdate(comp.id, { inductance: Math.max(0.1, nextVal) })}
        min={0.1}
        step={10}
        compact={compact}
        helperText="單位為毫亨利 (mH)，預設 100 mH。"
      />
    );
  }

  if (type === 'switch') {
    return (
      <label
        className={
          compact
            ? 'flex items-center space-x-2 cursor-pointer select-none border rounded p-1 hover:bg-gray-50'
            : 'flex items-center space-x-2 cursor-pointer select-none'
        }
      >
        <input
          type="checkbox"
          checked={properties.isOn}
          onChange={(e) => onUpdate(comp.id, { isOn: e.target.checked })}
          className="rounded text-blue-600 focus:ring-blue-500"
        />
        <span className={compact ? 'text-xs font-medium text-gray-700' : 'text-sm text-gray-700'}>
          {compact ? (properties.isOn ? '通路 (開啟)' : '斷路 (關閉)') : '通路 (開啟)'}
        </span>
      </label>
    );
  }

  if (type === 'ground') {
    return (
      <NumericField
        label={compact ? '偏壓 (Bias)' : '偏壓 (Bias) (V)'}
        unit={compact ? 'V' : undefined}
        value={properties.bias}
        onChange={(nextVal) => onUpdate(comp.id, { bias: nextVal })}
        step={0.5}
        compact={compact}
        helperText="設定接地點的絕對電位。預設為 0V。"
      />
    );
  }

  if (compact) return null;

  if (type === 'voltmeter') {
    return (
      <div>
        <label className="block text-xs font-medium text-gray-700 mb-1">伏特計檔位 (範圍)</label>
        <select
          value={properties.voltmeterRange || DEFAULT_VOLTMETER_RANGE}
          onChange={(e) => onUpdate(comp.id, { voltmeterRange: parseFloat(e.target.value) })}
          className="w-full border rounded px-2 py-1 text-sm focus:ring-1 focus:ring-blue-500 outline-none bg-white"
        >
          <option value="3">3 V</option>
          <option value="10">10 V</option>
          <option value="30">30 V</option>
        </select>
      </div>
    );
  }

  if (type === 'ammeter') {
    return (
      <div>
        <label className="block text-xs font-medium text-gray-700 mb-1">安培計檔位 (範圍)</label>
        <select
          value={properties.ammeterRange || DEFAULT_AMMETER_RANGE}
          onChange={(e) => onUpdate(comp.id, { ammeterRange: parseFloat(e.target.value) })}
          className="w-full border rounded px-2 py-1 text-sm focus:ring-1 focus:ring-blue-500 outline-none bg-white"
        >
          <option value="0.1">100 mA (0.1 A)</option>
          <option value="1">1 A</option>
          <option value="10">10 A</option>
        </select>
      </div>
    );
  }

  if (type === 'connector') {
    return (
      <div>
        <label className="block text-xs font-medium text-gray-700 mb-2">連接點數量</label>
        <ConnectorPortsControl
          portsCount={properties.portsCount || 3}
          onChange={(nextCount) => onUpdate(comp.id, { portsCount: nextCount })}
        />
        <p className="text-[10px] text-gray-400 mt-2">
          最少 3 個連接點。減少數量會自動斷開連接的導線。
        </p>
      </div>
    );
  }

  return null;
};

const LiveStatsCard: React.FC<{
  comp: Component;
  stats: { current: number; voltageInst: number; vRms: number; iRms: number; power: number };
  compact?: boolean;
  onInspectWaveform?: (componentId: string) => void;
}> = ({ comp, stats, compact = false, onInspectWaveform }) => {
  if (comp.type === 'connector' || comp.type === 'ground') return null;

  const { current, voltageInst, vRms, iRms, power } = stats;
  const isResistive = comp.type === 'resistor' || comp.type === 'bulb';

  return (
    <div
      className={
        compact
          ? 'mt-2 bg-gray-50 p-2 rounded border border-gray-100 text-xs space-y-1'
          : 'mt-2 bg-gray-50 p-3 rounded border border-gray-100 space-y-1.5'
      }
    >
      {!compact && <h4 className="text-xs font-semibold text-gray-500 mb-1">即時模擬數據</h4>}

      <div className="flex justify-between text-xs">
        <span className={compact ? 'text-gray-500' : 'text-gray-600'}>電壓 (瞬時):</span>
        <span className="font-mono font-bold text-green-600">{voltageInst.toFixed(3)} V</span>
      </div>
      <div className={`flex justify-between ${compact ? 'text-[11px]' : 'text-xs'}`}>
        <span className={compact ? 'text-gray-400' : 'text-gray-500'}>電壓 (RMS):</span>
        <span className={`font-mono font-semibold ${compact ? 'text-green-500' : 'text-emerald-700'}`}>
          {vRms.toFixed(3)} V
        </span>
      </div>

      <div className={`flex justify-between text-xs ${compact ? '' : 'border-t border-gray-200/70 pt-1.5'}`}>
        <span className={compact ? 'text-gray-500' : 'text-gray-600'}>電流 (瞬時):</span>
        <span className="font-mono font-bold text-blue-600">{current.toFixed(3)} A</span>
      </div>
      <div className={`flex justify-between ${compact ? 'text-[11px]' : 'text-xs'}`}>
        <span className={compact ? 'text-gray-400' : 'text-gray-500'}>電流 (RMS):</span>
        <span className={`font-mono font-semibold ${compact ? 'text-blue-500' : 'text-sky-700'}`}>
          {iRms.toFixed(3)} A
        </span>
      </div>

      {isResistive && (
        <div className="border-t border-gray-200/70 pt-1.5 flex justify-between text-xs">
          <span className={compact ? 'text-gray-500' : 'text-gray-600'}>消耗功率:</span>
          <span className="font-mono font-bold text-amber-600">{power.toFixed(3)} W</span>
        </div>
      )}

      {comp.type === 'bulb' && (
        <div
          className={`mt-1 text-center text-gray-400 border-t border-gray-200 ${
            compact ? 'text-[10px] pt-1' : 'text-xs pt-1.5'
          }`}
        >
          亮度: {Math.min(100, Math.abs(current) * 100).toFixed(0)}%
        </div>
      )}

      {!compact && onInspectWaveform && (
        <button
          onClick={() => onInspectWaveform(comp.id)}
          className="w-full mt-2 bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 px-2.5 py-1.5 rounded text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
        >
          <Activity size={13} />
          檢視波形
        </button>
      )}
    </div>
  );
};

export const PropertiesPanel: React.FC<PropertiesPanelProps> = ({
  selectedComponents,
  selectedConnections,
  onUpdate,
  onDelete,
  onRotate,
  onDuplicate,
  viewMode,
  simulationResults,
  getPorts,
  isOpen,
  onToggle,
  onInspectWaveform,
}) => {
  const totalSelected = selectedComponents.length + selectedConnections.length;

  const getComponentStats = (comp: Component) => {
    const current = simulationResults.componentCurrents[comp.id] || 0;
    let voltageInst = 0;

    const ports = getPorts(comp);
    if (ports.length >= 2) {
      const v1 = simulationResults.nodeVoltages[ports[0].id] || 0;
      const v2 = simulationResults.nodeVoltages[ports[1].id] || 0;
      voltageInst = v1 - v2;
    }

    const rms = simulationResults.componentRms?.[comp.id];
    const vRms = rms ? rms.vRms : Math.abs(voltageInst);
    const iRms = rms ? rms.iRms : Math.abs(current);
    const power = comp.type === 'resistor' || comp.type === 'bulb' ? Math.abs(current * voltageInst) : 0;

    return {
      current: cleanZero(current),
      voltageInst: cleanZero(voltageInst),
      vRms,
      iRms,
      power,
    };
  };

  const renderContent = () => {
    if (totalSelected === 0) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center text-gray-400 text-sm text-center p-4">
          <Layers size={32} className="mb-2 opacity-20" />
          <p>未選取任何元件</p>
          <p className="text-xs mt-2 opacity-60">
            使用「選取工具」點擊畫面上的元件進行移動和編輯，或點擊上方「幫助」查看操作說明。
          </p>
        </div>
      );
    }

    // --- Multi-Selection View ---
    if (totalSelected > 1) {
      const allIds = [...selectedComponents.map((c) => c.id), ...selectedConnections.map((c) => c.id)];
      return (
        <div className="flex flex-col h-full">
          <div className="p-4 border-b flex-shrink-0 bg-gray-50">
            <h3 className="font-bold text-gray-800 uppercase tracking-wider text-xs flex items-center gap-2">
              <Layers size={14} />
              已選取 {totalSelected} 個項目
            </h3>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3 bg-gray-50/50">
            {selectedComponents.map((comp) => (
              <div key={comp.id} className="border border-gray-200 rounded-lg p-3 shadow-sm bg-white">
                <div className="flex items-center gap-2 mb-2 text-xs font-bold text-gray-700 uppercase tracking-wide border-b border-gray-100 pb-1">
                  <span className="text-gray-400">{getIconForType(comp.type)}</span>
                  <span>{getComponentLabel(comp.type)}</span>
                </div>

                <div className="space-y-2">
                  <ComponentPropertyFields comp={comp} onUpdate={onUpdate} compact />
                </div>

                <LiveStatsCard comp={comp} stats={getComponentStats(comp)} compact />
              </div>
            ))}

            {selectedConnections.length > 0 && (
              <div className="border border-gray-200 rounded-lg p-2 bg-white text-center shadow-sm">
                <span className="text-xs text-gray-500 font-medium">
                  + 已選取 {selectedConnections.length} 條導線
                </span>
              </div>
            )}

            {selectedComponents.length === 0 && selectedConnections.length > 0 && (
              <div className="text-xs text-gray-400 text-center italic mt-10">導線無可編輯屬性。</div>
            )}
          </div>

          {viewMode === '2d' && (
            <ComponentActionBar
              onRotate={() => onRotate(selectedComponents.map((c) => c.id))}
              onDuplicate={() => onDuplicate(allIds)}
              onDelete={() => onDelete(allIds)}
              canRotate={selectedComponents.length > 0}
              canDuplicate={selectedComponents.length > 0}
              isMulti
            />
          )}
        </div>
      );
    }

    // --- Single Component View ---
    if (selectedComponents.length === 1) {
      const selectedComponent = selectedComponents[0];
      return (
        <div className="flex flex-col h-full">
          <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="font-bold text-gray-800 uppercase tracking-wider text-xs flex items-center gap-2">
                {getIconForType(selectedComponent.type)}
                {getComponentLabel(selectedComponent.type)} 屬性
              </h3>
            </div>

            <ComponentPropertyFields comp={selectedComponent} onUpdate={onUpdate} />

            <LiveStatsCard
              comp={selectedComponent}
              stats={getComponentStats(selectedComponent)}
              onInspectWaveform={onInspectWaveform}
            />
          </div>

          {viewMode === '2d' && (
            <ComponentActionBar
              onRotate={() => onRotate([selectedComponent.id])}
              onDuplicate={() => onDuplicate([selectedComponent.id])}
              onDelete={() => onDelete([selectedComponent.id])}
            />
          )}
        </div>
      );
    }

    // --- Wire-Only View ---
    return (
      <div className="p-4 flex flex-col gap-4 h-full">
        <div className="flex items-center justify-between border-b pb-2">
          <h3 className="font-bold text-gray-800 uppercase tracking-wider text-xs">導線屬性</h3>
        </div>
        <p className="text-xs text-gray-500">
          在此模擬中，導線預設電阻為 0Ω（理想導線），可在上方「設定」調整數值。
        </p>

        {selectedConnections.length > 0 && (
          <div className="mt-4 bg-gray-50 p-3 rounded border border-gray-100">
            <h4 className="text-xs font-semibold text-gray-500 mb-2">即時模擬數據</h4>
            {selectedConnections.map((conn, idx) => {
              const current = simulationResults.connectionCurrents[conn.id] || 0;
              return (
                <div
                  key={conn.id}
                  className="flex justify-between text-sm mb-1 border-b border-gray-200 last:border-0 pb-1 last:pb-0"
                >
                  <span>電流 {selectedConnections.length > 1 ? `(#${idx + 1})` : ''}:</span>
                  <span className="font-mono font-bold text-blue-600">{Math.abs(current).toFixed(3)} A</span>
                </div>
              );
            })}
          </div>
        )}

        <button
          onClick={() => onDelete(selectedConnections.map((c) => c.id))}
          className="mt-auto bg-red-50 text-red-600 px-4 py-2 rounded text-sm hover:bg-red-100 transition-colors flex items-center justify-center gap-2"
        >
          <Trash2 size={16} />
          刪除導線
        </button>
      </div>
    );
  };

  return (
    <div
      className={`bg-white border-l border-gray-200 relative transition-all duration-300 ease-in-out z-40 ${
        isOpen ? 'w-64' : 'w-0'
      }`}
    >
      <button
        onClick={onToggle}
        className="absolute -left-6 top-1/2 -translate-y-1/2 bg-white border border-gray-200 rounded-l-md p-1 shadow-sm text-gray-500 hover:text-blue-600 hover:bg-gray-50 z-20"
        title={isOpen ? '收合面板' : '展開面板'}
      >
        {isOpen ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
      </button>

      <div
        className={`h-full overflow-hidden ${
          !isOpen ? 'opacity-0' : 'opacity-100'
        } transition-opacity duration-200 delay-100`}
      >
        <div className="h-full w-64">{renderContent()}</div>
      </div>
    </div>
  );
};
