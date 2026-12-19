import { useId } from "react";

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const ink = "var(--print-ink)";
const blue = "var(--print-blue)";
const paper = "var(--paper)";
const tint = "var(--print-tint)";

// Deterministic grain keeps the ink in register when a slide changes.
function random(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

const grain = (() => {
  const r = random(987);
  return range(1600)
    .map(() => {
      const x = Math.floor(r() * 87),
        y = Math.floor(r() * 87);
      return "M" + x + " " + y + "h" + (r() > 0.85 ? 2 : 1);
    })
    .join("");
})();

function rock(
  x: number,
  y: number,
  width: number,
  height: number,
  seed: number,
) {
  const rnd = random(seed);
  let n = 0;
  const edge = range(201).map((i) => {
    const t = i / 200;
    n = n * 0.87 + (rnd() - 0.5) * 0.11;
    const h =
      (0.7 + n + Math.sin(t * 11 + seed) * 0.13 + Math.cos(t * 27) * 0.05) *
      Math.sin(Math.PI * t);
    return Math.round(x + width * t) + "," + Math.round(y - h * height);
  });
  return "M" + edge.join(" ") + "Z";
}

function Ocean({
  y = 239,
  reflected = false,
}: {
  y?: number;
  reflected?: boolean;
}) {
  const r = random(55);
  const ripples = range(65).map((i) => {
    const start = 15 + r() * (i > 54 ? (i - 53) * 19 : 8);
    const end = 646 - r() * (i > 54 ? (i - 53) * 10 : 15);
    let d = "";
    for (let x = start; x < end;) {
      const len = Math.min(2 + Math.floor(r() * 52), end - x);
      d +=
        "M" +
        Math.round(x) +
        " " +
        Math.round(2 * y + 2.7 * i + i * i * 0.012 + r() * 0.8) / 2 +
        "h" +
        Math.round(len);
      x += len + 1 + r() * i * 0.22;
    }
    return <path key={i} d={d} strokeWidth={0.68 + r() * 0.56} />;
  });
  return (
    <g>
      <path d={rock(15, y, 225, 40, 12)} fill={tint} />
      <path d={rock(21, y, 154, 23, 31)} fill={blue} />
      <path d={rock(218, y, 58, 6, 22)} fill={ink} />
      <path d={rock(410, y, 234, 30, 42)} fill={tint} />
      <path d={rock(497, y, 144, 19, 32)} fill={blue} />
      <g fill="none" stroke={blue}>
        {ripples}
        <path d={"M15 " + y + "H646"} stroke={ink} strokeWidth="1.6" />
      </g>
      {reflected && (
        <g stroke={paper}>
          {range(50).map((i) => (
            <path
              key={i}
              d={
                "M" +
                (276 + r() * 32) +
                " " +
                (y + i * 1.88) +
                "h" +
                (r() * 112 + 10)
              }
              strokeWidth={1 + r()}
            />
          ))}
        </g>
      )}
    </g>
  );
}

function Birds({ x, y }: { x: number; y: number }) {
  return (
    <g transform={"translate(" + x + " " + y + ")"} fill={ink}>
      <path d="M0 0Q9 -1 13 5Q19 -1 29 1Q18 1 13 9Q9 2 0 0" />
      <path
        transform="translate(33 22) scale(.72) rotate(-14)"
        d="M0 0Q9 -1 13 5Q19 -1 29 1Q18 1 13 9Q9 2 0 0"
      />
      <path
        transform="translate(-17 32) scale(.5) rotate(8)"
        d="M0 0Q9 -1 13 5Q19 -1 29 1Q18 1 13 9Q9 2 0 0"
      />
    </g>
  );
}

function Steps({ hatch }: { hatch: string }) {
  return (
    <g>
      {range(14).map((i) => {
        const left = 315 - i * 13.6;
        const right = 456 - i * 10.5;
        const y = 275 + i * 8.9;
        return (
          <g key={i} stroke={ink} strokeWidth=".8">
            <path
              fill={paper}
              d={`M${left} ${y}H${right}l-10.5 2H${left - 13.6}Z`}
            />
            <path
              fill={blue}
              d={`M${left - 13.6} ${y + 2}H${right - 10.5}v6.9H${left - 13.6}Z`}
            />
            <path
              fill={hatch}
              d={`M${left - 13.6} ${y + 2}H${right - 10.5}v6.9H${left - 13.6}Z`}
            />
            <path fill={ink} d={`M${right} ${y}l-10.5 2v6.9H${right}Z`} />
          </g>
        );
      })}
    </g>
  );
}

function Portal({ id }: { id: string }) {
  const hatch = "url(#" + id + "-hatch)";
  const dots = "url(#" + id + "-dots)";
  const front = "M274 85L501 17V320H455V182C455 98 315 113 315 200V320H274Z";
  return (
    <>
      <circle cx="199" cy="135" r="55" fill={blue} />
      <Birds x={83} y={123} />
      <Ocean />
      <path d="M274 319L501 294L610 320L487 354H74Z" fill={tint} />
      <path d="M612 319L512 350H283V311Z" fill={ink} />
      <path d="M500 17L601 82V320H500Z" fill={ink} />
      <path d="M500 17L601 82V320H500Z" fill={"url(#" + id + "-ruling)"} />
      {/* The opening in the back wall reveals a smaller patch of sea. */}
      <path
        d="M310 280V124L456 96V280H399V193C399 141 346 148 346 204V280Z"
        fill={ink}
      />
      <path
        d="M358 160C382 138 399 164 399 193V280H455V103L349 128Z"
        fill={blue}
      />
      <path d="M399 190L455 246V282H399Z" fill={ink} />
      <path d={front} fill={blue} />
      <path d={front} fill={dots} />
      <clipPath id={id + "-facade"}>
        <path d={front} />
      </clipPath>
      <g clipPath={"url(#" + id + "-facade)"}>
        <path d="M274 85L501 17L274 252Z" fill={tint} />
        <path d="M274 85L501 17L274 252Z" fill={hatch} />
      </g>
      <path d={front} fill="none" stroke={ink} strokeWidth="1.25" />
      <path d="M501 18V320" stroke={paper} strokeWidth=".8" />
      <path d="M455 275L511 318L309 399H248Z" fill={ink} />
      <Steps hatch={hatch} />
      <path d="M368 350L612 322L491 358Z" fill={ink} />
    </>
  );
}

function Tide({ id }: { id: string }) {
  return (
    <>
      <circle cx="338" cy="138" r="84" fill={blue} />
      <Birds x={464} y={63} />
      <Ocean y={200} reflected />
      {range(4).map((i) => {
        const d = `M16 ${240 + i * 18}Q165 ${335 + i * 30} 330 ${280 + i * 22} T644 ${197 + i * 29}V${317 + i * 23}Q447 ${253 + i * 23} 253 ${323 + i * 22}T16 ${295 + i * 20}Z`;
        return (
          <g key={i}>
            <path d={d} fill={i % 2 ? blue : tint} />
            <path d={d} fill={"url(#" + id + "-hatch)"} />
          </g>
        );
      })}
    </>
  );
}

function Ridges({ id }: { id: string }) {
  return (
    <>
      <circle cx="433" cy="115" r="69" fill={blue} />
      <Birds x={178} y={76} />
      {range(5).map((i) => {
        const d = rock(
          16 + (i % 2) * 66,
          333 + i * 15,
          627 - (i % 2) * 66,
          320 - i * 37,
          i * 77 + 4,
        );
        return (
          <g key={i}>
            <path d={d} fill={[tint, paper, blue, tint, ink][i]} />
            <path d={d} fill={"url(#" + id + (i % 2 ? "-hatch)" : "-dots)")} />
          </g>
        );
      })}
    </>
  );
}

export function Print({ index = 0 }: { index?: number }) {
  const id = "print-" + useId().replace(/:/g, "");
  const Scene = [Portal, Tide, Ridges][index % 3];
  return (
    <svg
      className="print"
      viewBox="0 0 660 420"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <pattern
          id={id + "-hatch"}
          patternUnits="userSpaceOnUse"
          width="3.5"
          height="3.5"
          patternTransform="rotate(32)"
        >
          <path d="M1 0V3.5" stroke={ink} strokeWidth=".95" />
        </pattern>
        <pattern
          id={id + "-ruling"}
          patternUnits="userSpaceOnUse"
          width="3"
          height="4"
        >
          <path d="M1 0V4" stroke={blue} strokeWidth="1.3" />
        </pattern>
        <pattern
          id={id + "-dots"}
          patternUnits="userSpaceOnUse"
          width="3.2"
          height="3.2"
          patternTransform="rotate(28)"
        >
          <circle cx="1.5" cy="1.5" r=".73" fill={paper} opacity=".56" />
        </pattern>
        <pattern
          id={id + "-grain"}
          patternUnits="userSpaceOnUse"
          width="87"
          height="87"
        >
          <path d={grain} stroke={paper} strokeWidth=".86" />
        </pattern>
      </defs>
      <Scene id={id} />
      <path d="M0 0H660V420H0Z" fill={"url(#" + id + "-grain)"} opacity=".43" />
    </svg>
  );
}

// A numbered series of line studies for articles without a photograph.
export function Bookplate({ seed }: { seed: number }) {
  const r = random(1 + Math.abs(seed) * 147);
  const a = r() * Math.PI,
    b = r() * Math.PI,
    c = 2 + (seed % 4);
  return (
    <svg
      className={"plate plate-" + (seed % 4)}
      viewBox="0 0 400 225"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        transform={`rotate(${seed % 2 ? 18 : -22},200,112)`}
      >
        {range(86).map((i) => {
          const t = i / 85;
          const x = 200 + Math.sin(a + t * c) * 72,
            y = 105 + Math.cos(b + t * c) * 68;
          return (
            <ellipse
              key={i}
              cx={x}
              cy={y}
              rx={98 + 53 * t}
              ry={32 + 53 * t}
              transform={`rotate(${(t * 120 + seed * 42) % 360} ${x} ${y})`}
            />
          );
        })}
      </g>
    </svg>
  );
}
