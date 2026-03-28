import re

VALID_SIGNS = frozenset(
    {"tiger", "boar", "dog", "dragon", "ram", "serpent", "monkey", "bird", "horse", "ox"}
)


def normalize_sign(name: str) -> str:
    s = re.sub(r"[^a-z]", "", name.lower().strip())
    if s == "snake":
        return "serpent"
    return s


def coerce_hand_signs(raw: list[str]) -> list[str]:
    out: list[str] = []
    for s in raw:
        n = normalize_sign(s)
        if n in VALID_SIGNS:
            out.append(n)
        else:
            for v in VALID_SIGNS:
                if v.startswith(n) or n.startswith(v):
                    out.append(v)
                    break
            else:
                out.append("tiger")
    if len(out) < 3:
        while len(out) < 3:
            out.append("ram")
    return out[:6]
