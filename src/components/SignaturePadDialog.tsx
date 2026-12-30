import { useEffect, useRef, useState } from 'react';
import { tr } from '../data/i18n';
import type { Lang } from '../data/i18n';
import { AppDialog } from './AppDialog';

interface Props {
  open: boolean;
  lang: Lang;
  roleLabel: string;
  onClose: () => void;
  onSave: (dataUrl: string) => void;
}

export function SignaturePadDialog({ open, lang, roleLabel, onClose, onSave }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [drawing, setDrawing] = useState(false);
  const [hasInk, setHasInk] = useState(false);

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = '#10291f';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
    }
    setHasInk(false);
  }, [open]);

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * e.currentTarget.width,
      y: ((e.clientY - rect.top) / rect.height) * e.currentTarget.height,
    };
  };

  const clear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    setHasInk(false);
  };

  return (
    <AppDialog
      open={open}
      onClose={onClose}
      title={`${tr(lang, 'sigDrawPrefix')} ${roleLabel}`}
      footer={
        <>
          <button type="button" className="btn" onClick={clear}>
            {tr(lang, 'clear')}
          </button>
          <button type="button" className="btn" onClick={onClose}>
            {tr(lang, 'cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!hasInk}
            onClick={() => {
              if (!canvasRef.current) return;
              onSave(canvasRef.current.toDataURL('image/png'));
              onClose();
            }}
          >
            {tr(lang, 'sigSave')}
          </button>
        </>
      }
    >
      <p style={{ margin: '0 0 10px', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
        {tr(lang, 'sigHint')}
      </p>
      <canvas
        ref={canvasRef}
        width={520}
        height={180}
        style={{
          width: '100%',
          height: 170,
          border: '1.5px dashed var(--border-strong)',
          borderRadius: 10,
          background: '#fdfdfb',
          touchAction: 'none',
          cursor: 'crosshair',
        }}
        onPointerDown={(e) => {
          const ctx = canvasRef.current?.getContext('2d');
          if (!ctx) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const p = getPos(e);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          setDrawing(true);
          setHasInk(true);
        }}
        onPointerMove={(e) => {
          if (!drawing) return;
          const ctx = canvasRef.current?.getContext('2d');
          if (!ctx) return;
          const p = getPos(e);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
        }}
        onPointerUp={() => setDrawing(false)}
        onPointerCancel={() => setDrawing(false)}
      />
    </AppDialog>
  );
}
