import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";

interface ChakraBarProps {
  value: number;
  max?: number;
}

export default function ChakraBar({ value, max = 100 }: ChakraBarProps) {
  const [ghostValue, setGhostValue] = useState(value);
  const [flash, setFlash] = useState(false);
  const prevRef = useRef(value);
  const ghostTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (value < prevRef.current) {
      // Chakra consumed — flash and delay ghost drain
      setFlash(true);
      setTimeout(() => setFlash(false), 150);
      clearTimeout(ghostTimer.current);
      ghostTimer.current = setTimeout(() => setGhostValue(value), 500);
    } else {
      setGhostValue(value);
    }
    prevRef.current = value;
  }, [value]);

  const pct = Math.max(0, (value / max) * 100);
  const ghostPct = Math.max(0, (ghostValue / max) * 100);

  return (
    <div className="relative h-2.5 rounded-full overflow-hidden bg-black/50 border border-border/30">
      {/* Ghost trailing bar */}
      <motion.div
        className="absolute inset-y-0 left-0 rounded-full bg-rasengan/30"
        animate={{ width: `${ghostPct}%` }}
        transition={{ duration: 0.8, ease: "easeOut" }}
      />
      {/* Main chakra bar */}
      <motion.div
        className="absolute inset-y-0 left-0 rounded-full"
        style={{
          background: "linear-gradient(to right, var(--color-chakra-start), var(--color-chakra-end))",
        }}
        animate={{
          width: `${pct}%`,
          filter: flash ? "brightness(3)" : "brightness(1)",
        }}
        transition={{
          width: { duration: 0.12, ease: "easeOut" },
          filter: { duration: 0.12 },
        }}
      />
    </div>
  );
}
