import { parse } from "csv-parse/browser/esm/sync";
import { Show, createSignal, onMount } from "solid-js";

type Film = {
  title: string;
  year: string;
  url: string;
};

const storageKey = "letterboxd-roulette:watchlist";
const letterboxdUrl = /^https?:\/\/(?:(?:www\.)?letterboxd\.com|boxd\.it)\/\S+$/i;

function parseWatchlist(csv: string): Film[] {
  let records: string[][];
  try {
    records = parse(csv, { bom: true, skip_empty_lines: true, trim: true });
  } catch {
    throw new Error("This CSV could not be read. Try a fresh watchlist export.");
  }

  const [header = [], ...rows] = records;
  const columns = header.map((name) => name.trim().toLowerCase());
  const titleColumn = columns.indexOf("name");
  const yearColumn = columns.indexOf("year");
  const urlColumn = columns.findIndex(
    (name) => name === "letterboxd uri" || name === "letterboxd url",
  );

  if (titleColumn < 0 || yearColumn < 0 || urlColumn < 0) {
    throw new Error("Choose the watchlist.csv file from your Letterboxd export.");
  }

  return rows.map((row) => {
    const title = row[titleColumn].trim();
    const year = row[yearColumn].trim();
    const url = row[urlColumn].trim();

    if (!title || !letterboxdUrl.test(url)) {
      throw new Error("A film is missing its name or Letterboxd link. Try a fresh export.");
    }

    return { title, year, url: url.replace(/^http:/i, "https:") };
  });
}

export default function LetterboxdRoulette() {
  const [watchlist, setWatchlist] = createSignal<Film[]>();
  const [pick, setPick] = createSignal<Film>();
  const [ready, setReady] = createSignal(false);
  const [loading, setLoading] = createSignal(false);
  const [dragging, setDragging] = createSignal(false);
  const [error, setError] = createSignal("");
  const [storageNotice, setStorageNotice] = createSignal("");
  const filmCount = () => watchlist()?.length ?? 0;
  const importDisabled = () => !ready() || loading();

  onMount(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved !== null) {
        setWatchlist(parseWatchlist(saved));
      }
    } catch {
      setStorageNotice("Your saved watchlist couldn’t be loaded.");
    }
    setReady(true);
  });

  async function importWatchlist(files: File[]) {
    if (importDisabled() || files.length === 0) return;

    if (files.length > 1) {
      setError("Drop or choose one watchlist CSV at a time.");
      return;
    }

    const [file] = files;
    if (!/\.csv$/i.test(file.name) && file.type !== "text/csv") {
      setError("Unzip your Letterboxd export and import watchlist.csv.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const csv = await file.text();
      setWatchlist(parseWatchlist(csv));
      setPick(undefined);
      setStorageNotice("");

      try {
        localStorage.setItem(storageKey, csv);
      } catch {
        setStorageNotice("This import will last until you close or reload the page.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your file couldn’t be opened.");
    } finally {
      setLoading(false);
    }
  }

  function handleDragOver(event: DragEvent) {
    const transfer = event.dataTransfer;
    if (!transfer?.types.includes("Files")) return;

    event.preventDefault();
    transfer.dropEffect = importDisabled() ? "none" : "copy";
    setDragging(!importDisabled());
  }

  function handleDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    void importWatchlist(Array.from(event.dataTransfer?.files ?? []));
  }

  function clearWatchlist() {
    try {
      localStorage.removeItem(storageKey);
    } catch {
      setStorageNotice("Your browser couldn’t clear the saved watchlist.");
      return;
    }

    setWatchlist(undefined);
    setPick(undefined);
    setError("");
    setStorageNotice("");
  }

  function pickFilm() {
    const films = watchlist();
    if (films?.length) {
      setPick(films[Math.floor(Math.random() * films.length)]);
    }
  }

  return (
    <section class="mt-8 grid grid-cols-1 border border-zinc-700 bg-slate-950/30 md:grid-cols-2">
      <div class="min-w-0 p-5 sm:p-8">
        <h3 class="text-xl font-semibold">Import your watchlist</h3>
        <p id="watchlist-help" class="mt-2 text-sm leading-relaxed text-zinc-300">
          Export your data from{" "}
          <a class="text-blue-300 underline underline-offset-4" href="https://letterboxd.com/settings/">
            Letterboxd Settings
          </a>{" "}
          on desktop and unzip the export. The file stays in this browser.
        </p>
        <label
          class="group relative mt-5 block rounded-sm focus-within:outline focus-within:outline-2 focus-within:outline-offset-4 focus-within:outline-blue-300"
          classList={{ "opacity-60": importDisabled() }}
          onDragOver={handleDragOver}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
        >
          <span class="pointer-events-none flex min-h-12 items-center justify-center rounded-sm border border-zinc-500 bg-zinc-800 px-4 py-3 text-center font-semibold [@media(hover:hover)_and_(pointer:fine)]:hidden">
            Choose CSV file
          </span>
          <span
            class="pointer-events-none hidden min-h-36 flex-col items-center justify-center gap-2 rounded-sm border-2 border-dashed p-4 text-center transition-colors [@media(hover:hover)_and_(pointer:fine)]:flex"
            classList={{
              "border-blue-300 bg-blue-400/15": dragging(),
              "border-zinc-500 bg-slate-950/30 group-hover:border-blue-300 group-hover:bg-blue-400/10": !dragging(),
            }}
          >
            <span class="font-semibold">
              {dragging() ? "Drop to import" : "Drop watchlist.csv here"}
            </span>
            <span class="text-sm text-blue-200 underline underline-offset-4">
              Choose CSV file
            </span>
          </span>
          <input
            class="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-wait"
            type="file"
            accept=".csv,text/csv"
            aria-label="Choose CSV file"
            aria-describedby="watchlist-help"
            onChange={(event) => {
              const files = Array.from(event.currentTarget.files ?? []);
              event.currentTarget.value = "";
              void importWatchlist(files);
            }}
            disabled={importDisabled()}
          />
        </label>
        <div class="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-2 text-sm">
          <p class="text-zinc-300" role="status">
            {loading()
              ? "Reading your watchlist…"
              : watchlist() && `${filmCount()} ${filmCount() === 1 ? "film" : "films"} in your watchlist`}
          </p>
          <Show when={watchlist()}>
            <button
              type="button"
              class="text-zinc-300 underline underline-offset-4 hover:text-white disabled:opacity-50"
              onClick={clearWatchlist}
              disabled={loading()}
            >
              Clear watchlist
            </button>
          </Show>
        </div>
        <p class="text-sm text-red-300 empty:hidden mt-3" role="alert">{error()}</p>
        <p class="text-sm text-amber-200 empty:hidden mt-3" role="status">{storageNotice()}</p>
      </div>

      <div class="flex min-w-0 flex-col items-start border-t border-zinc-700 bg-slate-950/50 p-5 sm:p-8 md:border-l md:border-t-0">
        <div class="min-h-24 w-full" aria-live="polite">
          <Show
            when={pick()}
            keyed
            fallback={
              <p class="text-zinc-300">
                {watchlist() && filmCount() === 0
                  ? "Your watchlist is empty. Add films on Letterboxd and import it again."
                  : "Your random pick will appear here."}
              </p>
            }
          >
            {(film) => (
              <>
                <h3 class="break-words text-2xl font-semibold sm:text-3xl">{film.title}</h3>
                <p class="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-zinc-300">
                  <Show when={film.year}><span>{film.year}</span></Show>
                  <a
                    class="text-blue-300 underline underline-offset-4 hover:text-blue-100"
                    href={film.url}
                  >
                    View on Letterboxd
                  </a>
                </p>
              </>
            )}
          </Show>
        </div>
        <button
          type="button"
          class="mt-5 rounded-sm bg-blue-400 px-4 py-2.5 font-semibold text-slate-950 hover:bg-blue-300 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-400"
          onClick={pickFilm}
          disabled={loading() || filmCount() === 0}
        >
          {pick() ? "Pick again" : "Pick a film"}
        </button>
      </div>
    </section>
  );
}
