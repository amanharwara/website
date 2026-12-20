interface Props {
  levels: string;
  compact?: boolean;
}

export default function TrackWaveform(props: Props) {
  // Keep the loudest of each three adjacent bars in the narrow CD tracklist.
  const stride = props.compact ? 3 : 1;
  const levels = Array.from(props.levels, (digit) => parseInt(digit, 36));
  const bars = levels.length / stride;
  const path = Array.from({ length: bars }, (_, i) => {
    const start = i * stride;
    const height = Math.max(1, ...levels.slice(start, start + stride));
    return `M${4 * i + 2} -${height}V${height}`;
  }).join("");

  return (
    <svg
      aria-hidden="true"
      viewBox={`0 -37 ${bars * 4} 74`}
      preserveAspectRatio="none"
      class="text-(--accent) opacity-70 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
      classList={{
        "h-5 w-[28%] max-w-32 shrink-0": props.compact,
        "h-7 w-full max-sm:col-start-2 max-sm:col-end-[-1] max-sm:row-start-2 max-sm:h-5": !props.compact,
      }}
    >
      <path d={path} stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
    </svg>
  );
}
