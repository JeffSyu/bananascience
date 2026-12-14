import React from 'react';

export interface CircuitIconProps {
  className?: string;
  size?: number;
}

const iconProps = ({ className, size }: CircuitIconProps) => ({
  viewBox: '0 0 24 24',
  width: size,
  height: size,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  className,
});

export const ResistorIcon: React.FC<CircuitIconProps> = (props) => (
  <svg {...iconProps(props)}>
    <path d="M-1 12l1 0 2-3.5 4 7 4-7 4 7 4-7 4 7 2-3.5 0 0" />
  </svg>
);

export const VoltmeterIcon: React.FC<CircuitIconProps> = (props) => (
  <svg {...iconProps(props)}>
    <circle cx="12" cy="12" r="10" />
    <path d="M8 8 l4 8 4-8" />
  </svg>
);

export const AmmeterIcon: React.FC<CircuitIconProps> = (props) => (
  <svg {...iconProps(props)}>
    <circle cx="12" cy="12" r="10" />
    <path d="M12 7l3 9" />
    <path d="M9 16l3-9" />
    <path d="M10 13h4" />
  </svg>
);

export const GroundIcon: React.FC<CircuitIconProps> = (props) => (
  <svg {...iconProps(props)}>
    <path d="M12 4v10" />
    <path d="M4 14h16" />
    <path d="M7 18h10" />
    <path d="M10 22h4" />
  </svg>
);

export const AcSourceIcon: React.FC<CircuitIconProps> = (props) => (
  <svg {...iconProps(props)}>
    <circle cx="12" cy="12" r="9" />
    <path d="M7 12c1.4-3.2 3.6-3.2 5 0s3.6 3.2 5 0" />
  </svg>
);

export const CapacitorIcon: React.FC<CircuitIconProps> = (props) => (
  <svg {...iconProps(props)}>
    <path d="M2 12h7" />
    <path d="M15 12h7" />
    <path d="M9 5v14" />
    <path d="M15 5v14" />
  </svg>
);

export const InductorIcon: React.FC<CircuitIconProps> = (props) => (
  <svg {...iconProps(props)}>
    <path d="M2 15h2a2 4 0 0 1 4 0a2 4 0 0 1 4 0a2 4 0 0 1 4 0a2 4 0 0 1 4 0h2" />
  </svg>
);
