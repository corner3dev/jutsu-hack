import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";

import birdIcon from "@/icons/bird.svg";
import tigerIcon from "@/icons/tiger.svg";
import dragonIcon from "@/icons/dragon.svg";
import ratIcon from "@/icons/rat.svg";
import boarIcon from "@/icons/boar.svg";
import oxIcon from "@/icons/ox.svg";
import horseIcon from "@/icons/horse.svg";
import dogIcon from "@/icons/dog.svg";
import snakeIcon from "@/icons/snake.svg";
import hareIcon from "@/icons/hare.svg";
import monkeyIcon from "@/icons/monkey.svg";
import ramIcon from "@/icons/ram.svg";

const SIGN_ICONS: Record<string, string> = {
  bird: birdIcon,
  tiger: tigerIcon,
  dragon: dragonIcon,
  rat: ratIcon,
  boar: boarIcon,
  ox: oxIcon,
  horse: horseIcon,
  dog: dogIcon,
  serpent: snakeIcon,
  snake: snakeIcon,
  hare: hareIcon,
  monkey: monkeyIcon,
  ram: ramIcon,
};

type SignState = "complete" | "current" | "not_done";

interface SignSquareProps {
  name: string;
  state: SignState;
}

const STATE_STYLES: Record<SignState, string> = {
  complete: "border-leaf bg-leaf/15 shadow-[0_0_12px_var(--color-leaf)]",
  current: "border-accent bg-accent/15 shadow-[0_0_16px_var(--color-accent)] scale-105",
  not_done: "border-sharingan/40 bg-sharingan/8",
};

const ICON_COLORS: Record<SignState, string> = {
  complete: "text-leaf-light",
  current: "text-accent",
  not_done: "text-sharingan/60",
};

export default function SignSquare({ name, state }: SignSquareProps) {
  const prevState = useRef(state);
  const [burst, setBurst] = useState(false);

  // Detect transition from current → complete (chakra burst)
  useEffect(() => {
    if (prevState.current === "current" && state === "complete") {
      setBurst(true);
      const t = setTimeout(() => setBurst(false), 600);
      return () => clearTimeout(t);
    }
    prevState.current = state;
  }, [state]);

  const icon = SIGN_ICONS[name.toLowerCase()];
  const label = name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();

  return (
    <motion.div
      layout
      className={`relative flex flex-col items-center justify-center rounded-xl border-2 p-3 transition-colors ${STATE_STYLES[state]}`}
      animate={{ scale: state === "current" ? 1.05 : 1 }}
      transition={{ type: "spring", stiffness: 300, damping: 20 }}
    >
      {/* Chakra burst effect */}
      <AnimatePresence>
        {burst && (
          <>
            {/* Radial glow */}
            <motion.div
              className="absolute inset-0 rounded-xl"
              initial={{ opacity: 0.9, scale: 0.8 }}
              animate={{ opacity: 0, scale: 2.2 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.6, ease: "easeOut" }}
              style={{
                background:
                  "radial-gradient(circle, var(--color-leaf-light) 0%, transparent 70%)",
              }}
            />
            {/* Particle rings */}
            {[0, 1, 2].map((i) => (
              <motion.div
                key={i}
                className="absolute rounded-full border border-leaf-light/60"
                initial={{ width: 8, height: 8, opacity: 0.8 }}
                animate={{
                  width: 80 + i * 20,
                  height: 80 + i * 20,
                  opacity: 0,
                }}
                transition={{
                  duration: 0.5,
                  delay: i * 0.08,
                  ease: "easeOut",
                }}
              />
            ))}
          </>
        )}
      </AnimatePresence>

      {/* Icon */}
      {icon ? (
        <img
          src={icon}
          alt={name}
          className={`w-8 h-8 ${ICON_COLORS[state]}`}
          style={{
            filter: state === "complete"
              ? "invert(70%) sepia(50%) saturate(500%) hue-rotate(80deg) brightness(1.1)"
              : state === "current"
                ? "invert(75%) sepia(60%) saturate(600%) hue-rotate(10deg) brightness(1.1)"
                : "invert(40%) sepia(30%) saturate(400%) hue-rotate(-10deg) brightness(0.9) opacity(0.6)",
          }}
        />
      ) : (
        <span className={`text-3xl ${ICON_COLORS[state]} select-none`}>{name}</span>
      )}

      {/* Label */}
      <span className={`text-[11px] font-semibold mt-1 ${ICON_COLORS[state]}`}>
        {label}
      </span>

      {/* Checkmark for complete */}
      {state === "complete" && (
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-leaf flex items-center justify-center"
        >
          <span className="text-white text-xs">&#10003;</span>
        </motion.div>
      )}
    </motion.div>
  );
}
