import { Show, createSignal } from "solid-js";
import "./cd-case.css";

export interface CdCaseProps {
  id: string;
  title: string;
  date: string;
  openable?: boolean;
  showToggle?: boolean;
  show3dEdges?: boolean;
  eager?: boolean;
  /** Controlled open state & lid angle (used by CdFlow to lock lid swing to rAF) */
  open?: boolean;
  lidAngle?: number;
  disableTilt?: boolean;
  onClick?: () => void;
}

export default function CdCase(props: CdCaseProps) {
  const [localOpen, setLocalOpen] = createSignal(false);
  const [tilt, setTilt] = createSignal({ rx: 0, ry: 0, gx: 30, gy: 22, go: 0, active: false });

  const isOpen = () => (props.open !== undefined ? props.open : localOpen());
  const coverSrc = () => `/assets/music/${props.id}.webp`;
  const year = () => new Date(props.date).getFullYear();

  const lidPast90 = () => {
    if (props.lidAngle !== undefined) return props.lidAngle <= -90;
    return undefined;
  };

  function resetTilt() {
    setTilt({ rx: 0, ry: 0, gx: 30, gy: 22, go: 0, active: false });
  }

  function handlePointerMove(e: PointerEvent & { currentTarget: HTMLDivElement }) {
    if (e.pointerType !== "mouse" || isOpen() || props.disableTilt) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const py = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    setTilt({
      rx: (0.5 - py) * 11,
      ry: (px - 0.5) * 11,
      gx: px * 100,
      gy: py * 100,
      go: 1,
      active: true,
    });
  }

  function handleClick() {
    resetTilt();
    if (props.onClick) {
      props.onClick();
    } else if (props.openable) {
      setLocalOpen((prev) => !prev);
    }
  }

  return (
    <div>
      <div
        class="cd-stage"
        data-openable={props.openable ? "true" : undefined}
        data-open={isOpen() ? "true" : "false"}
        data-tilting={tilt().active ? "true" : undefined}
        data-lid-past-90={
          lidPast90() === undefined ? undefined : lidPast90() ? "true" : "false"
        }
        style={{
          "--rx": `${tilt().rx.toFixed(2)}deg`,
          "--ry": `${tilt().ry.toFixed(2)}deg`,
          "--gx": `${tilt().gx.toFixed(1)}%`,
          "--gy": `${tilt().gy.toFixed(1)}%`,
          "--go": String(tilt().go),
          ...(props.lidAngle !== undefined
            ? { "--lid-angle": `${props.lidAngle.toFixed(2)}deg` }
            : {}),
        }}
        onPointerMove={handlePointerMove}
        onPointerLeave={resetTilt}
        onClick={handleClick}
      >
        <div class="cd-shadow" aria-hidden="true" />

        <div class="cd-body">
          <Show when={props.show3dEdges}>
            <div class="cd-edge-left" aria-hidden="true">
              <span class="cd-edge-left-title">{props.title}</span>
            </div>
            <div class="cd-edge-right" aria-hidden="true" />
          </Show>

          <Show when={props.openable}>
            <div class="cd-tray" aria-hidden="true">
              <div class="cd-well">
                <div class="cd-disc">
                  <div class="cd-disc-sheen" />
                  <div class="cd-disc-label">
                    <span>AMAN HARWARA</span>
                    <span class="cd-disc-title">{props.title}</span>
                  </div>
                  <div class="cd-disc-clamp" />
                </div>
                <div class="cd-spindle" />
              </div>
            </div>
          </Show>

          <div class="cd-spine" aria-hidden="true">
            <div
              class="cd-spine-bleed"
              style={{ "background-image": `url('${coverSrc()}')` }}
            />
            <div class="cd-spine-ribs" />
          </div>

          <div class="cd-lid">
            <div class="cd-lid-front">
              <div class="cd-booklet">
                <img
                  src={coverSrc()}
                  alt={`Cover art for ${props.title}`}
                  decoding={props.eager ? undefined : "async"}
                  loading={props.eager ? undefined : "lazy"}
                  draggable={false}
                />
              </div>
              <div class="cd-tab cd-tab--tl" aria-hidden="true" />
              <div class="cd-tab cd-tab--tr" aria-hidden="true" />
              <div class="cd-tab cd-tab--bl" aria-hidden="true" />
              <div class="cd-tab cd-tab--br" aria-hidden="true" />
              <div class="cd-thumb-notch" aria-hidden="true" />
              <div class="cd-gloss" aria-hidden="true" />
            </div>

            <Show when={props.openable}>
              <div class="cd-lid-back" aria-hidden="true">
                <div class="cd-lid-back-inner">
                  <div
                    class="cd-lid-back-echo"
                    style={{ "background-image": `url('${coverSrc()}')` }}
                  />
                  <div class="cd-lid-back-meta">
                    <span>COMPACT DISC</span>
                    <span>© {year()} AMAN HARWARA</span>
                  </div>
                </div>
                <div class="cd-tab cd-tab--tl" />
                <div class="cd-tab cd-tab--tr" />
                <div class="cd-tab cd-tab--bl" />
                <div class="cd-tab cd-tab--br" />
              </div>
            </Show>
          </div>
        </div>
      </div>

      <Show when={props.openable && props.showToggle}>
        <div class="mt-6">
          <button
            type="button"
            aria-expanded={isOpen()}
            onClick={handleClick}
            class="inline-flex cursor-pointer items-center gap-2 rounded-sm border border-white/15 bg-white/[0.04] px-3.5 py-1.5 text-sm font-medium text-zinc-200 transition-colors hover:border-white/25 hover:bg-white/[0.08] hover:text-white"
          >
            {isOpen() ? "Close case" : "Open case"}
          </button>
        </div>
      </Show>
    </div>
  );
}
