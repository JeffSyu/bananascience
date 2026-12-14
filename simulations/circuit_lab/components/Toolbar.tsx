import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ComponentType } from '../types';
import {
  Lightbulb,
  Battery,
  ToggleLeft,
  MousePointer2,
  Undo,
  Scissors,
  GripHorizontal,
  Trash2,
  Cable,
  FilePlus,
  FileOutput,
} from 'lucide-react';

type ToolId = ComponentType | 'select' | 'scissors';

interface ToolbarProps {
  activeTool: ToolId;
  onSelectTool: (tool: ToolId) => void;
  onClear: () => void;
  onUndo: () => void;
  canUndo: boolean;
  onImportComponents: () => void;
  onExportSelection: () => void;
  canExportSelection: boolean;
}

import {
  ResistorIcon,
  VoltmeterIcon,
  AmmeterIcon,
  GroundIcon,
  AcSourceIcon,
  CapacitorIcon,
  InductorIcon,
} from './CircuitIcons';

interface ToolItem {
  id: ToolId;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
}

interface ToolGroup {
  groupId: string;
  items: ToolItem[];
}

const TOOL_GROUPS: ToolGroup[] = [
  {
    groupId: 'select',
    items: [{ id: 'select', icon: MousePointer2, label: '選取' }],
  },
  {
    groupId: 'wire_scissors',
    items: [
      { id: 'wire', icon: Cable, label: '接線' },
      { id: 'scissors', icon: Scissors, label: '剪刀' },
    ],
  },
  {
    groupId: 'power_ground',
    items: [
      { id: 'battery', icon: Battery, label: '電池' },
      { id: 'ac_source', icon: AcSourceIcon, label: '交流源' },
      { id: 'ground', icon: GroundIcon, label: '接地' },
    ],
  },
  {
    groupId: 'resistor',
    items: [{ id: 'resistor', icon: ResistorIcon, label: '電阻' }],
  },
  {
    groupId: 'capacitor',
    items: [{ id: 'capacitor', icon: CapacitorIcon, label: '電容' }],
  },
  {
    groupId: 'inductor',
    items: [{ id: 'inductor', icon: InductorIcon, label: '電感' }],
  },
  {
    groupId: 'bulb',
    items: [{ id: 'bulb', icon: Lightbulb, label: '燈泡' }],
  },
  {
    groupId: 'switch_connector',
    items: [
      { id: 'switch', icon: ToggleLeft, label: '開關' },
      { id: 'connector', icon: GripHorizontal, label: '連接器' },
    ],
  },
  {
    groupId: 'meters',
    items: [
      { id: 'voltmeter', icon: VoltmeterIcon, label: '伏特計' },
      { id: 'ammeter', icon: AmmeterIcon, label: '安培計' },
    ],
  },
];

const INITIAL_GROUP_SELECTIONS: Record<string, ToolId> = {
  wire_scissors: 'wire',
  power_ground: 'battery',
  switch_connector: 'switch',
  meters: 'voltmeter',
};

const LONG_PRESS_MS = 350;

export const Toolbar: React.FC<ToolbarProps> = ({
  activeTool,
  onSelectTool,
  onClear,
  onUndo,
  canUndo,
  onImportComponents,
  onExportSelection,
  canExportSelection,
}) => {
  // Common responsive icon class: w-4 (16px) on mobile, w-5 (20px) on md
  const iconClass = 'w-4 h-4 md:w-5 md:h-5';

  const toolbarRef = useRef<HTMLDivElement>(null);
  const flyoutRef = useRef<HTMLDivElement>(null);
  const groupButtonRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Track the currently selected tool shown for each multi-tool group
  const [groupSelections, setGroupSelections] = useState<Record<string, ToolId>>(INITIAL_GROUP_SELECTIONS);

  // Track open flyout group and its viewport-fixed position
  const [openFlyout, setOpenFlyout] = useState<{
    groupId: string;
    top: number;
    left: number;
  } | null>(null);

  // Touch long-press tracking refs
  const longPressTimerRef = useRef<number | null>(null);
  const touchStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const longPressTriggeredRef = useRef(false);
  const lastTouchEndTimeRef = useRef(0);

  // Sync group display icon/label whenever activeTool changes externally (e.g. keyboard shortcuts)
  useEffect(() => {
    for (const group of TOOL_GROUPS) {
      if (group.items.length > 1 && group.items.some((item) => item.id === activeTool)) {
        setGroupSelections((prev) =>
          prev[group.groupId] === activeTool ? prev : { ...prev, [group.groupId]: activeTool }
        );
        break;
      }
    }
  }, [activeTool]);

  const clearLongPressTimer = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearLongPressTimer();
  }, [clearLongPressTimer]);

  const openGroupFlyout = useCallback((groupId: string) => {
    const btnEl = groupButtonRefs.current[groupId];
    const barEl = toolbarRef.current;
    if (!btnEl || !barEl) return;

    const btnRect = btnEl.getBoundingClientRect();
    const barRect = barEl.getBoundingClientRect();
    const centerY = btnRect.top + btnRect.height / 2;
    const minTop = barRect.top + 36;
    const maxTop = Math.max(minTop, barRect.bottom - 36);
    const clampedTop = Math.max(minTop, Math.min(maxTop, centerY));

    setOpenFlyout({
      groupId,
      top: clampedTop,
      left: barRect.right + 6,
    });
  }, []);

  // Dismiss flyout on outside pointerdown, Escape key, or window resize
  useEffect(() => {
    if (!openFlyout) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (flyoutRef.current?.contains(target)) return;
      const triggerEl = groupButtonRefs.current[openFlyout.groupId];
      if (triggerEl?.contains(target)) return;
      setOpenFlyout(null);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpenFlyout(null);
      }
    };

    const handleResize = () => setOpenFlyout(null);

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [openFlyout]);

  const handleSelectSubTool = (groupId: string, toolId: ToolId) => {
    setGroupSelections((prev) => ({ ...prev, [groupId]: toolId }));
    onSelectTool(toolId);
    setOpenFlyout(null);
  };

  const handleTouchStart = (e: React.TouchEvent, group: ToolGroup) => {
    if (group.items.length <= 1) return;
    const touch = e.touches[0];
    if (!touch) return;
    longPressTriggeredRef.current = false;
    touchStartPosRef.current = { x: touch.clientX, y: touch.clientY };
    clearLongPressTimer();
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      openGroupFlyout(group.groupId);
    }, LONG_PRESS_MS);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchStartPosRef.current || longPressTimerRef.current === null) return;
    const touch = e.touches[0];
    if (!touch) return;
    const dist = Math.hypot(
      touch.clientX - touchStartPosRef.current.x,
      touch.clientY - touchStartPosRef.current.y
    );
    if (dist > 8) {
      clearLongPressTimer();
    }
  };

  const handleTouchEnd = (e: React.TouchEvent, isMulti: boolean) => {
    clearLongPressTimer();
    touchStartPosRef.current = null;
    if (isMulti) {
      lastTouchEndTimeRef.current = Date.now();
      if (longPressTriggeredRef.current) {
        e.preventDefault();
      }
    }
  };

  const activeFlyoutGroup = openFlyout
    ? TOOL_GROUPS.find((g) => g.groupId === openFlyout.groupId) || null
    : null;

  return (
    <>
      <div
        ref={toolbarRef}
        onScroll={() => {
          if (openFlyout) setOpenFlyout(null);
        }}
        className="w-12 md:w-20 bg-white border-r border-gray-200 flex flex-col items-center py-2 md:py-4 gap-1 md:gap-2 shadow-sm z-20 overflow-y-auto overflow-x-hidden flex-shrink-0 transition-all duration-300 select-none"
      >
        {TOOL_GROUPS.map((group) => {
          const isMulti = group.items.length > 1;
          const currentToolId = isMulti
            ? groupSelections[group.groupId] || group.items[0].id
            : group.items[0].id;
          const currentItem =
            group.items.find((item) => item.id === currentToolId) || group.items[0];
          const isGroupActive = group.items.some((item) => item.id === activeTool);
          const isFlyoutOpen = openFlyout?.groupId === group.groupId;
          const IconComp = currentItem.icon;

          return (
            <div
              key={group.groupId}
              ref={(el) => {
                groupButtonRefs.current[group.groupId] = el;
              }}
              className="relative flex-shrink-0"
              onTouchStart={(e) => handleTouchStart(e, group)}
              onTouchMove={handleTouchMove}
              onTouchEnd={(e) => handleTouchEnd(e, isMulti)}
              onTouchCancel={() => clearLongPressTimer()}
              onContextMenu={(e) => {
                if (isMulti) e.preventDefault();
              }}
            >
              <button
                type="button"
                onClick={() => {
                  if (longPressTriggeredRef.current) {
                    longPressTriggeredRef.current = false;
                    return;
                  }
                  onSelectTool(currentItem.id);
                  if (openFlyout) setOpenFlyout(null);
                }}
                className={`
                  w-8 h-8 md:w-12 md:h-12 rounded-none flex flex-col items-center justify-center text-xs gap-1 transition-all relative
                  ${
                    isGroupActive
                      ? 'bg-blue-100 text-blue-700 border-2 border-blue-500'
                      : isFlyoutOpen
                      ? 'bg-gray-100 text-gray-800 border border-gray-300'
                      : 'hover:bg-gray-100 text-gray-600 border border-transparent'
                  }
                `}
                title={
                  isMulti
                    ? `${currentItem.label}（點擊右下角展開群組，行動裝置可長按）`
                    : currentItem.label
                }
              >
                <IconComp className={iconClass} />
                <span className="text-[9px] font-medium hidden md:block leading-none">
                  {currentItem.label}
                </span>
              </button>

              {/* Photoshop-style bottom-right triangle trigger (flush with right-angle frame) */}
              {isMulti && (
                <span
                  role="button"
                  tabIndex={-1}
                  aria-label={`展開${currentItem.label}工具群組`}
                  title="展開工具群組"
                  onClick={(e) => {
                    e.stopPropagation();
                    // On touch devices, quick taps select the current tool (long-press opens flyout)
                    if (Date.now() - lastTouchEndTimeRef.current < 500) {
                      if (!longPressTriggeredRef.current) {
                        onSelectTool(currentItem.id);
                        if (openFlyout) setOpenFlyout(null);
                      }
                      longPressTriggeredRef.current = false;
                      return;
                    }
                    if (isFlyoutOpen) {
                      setOpenFlyout(null);
                    } else {
                      openGroupFlyout(group.groupId);
                    }
                  }}
                  className={`
                    absolute bottom-0 right-0 w-3.5 h-3.5 md:w-5 md:h-5 flex items-end justify-end p-0 cursor-pointer transition-colors
                    ${
                      isGroupActive
                        ? 'text-blue-500 hover:text-blue-700'
                        : 'text-gray-400 hover:text-gray-700'
                    }
                  `}
                >
                  <svg viewBox="0 0 8 8" className="w-2 h-2 md:w-2.5 md:h-2.5 pointer-events-none block">
                    <polygon points="8,0 8,8 0,8" fill="currentColor" />
                  </svg>
                </span>
              )}
            </div>
          );
        })}

        <div className="mt-auto flex flex-col items-center gap-1.5 md:gap-2 mb-2 w-full px-1">
          <div className="w-full h-px bg-gray-200" />

          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            className={`
              w-8 h-8 md:w-auto md:h-auto md:p-2 rounded-full transition-colors flex flex-col items-center justify-center
              ${canUndo ? 'text-gray-600 hover:bg-gray-100' : 'text-gray-300 cursor-not-allowed'}
            `}
            title="復原 (Ctrl+Z)"
          >
            <Undo className={iconClass} />
            <span className="text-[10px] hidden md:block">復原</span>
          </button>

          <button
            type="button"
            onClick={onImportComponents}
            className="w-8 h-8 md:w-auto md:h-auto md:p-2 rounded-full transition-colors flex flex-col items-center justify-center text-gray-600 hover:bg-gray-100"
            title="匯入元件"
          >
            <FilePlus className={iconClass} />
            <span className="text-[10px] hidden md:block">匯入</span>
          </button>

          <button
            type="button"
            onClick={onExportSelection}
            disabled={!canExportSelection}
            className={`
              w-8 h-8 md:w-auto md:h-auto md:p-2 rounded-full transition-colors flex flex-col items-center justify-center
              ${canExportSelection ? 'text-blue-600 hover:bg-blue-50' : 'text-gray-300 cursor-not-allowed'}
            `}
            title="匯出選取元件"
          >
            <FileOutput className={iconClass} />
            <span className="text-[10px] hidden md:block">匯出</span>
          </button>

          <button
            type="button"
            onClick={onClear}
            className="w-8 h-8 md:w-auto md:h-auto md:p-2 rounded-full transition-colors flex flex-col items-center justify-center text-red-500 hover:bg-red-50 hover:text-red-700"
            title="全部清除"
          >
            <Trash2 className={iconClass} />
            <span className="text-[10px] hidden md:block">清空</span>
          </button>
        </div>
      </div>

      {/* Rightward minimalist horizontal flyout panel */}
      {openFlyout && activeFlyoutGroup && (
        <div
          ref={flyoutRef}
          style={{ top: openFlyout.top, left: openFlyout.left }}
          className="fixed -translate-y-1/2 z-50 bg-white border border-gray-200 rounded-md shadow-lg p-1.5 flex items-center gap-1 select-none"
        >
          {activeFlyoutGroup.items.map((item) => {
            const SubIcon = item.icon;
            const isSelected = activeTool === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectSubTool(activeFlyoutGroup.groupId, item.id)}
                className={`
                  min-w-[50px] h-11 md:h-12 px-2 rounded-none flex flex-col items-center justify-center gap-1 transition-all
                  ${
                    isSelected
                      ? 'bg-blue-100 text-blue-700 border-2 border-blue-500'
                      : 'hover:bg-gray-100 text-gray-600 border border-transparent'
                  }
                `}
                title={item.label}
              >
                <SubIcon className={iconClass} />
                <span className="text-[10px] font-medium leading-none whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </>
  );
};