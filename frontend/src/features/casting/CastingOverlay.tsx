import { motion } from "framer-motion";
import { useStore } from "@/stores";
import SignGrid from "./SignGrid";

/**
 * Full-screen translucent overlay shown when the local player is casting.
 * Displays the jutsu name and the sign grid.
 */
export default function CastingOverlay() {
  const jutsuName = useStore((s) => s.pendingJutsuName);
  const handSigns = useStore((s) => s.handSigns);
  const validatedCount = useStore((s) => s.validatedCount);

  if (!jutsuName || handSigns.length === 0) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
      className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-bg/60 backdrop-blur-[2px]"
    >
      {/* Jutsu name header */}
      <motion.h2
        initial={{ y: -20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.1 }}
        className="text-2xl font-bold text-accent mb-6 tracking-wide"
      >
        {jutsuName}
      </motion.h2>

      {/* Sign grid */}
      <SignGrid signs={handSigns} validatedCount={validatedCount} />

      {/* Progress text */}
      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.2 }}
        className="mt-5 text-sm text-muted"
      >
        {validatedCount} / {handSigns.length} signs completed
      </motion.p>
    </motion.div>
  );
}
