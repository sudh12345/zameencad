import type { ShapeCalcOutput } from '../utils/geometry';
import { normalizeSvgVertices } from '../utils/geometry';
import { formatNumber } from '../data/units';

interface Props {
  result: ShapeCalcOutput;
  width?: number;
  height?: number;
  unitShort?: string;
  factorToFt?: number;
}

export function ShapeDiagram({
  result,
  width = 240,
  height = 150,
  unitShort = 'ft',
  factorToFt = 1,
}: Props) {
  const { transform } = normalizeSvgVertices(result.vertices, width, height, 24);
  const pts = result.vertices.map((v) => ({ ...transform(v), label: v.label }));
  const polyPoints = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  let diagLine: { x1: number; y1: number; x2: number; y2: number; label: string } | null = null;
  if (result.shape === 'quad4' && result.diagonalFt && pts.length === 4) {
    const [a, b] = result.diagType === 'BD' ? [pts[1], pts[3]] : [pts[0], pts[2]];
    diagLine = {
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      label: `${result.diagType}: ${formatNumber(result.diagonalFt / factorToFt, 2)} ${unitShort}`,
    };
  }

  return (
    <svg
      width="100%"
      viewBox={`0 0 ${width} ${height}`}
      style={{ maxWidth: width, background: '#f4f8f6', borderRadius: 10, border: '1px solid #d5e2dc' }}
      role="img"
      aria-label={`Scaled diagram of ${result.shape} plot`}
    >
      <polygon
        points={polyPoints}
        fill="rgba(20, 92, 67, 0.14)"
        stroke="#145c43"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      {diagLine && (
        <>
          <line
            x1={diagLine.x1}
            y1={diagLine.y1}
            x2={diagLine.x2}
            y2={diagLine.y2}
            stroke="#d96b27"
            strokeWidth="1.6"
            strokeDasharray="5 3"
          />
          <text
            x={(diagLine.x1 + diagLine.x2) / 2}
            y={(diagLine.y1 + diagLine.y2) / 2 - 4}
            textAnchor="middle"
            fontSize="9"
            fontWeight="700"
            fill="#9b4613"
          >
            {diagLine.label}
          </text>
        </>
      )}
      {pts.map((p, idx) => {
        const next = pts[(idx + 1) % pts.length];
        const sideFt = result.sidesFt[idx];
        const mx = (p.x + next.x) / 2;
        const my = (p.y + next.y) / 2;
        return (
          <g key={p.label + idx}>
            {sideFt != null && (
              <text
                x={mx}
                y={my - 4}
                textAnchor="middle"
                fontSize="8.5"
                fontWeight="600"
                fill="#1d352b"
              >
                {formatNumber(sideFt / factorToFt, 1)}
              </text>
            )}
            <circle cx={p.x} cy={p.y} r="3.5" fill="#d96b27" stroke="#fff" strokeWidth="1" />
            <text x={p.x + 6} y={p.y - 4} fontSize="8.5" fontWeight="700" fill="#145c43">
              {p.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
