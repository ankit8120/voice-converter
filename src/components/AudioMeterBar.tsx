import { useEffect, useRef } from "react";

interface AudioMeterBarProps {
  active: boolean;
  micMuted: boolean;
  speakerMuted: boolean;
  isTranslatorSpeaking: boolean;
  getAudioLevels: (barCount?: number) => { input: number[]; output: number[] };
}

export function AudioMeterBar({
  active,
  micMuted,
  speakerMuted,
  isTranslatorSpeaking,
  getAudioLevels,
}: AudioMeterBarProps) {
  const inputCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const outputCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const getLevelsRef = useRef(getAudioLevels);
  getLevelsRef.current = getAudioLevels;

  useEffect(() => {
    let frameId = 0;
    const barCount = 28;

    const drawBars = (
      canvas: HTMLCanvasElement | null,
      levels: number[],
      activeColor: string,
      idleColor: string
    ) => {
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const targetW = Math.round(rect.width * dpr);
      const targetH = Math.round(rect.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.clearRect(0, 0, targetW, targetH);

      const gap = 3 * dpr;
      const totalGap = gap * (barCount - 1);
      const barWidth = Math.max(2 * dpr, (targetW - totalGap) / barCount);
      const minHeight = 3 * dpr;
      const maxHeight = targetH - 4 * dpr;

      for (let i = 0; i < barCount; i++) {
        const level = levels[i] ?? 0;
        const h = Math.max(minHeight, level * maxHeight);
        const x = i * (barWidth + gap);
        const y = (targetH - h) / 2;

        ctx.fillStyle = level > 0.04 ? activeColor : idleColor;
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, h, 2 * dpr);
        ctx.fill();
      }
    };

    const render = () => {
      const { input, output } = active
        ? getLevelsRef.current(barCount)
        : {
            input: new Array<number>(barCount).fill(0),
            output: new Array<number>(barCount).fill(0),
          };

      drawBars(inputCanvasRef.current, input, "#111827", "#E5E7EB");
      drawBars(outputCanvasRef.current, output, "#2563EB", "#E5E7EB");

      if (active) {
        frameId = window.requestAnimationFrame(render);
      }
    };

    render();

    return () => {
      if (frameId) window.cancelAnimationFrame(frameId);
    };
  }, [active, micMuted, speakerMuted]);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[#E5E7EB] border-b border-[#E5E7EB] bg-[#FAFAFB]">
      <div className="flex items-center gap-4 px-5 py-3">
        <div className="min-w-[104px] shrink-0">
          <div className="text-xs font-medium text-[#111827]">Microphone</div>
          <div className="text-[11px] text-[#6B7280] font-mono tabular-nums">
            {!active ? "Standby" : micMuted ? "Muted" : "16 kHz PCM"}
          </div>
        </div>
        <canvas
          ref={inputCanvasRef}
          aria-label="Live microphone input level"
          className="h-7 w-full"
        />
      </div>

      <div className="flex items-center gap-4 px-5 py-3">
        <div className="min-w-[104px] shrink-0">
          <div className="text-xs font-medium text-[#111827]">Translated Audio</div>
          <div className="text-[11px] text-[#6B7280] font-mono tabular-nums">
            {!active
              ? "Standby"
              : speakerMuted
                ? "Muted"
                : isTranslatorSpeaking
                  ? "Speaking"
                  : "24 kHz PCM"}
          </div>
        </div>
        <canvas
          ref={outputCanvasRef}
          aria-label="Live translated speech output level"
          className="h-7 w-full"
        />
      </div>
    </div>
  );
}
