import { motion, AnimatePresence } from "framer-motion";
import { useEffect, useState } from "react";
import type { SpellAnimation as SpellAnimationType } from "@/types/game";

interface Props {
  animation: SpellAnimationType;
  onComplete: () => void;
}

const DURATION = 2000; // ms

/** Color palettes per element */
const PALETTES: Record<SpellAnimationType, { primary: string; secondary: string; glow: string }> = {
  fire: { primary: "#ff4500", secondary: "#ff8c00", glow: "#ff6347" },
  water: { primary: "#1e90ff", secondary: "#00bfff", glow: "#4169e1" },
  lightning: { primary: "#ffd700", secondary: "#fffacd", glow: "#ffff00" },
  earth: { primary: "#8b4513", secondary: "#d2691e", glow: "#a0522d" },
  wind: { primary: "#98fb98", secondary: "#f0fff0", glow: "#00fa9a" },
  shadow: { primary: "#4b0082", secondary: "#8a2be2", glow: "#9400d3" },
};

/** Particle burst — many small circles fly outward from center */
function ParticleBurst({ color, count }: { color: string; count: number }) {
  return (
    <>
      {Array.from({ length: count }).map((_, i) => {
        const angle = (360 / count) * i + Math.random() * 20 - 10;
        const rad = (angle * Math.PI) / 180;
        const dist = 150 + Math.random() * 200;
        const size = 4 + Math.random() * 8;
        return (
          <motion.div
            key={i}
            className="absolute rounded-full"
            style={{
              width: size,
              height: size,
              backgroundColor: color,
              left: "50%",
              top: "50%",
              marginLeft: -size / 2,
              marginTop: -size / 2,
              boxShadow: `0 0 ${size * 2}px ${color}`,
            }}
            initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
            animate={{
              x: Math.cos(rad) * dist,
              y: Math.sin(rad) * dist,
              opacity: 0,
              scale: 0.2,
            }}
            transition={{
              duration: 1.2 + Math.random() * 0.5,
              ease: "easeOut",
              delay: Math.random() * 0.2,
            }}
          />
        );
      })}
    </>
  );
}

/** Central energy orb that expands and fades */
function EnergyOrb({ primary, glow }: { primary: string; glow: string }) {
  return (
    <motion.div
      className="absolute rounded-full"
      style={{
        width: 60,
        height: 60,
        left: "50%",
        top: "50%",
        marginLeft: -30,
        marginTop: -30,
        background: `radial-gradient(circle, ${glow}, ${primary}, transparent)`,
        boxShadow: `0 0 60px 30px ${glow}40, 0 0 120px 60px ${primary}20`,
      }}
      initial={{ scale: 0.3, opacity: 1 }}
      animate={{ scale: 5, opacity: 0 }}
      transition={{ duration: 1.5, ease: "easeOut" }}
    />
  );
}

/** Shockwave ring */
function ShockwaveRing({ color, delay }: { color: string; delay: number }) {
  return (
    <motion.div
      className="absolute rounded-full border-2"
      style={{
        width: 80,
        height: 80,
        left: "50%",
        top: "50%",
        marginLeft: -40,
        marginTop: -40,
        borderColor: color,
        boxShadow: `0 0 20px ${color}60, inset 0 0 20px ${color}30`,
      }}
      initial={{ scale: 0.5, opacity: 1 }}
      animate={{ scale: 6, opacity: 0 }}
      transition={{ duration: 1.0, ease: "easeOut", delay }}
    />
  );
}

/** Fire-specific: rising flame streaks */
function FlameStreaks({ color }: { color: string }) {
  return (
    <>
      {Array.from({ length: 12 }).map((_, i) => {
        const x = -100 + Math.random() * 200;
        return (
          <motion.div
            key={i}
            className="absolute"
            style={{
              width: 6 + Math.random() * 6,
              height: 40 + Math.random() * 60,
              left: "50%",
              bottom: "50%",
              marginLeft: x,
              borderRadius: "50%",
              background: `linear-gradient(to top, ${color}, transparent)`,
              filter: `blur(2px)`,
            }}
            initial={{ y: 0, opacity: 0.8, scaleY: 0.3 }}
            animate={{ y: -200 - Math.random() * 100, opacity: 0, scaleY: 1.5 }}
            transition={{ duration: 0.8 + Math.random() * 0.4, ease: "easeOut", delay: Math.random() * 0.3 }}
          />
        );
      })}
    </>
  );
}

/** Lightning-specific: jagged bolt lines */
function LightningBolts({ color }: { color: string }) {
  return (
    <>
      {Array.from({ length: 6 }).map((_, i) => {
        const angle = Math.random() * 360;
        const rad = (angle * Math.PI) / 180;
        return (
          <motion.div
            key={i}
            className="absolute"
            style={{
              width: 3,
              height: 120 + Math.random() * 80,
              left: "50%",
              top: "50%",
              transformOrigin: "top center",
              transform: `rotate(${angle}deg)`,
              background: `linear-gradient(to bottom, ${color}, transparent)`,
              boxShadow: `0 0 10px ${color}, 0 0 20px ${color}80`,
              filter: "blur(1px)",
            }}
            initial={{ opacity: 1, scaleY: 0 }}
            animate={{ opacity: 0, scaleY: 1 }}
            transition={{
              duration: 0.3,
              delay: i * 0.08,
              ease: "easeOut",
            }}
          />
        );
      })}
    </>
  );
}

/** Water-specific: concentric ripples */
function WaterRipples({ color }: { color: string }) {
  return (
    <>
      {Array.from({ length: 5 }).map((_, i) => (
        <motion.div
          key={i}
          className="absolute rounded-full"
          style={{
            width: 100,
            height: 100,
            left: "50%",
            top: "50%",
            marginLeft: -50,
            marginTop: -50,
            border: `2px solid ${color}`,
            boxShadow: `0 0 15px ${color}40`,
          }}
          initial={{ scale: 0.3, opacity: 0.8 }}
          animate={{ scale: 4 + i, opacity: 0 }}
          transition={{ duration: 1.5, delay: i * 0.15, ease: "easeOut" }}
        />
      ))}
    </>
  );
}

/** Wind-specific: swirling arcs */
function WindSwirls({ color }: { color: string }) {
  return (
    <>
      {Array.from({ length: 8 }).map((_, i) => {
        const startAngle = (360 / 8) * i;
        return (
          <motion.div
            key={i}
            className="absolute"
            style={{
              width: 80,
              height: 4,
              left: "50%",
              top: "50%",
              marginLeft: -40,
              marginTop: -2,
              transformOrigin: "center center",
              background: `linear-gradient(to right, transparent, ${color}, transparent)`,
              borderRadius: 2,
              filter: "blur(1px)",
            }}
            initial={{ rotate: startAngle, scale: 0.5, opacity: 0.9 }}
            animate={{ rotate: startAngle + 180, scale: 3, opacity: 0 }}
            transition={{ duration: 1.2, ease: "easeOut", delay: i * 0.05 }}
          />
        );
      })}
    </>
  );
}

/** Earth-specific: chunks flying out */
function EarthChunks({ color }: { color: string }) {
  return (
    <>
      {Array.from({ length: 10 }).map((_, i) => {
        const angle = Math.random() * 360;
        const rad = (angle * Math.PI) / 180;
        const dist = 80 + Math.random() * 150;
        const size = 10 + Math.random() * 20;
        return (
          <motion.div
            key={i}
            className="absolute"
            style={{
              width: size,
              height: size,
              left: "50%",
              top: "50%",
              marginLeft: -size / 2,
              marginTop: -size / 2,
              backgroundColor: color,
              borderRadius: Math.random() > 0.5 ? "20%" : "40%",
              transform: `rotate(${Math.random() * 45}deg)`,
              boxShadow: `0 0 8px ${color}80`,
            }}
            initial={{ x: 0, y: 0, opacity: 1, scale: 0.5 }}
            animate={{
              x: Math.cos(rad) * dist,
              y: Math.sin(rad) * dist - 50,
              opacity: 0,
              scale: 1,
              rotate: Math.random() * 360,
            }}
            transition={{ duration: 1 + Math.random() * 0.5, ease: "easeOut", delay: Math.random() * 0.15 }}
          />
        );
      })}
    </>
  );
}

/** Shadow-specific: dark tendrils */
function ShadowTendrils({ color }: { color: string }) {
  return (
    <>
      {Array.from({ length: 10 }).map((_, i) => {
        const angle = (360 / 10) * i;
        return (
          <motion.div
            key={i}
            className="absolute"
            style={{
              width: 8,
              height: 100 + Math.random() * 60,
              left: "50%",
              top: "50%",
              marginLeft: -4,
              transformOrigin: "center top",
              transform: `rotate(${angle}deg)`,
              background: `linear-gradient(to bottom, ${color}, transparent)`,
              borderRadius: 4,
              filter: "blur(2px)",
            }}
            initial={{ scaleY: 0, opacity: 0.9 }}
            animate={{ scaleY: 1.5, opacity: 0 }}
            transition={{ duration: 1, ease: "easeOut", delay: i * 0.05 }}
          />
        );
      })}
    </>
  );
}

/** Element-specific accent effect */
function ElementEffect({ type, color }: { type: SpellAnimationType; color: string }) {
  switch (type) {
    case "fire":
      return <FlameStreaks color={color} />;
    case "lightning":
      return <LightningBolts color={color} />;
    case "water":
      return <WaterRipples color={color} />;
    case "wind":
      return <WindSwirls color={color} />;
    case "earth":
      return <EarthChunks color={color} />;
    case "shadow":
      return <ShadowTendrils color={color} />;
  }
}

export default function SpellAnimation({ animation, onComplete }: Props) {
  const [visible, setVisible] = useState(true);
  const palette = PALETTES[animation];

  useEffect(() => {
    const timer = setTimeout(() => {
      setVisible(false);
      onComplete();
    }, DURATION);
    return () => clearTimeout(timer);
  }, [onComplete]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          className="absolute inset-0 z-50 pointer-events-none overflow-hidden"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
        >
          {/* Full-screen color flash */}
          <motion.div
            className="absolute inset-0"
            style={{ backgroundColor: palette.glow }}
            initial={{ opacity: 0.4 }}
            animate={{ opacity: 0 }}
            transition={{ duration: 0.6 }}
          />

          {/* Central effects container */}
          <div className="absolute inset-0 flex items-center justify-center">
            <EnergyOrb primary={palette.primary} glow={palette.glow} />
            <ShockwaveRing color={palette.primary} delay={0} />
            <ShockwaveRing color={palette.secondary} delay={0.15} />
            <ShockwaveRing color={palette.primary} delay={0.3} />
            <ParticleBurst color={palette.primary} count={24} />
            <ParticleBurst color={palette.secondary} count={16} />
            <ElementEffect type={animation} color={palette.secondary} />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
