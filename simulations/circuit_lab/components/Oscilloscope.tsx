import React, { useEffect, useRef } from 'react';
import { Component, ComponentRms, WaveformSample } from '../types';
import { TIME_SCALE_OPTIONS, getComponentLabel } from '../constants';
import { Activity, Pause, Play, Pin, PinOff, RotateCcw } from 'lucide-react';

interface OscilloscopeProps {
  isOpen: boolean;
  onToggleOpen: () => void;
  isSimulating: boolean;
  onToggleSimulating: () => void;
  onResetTransient: () => void;
  timeScale: number;
  onChangeTimeScale: (scale: number) => void;
  targetComponent: Component | null;
  isPinned: boolean;
  onTogglePin: () => void;
  samplesRef: React.MutableRefObject<Record<string, WaveformSample[]>>;
  liveVoltage: number;
  liveCurrent: number;
  rms?: ComponentRms;
  hasDynamic: boolean;
}

function formatTimeSpan(seconds: number): string {
  if (seconds < 1e-3) return `${(seconds * 1e6).toFixed(0)} μs`;
  if (seconds < 1) return `${(seconds * 1e3).toFixed(1)} ms`;
  return `${seconds.toFixed(2)} s`;
}

function niceScale(maxAbs: number, minFloor: number): number {
  const val = Math.max(minFloor, maxAbs * 1.15);
  const exp = Math.floor(Math.log10(val));
  const base = Math.pow(10, exp);
  const frac = val / base;
  if (frac <= 1) return 1 * base;
  if (frac <= 2) return 2 * base;
  if (frac <= 5) return 5 * base;
  return 10 * base;
}

export const TimeScaleSelect: React.FC<{
  value: number;
  onChange: (scale: number) => void;
  className?: string;
  compact?: boolean;
  title?: string;
}> = ({ value, onChange, className = '', compact = false, title }) => {
  const selectRef = useRef<HTMLSelectElement>(null);
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  valueRef.current = value;
  onChangeRef.current = onChange;

  useEffect(() => {
    const el = selectRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const idx = TIME_SCALE_OPTIONS.findIndex((o) => o.value === valueRef.current);
      const cur = idx === -1 ? 2 : idx;
      const nextIdx =
        e.deltaY < 0
          ? Math.min(TIME_SCALE_OPTIONS.length - 1, cur + 1)
          : Math.max(0, cur - 1);
      if (nextIdx !== cur) {
        onChangeRef.current(TIME_SCALE_OPTIONS[nextIdx].value);
      }
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, []);

  return (
    <select
      ref={selectRef}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className={className}
      title={title}
    >
      {TIME_SCALE_OPTIONS.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {compact ? `${opt.value}x` : opt.label}
        </option>
      ))}
    </select>
  );
};

export const Oscilloscope: React.FC<OscilloscopeProps> = ({
  isOpen,
  onToggleOpen,
  isSimulating,
  onToggleSimulating,
  onResetTransient,
  timeScale,
  onChangeTimeScale,
  targetComponent,
  isPinned,
  onTogglePin,
  samplesRef,
  liveVoltage,
  liveCurrent,
  rms,
  hasDynamic,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const drawFrame = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));

      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Light engineering graph-paper background
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, width, height);

      // Grid lines (8 horizontal divisions, 4 vertical divisions)
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let gx = 1; gx < 8; gx++) {
        const x = Math.round((gx / 8) * width) + 0.5;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
      }
      for (let gy = 1; gy < 4; gy++) {
        const y = Math.round((gy / 4) * height) + 0.5;
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      }
      ctx.stroke();

      // Center 0 axis line
      const midY = Math.round(height / 2) + 0.5;
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(width, midY);
      ctx.stroke();

      const compId = targetComponent?.id;
      const samples = compId ? samplesRef.current[compId] : undefined;

      if (samples && samples.length >= 2) {
        let maxV = 0;
        let maxI = 0;
        for (let k = 0; k < samples.length; k++) {
          const av = Math.abs(samples[k].v);
          const ai = Math.abs(samples[k].i);
          if (av > maxV) maxV = av;
          if (ai > maxI) maxI = ai;
        }

        const vScale = niceScale(maxV, 0.5);
        const iScale = niceScale(maxI, 0.05);

        const tStart = samples[0].t;
        const tEnd = samples[samples.length - 1].t;
        const tSpan = Math.max(1e-6, tEnd - tStart);
        const padY = 8;
        const halfH = height / 2 - padY;

        // Current waveform (Blue)
        ctx.strokeStyle = '#2563eb';
        ctx.lineWidth = 1.75;
        ctx.beginPath();
        for (let k = 0; k < samples.length; k++) {
          const s = samples[k];
          const x = ((s.t - tStart) / tSpan) * width;
          const y = height / 2 - Math.max(-1, Math.min(1, s.i / iScale)) * halfH;
          if (k === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();

        // Voltage waveform (Green)
        ctx.strokeStyle = '#16a34a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let k = 0; k < samples.length; k++) {
          const s = samples[k];
          const x = ((s.t - tStart) / tSpan) * width;
          const y = height / 2 - Math.max(-1, Math.min(1, s.v / vScale)) * halfH;
          if (k === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();

        // Scale labels inside canvas
        ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = '#15803d';
        ctx.textAlign = 'left';
        ctx.fillText(`±${vScale >= 10 ? vScale.toFixed(0) : vScale.toFixed(1)}V`, 6, 13);

        ctx.fillStyle = '#1d4ed8';
        ctx.textAlign = 'right';
        ctx.fillText(`±${iScale >= 1 ? iScale.toFixed(2) : iScale.toFixed(3)}A`, width - 6, 13);

        ctx.fillStyle = '#64748b';
        ctx.textAlign = 'right';
        ctx.fillText(`視窗 ${formatTimeSpan(tSpan)}`, width - 6, height - 6);
      } else {
        ctx.font = '11px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = '#94a3b8';
        ctx.textAlign = 'center';
        ctx.fillText(
          targetComponent
            ? isSimulating
              ? '正在擷取即時波形訊號...'
              : '模擬已暫停'
            : '點擊元件檢視即時電壓與電流波形',
          width / 2,
          height / 2 + 4
        );
      }
    };

    // Always draw immediately once for current state (DC, paused, or initial frame)
    drawFrame();

    // Redraw on container resize without needing an idle rAF loop
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => drawFrame());
      resizeObserver.observe(canvas);
    }

    // Only run continuous 60fps loop when actively simulating dynamic waveforms for a selected component
    const shouldAnimate = isSimulating && hasDynamic && Boolean(targetComponent);
    if (!shouldAnimate) {
      return () => {
        resizeObserver?.disconnect();
      };
    }

    let rafId = 0;
    const loop = () => {
      drawFrame();
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
    };
  }, [isOpen, targetComponent, isSimulating, hasDynamic, liveVoltage, liveCurrent, samplesRef]);

  const cleanZero = (v: number) => (Math.abs(v) < 0.0005 ? 0 : v);
  const vDisplay = cleanZero(liveVoltage);
  const iDisplay = cleanZero(liveCurrent);
  const vRms = rms ? rms.vRms : Math.abs(vDisplay);
  const iRms = rms ? rms.iRms : Math.abs(iDisplay);

  if (!isOpen) {
    return (
      <div className="absolute bottom-3 left-3 z-30">
        <button
          onClick={onToggleOpen}
          className="w-10 h-10 flex items-center justify-center rounded-lg bg-white hover:bg-gray-50 text-blue-600 border border-gray-200 shadow-md transition-colors"
          title="展開示波器"
          aria-label="展開示波器"
        >
          <Activity className="w-5 h-5" />
        </button>
      </div>
    );
  }

  return (
    <div className="absolute bottom-3 left-3 z-30 w-[calc(100%-1.5rem)] max-w-[440px] bg-white text-gray-800 rounded-xl border border-gray-200 shadow-xl overflow-hidden select-none">
      {/* Top Bar (click banner to collapse) */}
      <div
        onClick={onToggleOpen}
        className="flex items-center justify-between px-3 py-2 bg-gray-50 hover:bg-gray-100/80 border-b border-gray-200 gap-2 cursor-pointer transition-colors"
        title="點擊橫幅收起示波器"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Activity className="w-4 h-4 text-blue-600 flex-shrink-0" />
          <span className="text-xs font-bold tracking-wide text-gray-800 truncate">示波器</span>
          {targetComponent && (
            <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-100 truncate">
              {getComponentLabel(targetComponent.type)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 flex-shrink-0" onClick={(e) => e.stopPropagation()}>
          {targetComponent && (
            <button
              onClick={onTogglePin}
              className={`p-1 rounded transition-colors ${
                isPinned
                  ? 'bg-blue-100 text-blue-700 border border-blue-200'
                  : 'text-gray-500 hover:text-gray-800 hover:bg-gray-200/70'
              }`}
              title={isPinned ? '解除鎖定元件' : '鎖定追蹤元件'}
            >
              {isPinned ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
            </button>
          )}

          <TimeScaleSelect
            value={timeScale}
            onChange={onChangeTimeScale}
            compact
            className="bg-white text-gray-700 text-[11px] font-mono rounded px-1.5 py-1 border border-gray-300 outline-none focus:border-blue-500 cursor-pointer"
            title="模擬時間倍率"
          />

          <button
            onClick={onToggleSimulating}
            className={`p-1 rounded transition-colors ${
              isSimulating ? 'text-red-600 hover:bg-red-50' : 'text-green-600 hover:bg-green-50'
            }`}
            title={isSimulating ? '暫停模擬' : '繼續模擬'}
          >
            {isSimulating ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>

          <button
            onClick={onResetTransient}
            className="p-1 rounded text-gray-500 hover:text-gray-800 hover:bg-gray-200/70 transition-colors"
            title="重置"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Waveform Canvas */}
      <div className="relative h-36 w-full bg-slate-50">
        <canvas ref={canvasRef} className="w-full h-full block" />
      </div>

      {/* Telemetry Footer */}
      <div className="grid grid-cols-2 gap-2 px-3 py-2 bg-gray-50 border-t border-gray-200 text-[11px]">
        <div className="flex flex-col gap-0.5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-gray-600">
              <span className="w-2 h-2 rounded-full bg-green-600 inline-block" />
              電壓 V
            </span>
            <span className="font-mono font-bold text-green-600">{vDisplay.toFixed(2)} V</span>
          </div>
          <div className="flex items-center justify-between text-[10px]">
            <span className="text-gray-400 pl-3.5">方均根 Vrms</span>
            <span className="font-mono font-semibold text-emerald-700">{vRms.toFixed(2)} V</span>
          </div>
        </div>

        <div className="flex flex-col gap-0.5 border-l border-gray-200 pl-2">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-gray-600">
              <span className="w-2 h-2 rounded-full bg-blue-600 inline-block" />
              電流 I
            </span>
            <span className="font-mono font-bold text-blue-600">{iDisplay.toFixed(3)} A</span>
          </div>
          <div className="flex items-center justify-between text-[10px]">
            <span className="text-gray-400 pl-3.5">方均根 Irms</span>
            <span className="font-mono font-semibold text-sky-700">{iRms.toFixed(3)} A</span>
          </div>
        </div>
      </div>
    </div>
  );
};
