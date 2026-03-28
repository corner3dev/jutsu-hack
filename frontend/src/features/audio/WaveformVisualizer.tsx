import { useEffect, useRef } from "react";
import { useStore } from "@/stores";

const BAR_COUNT = 16;

export default function WaveformVisualizer() {
  const analyser = useStore((s) => s.micAnalyser);
  const localState = useStore((s) => s.localPlayerState);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const muted = localState === "chakra_boost";

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!analyser || !canvas) return;

    const ctx = canvas.getContext("2d")!;
    const dataArray = new Uint8Array(analyser.frequencyBinCount);
    let raf: number;

    const draw = () => {
      raf = requestAnimationFrame(draw);
      analyser.getByteFrequencyData(dataArray);

      const { width, height } = canvas;
      ctx.clearRect(0, 0, width, height);

      const gap = 3;
      const barW = (width - (BAR_COUNT - 1) * gap) / BAR_COUNT;
      const midY = height / 2;
      const half = BAR_COUNT / 2;

      for (let i = 0; i < BAR_COUNT; i++) {
        const dataIndex = i < half ? half - 1 - i : i - half;
        const raw = muted ? 0 : dataArray[dataIndex] / 255;
        const val = raw * 0.9 + 0.05;
        const barH = val * midY;
        const x = i * (barW + gap);

        const alpha = 0.4 + raw * 0.6;
        ctx.fillStyle = `rgba(42, 108, 255, ${alpha})`;

        ctx.beginPath();
        ctx.roundRect(x, midY - barH, barW, barH, 2);
        ctx.fill();

        ctx.beginPath();
        ctx.roundRect(x, midY, barW, barH, 2);
        ctx.fill();
      }
    };

    draw();
    return () => cancelAnimationFrame(raf);
  }, [analyser, muted]);

  return (
    <canvas
      ref={canvasRef}
      width={400}
      height={48}
      className="w-full h-10 opacity-80"
    />
  );
}
