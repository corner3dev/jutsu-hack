import SignSquare from "./SignSquare";

interface SignGridProps {
  signs: string[];
  validatedCount: number;
}

/** Returns the number of columns for the grid based on total sign count */
function getCols(total: number): number {
  if (total <= 2) return 2;
  if (total <= 4) return 2;
  if (total <= 6) return 3;
  if (total <= 9) return 3;
  return 4; // 10-12
}

export default function SignGrid({ signs, validatedCount }: SignGridProps) {
  const cols = getCols(signs.length);

  return (
    <div
      className="grid gap-3 w-fit"
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
    >
      {signs.map((sign, i) => {
        const state =
          i < validatedCount
            ? "complete"
            : i === validatedCount
              ? "current"
              : "not_done";

        return <SignSquare key={`${i}-${sign}`} name={sign} state={state} />;
      })}
    </div>
  );
}
