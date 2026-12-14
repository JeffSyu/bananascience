import React from 'react';
import { GlobalSettings, View3DSettings } from '../types';
import { TimeScaleSelect } from './Oscilloscope';
import { WheelNumberInput, WheelRangeInput } from './WheelNumberInput';
import {
  AlertTriangle,
  Box,
  CircuitBoard,
  HelpCircle,
  Info,
  Keyboard,
  Mouse,
  Settings,
  Sliders,
  X,
} from 'lucide-react';

export interface ToastMessage {
  message: string;
  type: 'error' | 'info';
}

export const ToastBanner: React.FC<{
  toast: ToastMessage | null;
  onDismiss: () => void;
}> = ({ toast, onDismiss }) => {
  if (!toast) return null;
  const isError = toast.type === 'error';

  return (
    <div className="fixed top-14 md:top-16 left-1/2 -translate-x-1/2 z-[70] px-4 w-full max-w-md pointer-events-none">
      <div
        role="status"
        className={`pointer-events-auto flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg shadow-lg border text-sm font-medium transition-all ${
          isError
            ? 'bg-red-50 text-red-700 border-red-200'
            : 'bg-blue-50 text-blue-700 border-blue-200'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {isError ? (
            <AlertTriangle size={16} className="flex-shrink-0 text-red-500" />
          ) : (
            <Info size={16} className="flex-shrink-0 text-blue-500" />
          )}
          <span className="truncate">{toast.message}</span>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className={`p-0.5 rounded transition-colors flex-shrink-0 ${
            isError ? 'hover:bg-red-100 text-red-500' : 'hover:bg-blue-100 text-blue-500'
          }`}
          aria-label="關閉提示"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
};

const SHORTCUTS: { label: string; keys: string }[] = [
  { label: '復原', keys: 'Ctrl+Z' },
  { label: '拷貝元件', keys: 'Ctrl+D' },
  { label: '旋轉元件', keys: 'Alt+R' },
  { label: '選取', keys: 'Space / Esc' },
  { label: '接線', keys: 'W' },
  { label: '剪刀', keys: 'Shift+W' },
  { label: '電池', keys: 'P' },
  { label: '交流電源', keys: 'Shift+P' },
  { label: '電阻', keys: 'R' },
  { label: '電容', keys: 'C' },
  { label: '電感', keys: 'L' },
  { label: '燈泡', keys: 'B' },
  { label: '開關', keys: 'S' },
  { label: '連接器', keys: 'K' },
  { label: '伏特計', keys: 'V' },
  { label: '安培計', keys: 'A' },
  { label: '接地', keys: 'G' },
  { label: '示波器', keys: 'O' },
];

export const HelpModal: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <div className="fixed inset-0 h-[100dvh] z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
    <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90dvh]">
      <div className="flex items-center justify-between p-4 border-b bg-gray-50">
        <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
          <HelpCircle size={24} className="text-blue-600" />
          操作說明
        </h2>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600" aria-label="關閉說明">
          <X size={24} />
        </button>
      </div>

      <div className="p-6 overflow-y-auto space-y-8">
        <div className="space-y-4">
          <h3 className="text-sm font-bold text-gray-500 uppercase tracking-wider border-b pb-2 flex items-center gap-2">
            <Keyboard size={16} /> 快捷鍵
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-sm">
            {SHORTCUTS.map((item) => (
              <div key={item.keys} className="flex items-center justify-between bg-gray-50 p-2 rounded">
                <span>{item.label}</span>
                <kbd className="font-mono font-bold bg-white px-1.5 rounded border">{item.keys}</kbd>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          <h3 className="text-sm font-bold text-gray-500 uppercase tracking-wider border-b pb-2 flex items-center gap-2">
            <Box size={16} /> 視角操作
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="flex flex-col items-center p-3 text-center border rounded-lg bg-gray-50">
              <div className="relative mb-2">
                <Mouse size={24} className="text-gray-400" />
                <div className="absolute top-0 left-1 w-2 h-2 bg-blue-500 rounded-full" />
              </div>
              <span className="font-bold text-sm text-gray-700">旋轉視角</span>
              <span className="text-xs text-gray-500">按住左鍵拖曳</span>
            </div>
            <div className="flex flex-col items-center p-3 text-center border rounded-lg bg-gray-50">
              <div className="relative mb-2">
                <Mouse size={24} className="text-gray-400" />
                <div className="absolute top-0 right-1 w-2 h-2 bg-blue-500 rounded-full" />
              </div>
              <span className="font-bold text-sm text-gray-700">平移視角</span>
              <span className="text-xs text-gray-500">按住右鍵拖曳</span>
            </div>
            <div className="flex flex-col items-center p-3 text-center border rounded-lg bg-gray-50">
              <div className="mb-2 text-gray-400 font-mono text-lg">↕</div>
              <span className="font-bold text-sm text-gray-700">縮放視角</span>
              <span className="text-xs text-gray-500">滾動滑鼠滾輪</span>
            </div>
          </div>
        </div>
      </div>

      <div className="p-4 border-t bg-gray-50 flex justify-end">
        <button
          onClick={onClose}
          className="bg-blue-600 text-white px-6 py-2 rounded text-sm hover:bg-blue-700 transition-colors font-medium shadow-sm"
        >
          開始使用
        </button>
      </div>
    </div>
  </div>
);

const ToggleOption: React.FC<{
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}> = ({ label, checked, onChange }) => (
  <label className="flex items-center justify-between cursor-pointer group p-2 hover:bg-white rounded-lg transition-colors">
    <span className="text-sm font-medium text-gray-700">{label}</span>
    <div className="relative inline-flex items-center cursor-pointer">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="sr-only peer"
      />
      <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600" />
    </div>
  </label>
);

export const SettingsModal: React.FC<{
  settings: GlobalSettings;
  onChangeSettings: React.Dispatch<React.SetStateAction<GlobalSettings>>;
  view3DSettings: View3DSettings;
  onChangeView3DSettings: React.Dispatch<React.SetStateAction<View3DSettings>>;
  onClose: () => void;
}> = ({ settings, onChangeSettings, view3DSettings, onChangeView3DSettings, onClose }) => (
  <div className="fixed inset-0 h-[100dvh] z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
    <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl p-6 max-h-[90dvh] overflow-y-auto flex flex-col">
      <div className="flex items-center justify-between mb-6 border-b pb-4 flex-shrink-0">
        <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
          <Settings size={24} className="text-gray-600" />
          設定
        </h2>
        <button
          onClick={onClose}
          className="text-gray-400 hover:text-gray-600 p-1 rounded-full hover:bg-gray-100 transition-colors"
          aria-label="關閉設定"
        >
          <X size={24} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {/* Left Column: Simulation Settings */}
          <div className="space-y-5">
            <div>
              <h3 className="text-sm font-bold text-gray-500 uppercase tracking-wider mb-4 pb-1 border-b flex items-center gap-2">
                <Sliders size={16} /> 模擬參數設定
              </h3>
              <div className="space-y-6 px-1">
                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="text-sm font-semibold text-gray-700">模擬時間倍率</label>
                    <span className="text-xs font-mono bg-gray-100 px-2 py-0.5 rounded text-gray-600">
                      {settings.timeScale}x
                    </span>
                  </div>
                  <TimeScaleSelect
                    value={settings.timeScale}
                    onChange={(nextScale) => onChangeSettings((prev) => ({ ...prev, timeScale: nextScale }))}
                    title="與示波器同步，支援滑鼠滾輪調整"
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white transition-shadow cursor-pointer"
                  />
                  <p className="text-xs text-gray-400 mt-1">
                    與示波器同步，可放慢真實時間以觀察 60Hz 交流波形與 RC/RL 充放電過程。
                  </p>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">導線電阻值 (Ω)</label>
                  <WheelNumberInput
                    min={0}
                    step={0.001}
                    value={settings.wireResistance}
                    onValueChange={(nextVal) =>
                      onChangeSettings((prev) => ({ ...prev, wireResistance: Math.max(0, nextVal) }))
                    }
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none transition-shadow"
                  />
                  <p className="text-xs text-gray-400 mt-1">設定每一段導線的微小電阻值。設為 0 代表理想導線。</p>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">電池內電阻 (Ω)</label>
                  <WheelNumberInput
                    min={0}
                    step={0.001}
                    value={settings.batteryResistance}
                    onValueChange={(nextVal) =>
                      onChangeSettings((prev) => ({ ...prev, batteryResistance: Math.max(0, nextVal) }))
                    }
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none transition-shadow"
                  />
                  <p className="text-xs text-gray-400 mt-1">電池在負載下會有壓降。設為 0 代表理想電源。</p>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-gray-700 mb-1">安培計量測上限 (A)</label>
                  <WheelNumberInput
                    min={0.1}
                    step={1}
                    value={settings.ammeterLimit}
                    onValueChange={(nextVal) =>
                      onChangeSettings((prev) => ({ ...prev, ammeterLimit: Math.max(0.1, nextVal) }))
                    }
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none transition-shadow"
                  />
                  <p className="text-xs text-gray-400 mt-1">若電流超過此值，儀表將顯示 &quot;OL&quot; (Over Load)。</p>
                </div>

                <div>
                  <div className="flex justify-between items-center mb-2">
                    <label className="text-sm font-semibold text-gray-700">電流動畫速度</label>
                    <span className="text-xs font-mono bg-gray-100 px-2 py-1 rounded text-gray-600">
                      {settings.animationSpeed}x
                    </span>
                  </div>
                  <WheelRangeInput
                    min={0.1}
                    max={5}
                    step={0.1}
                    value={settings.animationSpeed}
                    onValueChange={(nextVal) =>
                      onChangeSettings((prev) => ({ ...prev, animationSpeed: nextVal }))
                    }
                    className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                  />
                  <p className="text-xs text-gray-400 mt-1">調整電流流動動畫的快慢。</p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Display Settings */}
          <div className="space-y-5">
            <div className="bg-gray-50 rounded-xl p-3 border border-gray-100">
              <h3 className="text-sm font-bold text-gray-500 uppercase tracking-wider mb-4 pb-1 border-b border-gray-200 flex items-center gap-2">
                <CircuitBoard size={16} /> 平面電路圖
              </h3>
              <div className="space-y-1">
                <ToggleOption
                  label="顯示元件電流數值"
                  checked={settings.showCurrent2D}
                  onChange={(checked) => onChangeSettings((prev) => ({ ...prev, showCurrent2D: checked }))}
                />
                <ToggleOption
                  label="顯示端點電位數值"
                  checked={settings.showPotentials2D}
                  onChange={(checked) => onChangeSettings((prev) => ({ ...prev, showPotentials2D: checked }))}
                />
                <ToggleOption
                  label="顯示消耗功率數值"
                  checked={settings.showPower2D}
                  onChange={(checked) => onChangeSettings((prev) => ({ ...prev, showPower2D: checked }))}
                />
              </div>
            </div>

            <div className="bg-gray-50 rounded-xl p-3 border border-gray-100">
              <h3 className="text-sm font-bold text-gray-500 uppercase tracking-wider mb-4 pb-1 border-b border-gray-200 flex items-center gap-2">
                <Box size={16} /> 立體電位模擬
              </h3>
              <div className="space-y-1">
                <ToggleOption
                  label="顯示節點電位數值"
                  checked={view3DSettings.showPotentials}
                  onChange={(checked) =>
                    onChangeView3DSettings((prev) => ({ ...prev, showPotentials: checked }))
                  }
                />
                <ToggleOption
                  label="顯示電流大小數值"
                  checked={view3DSettings.showCurrents}
                  onChange={(checked) =>
                    onChangeView3DSettings((prev) => ({ ...prev, showCurrents: checked }))
                  }
                />
                <ToggleOption
                  label="顯示電阻/功率數值"
                  checked={view3DSettings.showValues}
                  onChange={(checked) =>
                    onChangeView3DSettings((prev) => ({ ...prev, showValues: checked }))
                  }
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-6 flex justify-end pt-4 border-t">
        <button
          onClick={onClose}
          className="bg-blue-600 text-white px-6 py-2 rounded-lg text-sm hover:bg-blue-700 transition-colors font-medium shadow-sm active:scale-95 transform duration-100"
        >
          完成設定
        </button>
      </div>
    </div>
  </div>
);

export const ClearConfirmModal: React.FC<{
  onCancel: () => void;
  onConfirm: () => void;
}> = ({ onCancel, onConfirm }) => (
  <div className="fixed inset-0 h-[100dvh] z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
    <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm overflow-hidden flex flex-col">
      <div className="flex items-center justify-between p-4 border-b bg-gray-50">
        <h2 className="text-base font-bold text-gray-800 flex items-center gap-2">
          <AlertTriangle size={20} className="text-red-500" />
          確認清空畫面
        </h2>
        <button
          onClick={onCancel}
          className="text-gray-400 hover:text-gray-600 p-1 rounded-full hover:bg-gray-100 transition-colors"
          aria-label="關閉確認視窗"
        >
          <X size={20} />
        </button>
      </div>
      <div className="p-5 text-sm text-gray-600 leading-relaxed">
        確定要清除畫布上的所有元件與導線嗎？此操作仍可使用「復原」功能還原。
      </div>
      <div className="px-4 py-3 border-t bg-gray-50 flex justify-end gap-2">
        <button
          onClick={onCancel}
          className="px-4 py-2 rounded-lg text-sm font-medium text-gray-700 bg-white border border-gray-300 hover:bg-gray-50 transition-colors"
        >
          取消
        </button>
        <button
          onClick={onConfirm}
          className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-red-600 hover:bg-red-700 transition-colors shadow-sm"
        >
          確認清空
        </button>
      </div>
    </div>
  </div>
);
