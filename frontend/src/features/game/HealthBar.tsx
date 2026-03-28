import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";

interface HealthBarProps {
  value: number;
  max?: number;
}

export default function HealthBar({ value, max = 100 }: HealthBarProps) {
  const [ghostValue, setGhostValue] = useState(value);
  const [hit, setHit] = useState(false);
  const prevRef = useRef(value);
  const ghostTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (value < prevRef.current) {
      // Took damage — flash and delay ghost drain
      setHit(true);
      setTimeout(() => setHit(false), 150);
      clearTimeout(ghostTimer.current);
      ghostTimer.current = setTimeout(() => setGhostValue(value), 500);
    } else {
      // Heal or init
      setGhostValue(value);
    }
    prevRef.current = value;
  }, [value]);

  const pct = Math.max(0, (value / max) * 100);
  const ghostPct = Math.max(0, (ghostValue / max) * 100);

  return (
    <div className="relative h-3 rounded-full overflow-hidden bg-black/50 border border-border/30">
      {/* Ghost trailing bar */}
      <motion.div
        className="absolute inset-y-0 left-0 rounded-full bg-sharingan/40"
        animate={{ width: `${ghostPct}%` }}
        transition={{ duration: 0.8, ease: "easeOut" }}
      />
      {/* Main HP bar */}
      <motion.div
        className="absolute inset-y-0 left-0 rounded-full"
        style={{
          background: "linear-gradient(to right, var(--color-hp-start), var(--color-hp-end))",
        }}
        animate={{
          width: `${pct}%`,
          filter: hit ? "brightness(3)" : "brightness(1)",
        }}
        transition={{
          width: { duration: 0.12, ease: "easeOut" },
          filter: { duration: 0.12 },
        }}
      />
    </div>
  );
}
