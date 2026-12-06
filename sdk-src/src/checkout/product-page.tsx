import type { ComponentChildren } from "preact";
import { useRef, useState } from "preact/hooks";

import type { ShopCatalogPick, ShopOfferCatalogChoice, ShopOfferColor, ShopOfferStyle } from "../shared/revenue-api.js";

/**
 * The checkout's Style and Color steps: a three-column grid of tiles (a style
 * tile is the style's image and its name; a colour tile is the door in that
 * colour, else its swatch, else a neutral block). A picture tile is a large
 * framed image with the name under it: the selection outline is the frame,
 * so it sits right on the picture. Product photos are shot on white, and the
 * frame multiplies them onto its tint so the white disappears. A plain
 * choice uses the same grid with label-only tiles.
 *
 * Each grid is a radio group: arrow keys move and select, Home/End, one tab
 * stop.
 */

export const CATALOG_MESSAGES = {
  styleHeading: "Door style",
  colorHeading: "Color",
  chooseStyle: "Choose a style.",
  chooseColor: "Choose a color.",
} as const;

export function styleOf(choice: ShopOfferCatalogChoice, key: string): ShopOfferStyle | undefined {
  return choice.styles.find((s) => s.key === key);
}

export function colorOf(style: ShopOfferStyle | undefined, key: string): ShopOfferColor | undefined {
  return style?.colors.find((c) => c.key === key);
}

/** `colorKey` when `style` is made in it; else its only colour, when it has one; else none. */
function colorFor(style: ShopOfferStyle, colorKey: string): string {
  if (colorOf(style, colorKey)) return colorKey;
  return style.colors.length === 1 ? style.colors[0]!.key : "";
}

/**
 * The pick after the visitor chooses `styleKey`: the colour stays when the new
 * style is made in it; a style made in one colour takes it; else it is cleared
 * (the Color step asks again).
 */
export function pickForStyle(choice: ShopOfferCatalogChoice, pick: ShopCatalogPick, styleKey: string): ShopCatalogPick {
  const style = styleOf(choice, styleKey);
  if (!style) return pick;
  return { style: style.key, color: colorFor(style, pick.color) };
}

/**
 * The pick made valid against the offer as it is now (it may have been read
 * again): an unknown style falls back to the first style; a colour the style
 * does not list is cleared, unless the style is made in one colour only.
 */
export function settlePick(choice: ShopOfferCatalogChoice, pick: ShopCatalogPick): ShopCatalogPick {
  const style = styleOf(choice, pick.style) ?? choice.styles[0]!;
  return { style: style.key, color: colorFor(style, pick.color) };
}

/**
 * Which pick steps the offer asks: Style only when there is more than one
 * style, Color only when some style comes in more than one colour. An offer
 * that sells one style in one colour (a fixed sample) asks neither: the
 * visitor has nothing to choose, and the offer step shows what they order.
 */
export function catalogSteps(choice: ShopOfferCatalogChoice): { style: boolean; color: boolean } {
  return {
    style: choice.styles.length > 1,
    color: choice.styles.some((s) => s.colors.length > 1),
  };
}

/** What a visitor with nothing to choose orders: the picture and the names. */
export function OrderedItem({
  imageUrl,
  fallbackImageUrl,
  name,
  detail,
  note,
}: {
  imageUrl?: string;
  /** Tried when `imageUrl` fails to load (the colour's photo → the style's). */
  fallbackImageUrl?: string;
  name: string;
  detail?: string;
  /** A line under the detail (a fixed sample: the offer's pitch). */
  note?: string;
}) {
  return (
    <div class="fvc-item" data-fv-checkout-item>
      {(imageUrl || fallbackImageUrl) && (
        <span class="fvc-item-pic">
          <Picture src={imageUrl ?? fallbackImageUrl} fallback={imageUrl && fallbackImageUrl ? <Picture src={fallbackImageUrl} /> : null} />
        </span>
      )}
      <span class="fvc-item-b">
        <b data-fv-checkout-item-name>{name}</b>
        {detail && <span class="fvc-sub" data-fv-checkout-item-detail>{detail}</span>}
        {note && <span class="fvc-sub fvc-item-note" data-fv-checkout-item-note>{note}</span>}
      </span>
    </div>
  );
}

/** What is still missing before the order (and on which step), or null when the pick can be ordered. */
export function catalogPickIssue(
  choice: ShopOfferCatalogChoice,
  pick: ShopCatalogPick,
): { step: "style" | "color"; message: string } | null {
  const style = styleOf(choice, pick.style);
  if (!style) return { step: "style", message: CATALOG_MESSAGES.chooseStyle };
  if (!colorOf(style, pick.color)) return { step: "color", message: CATALOG_MESSAGES.chooseColor };
  return null;
}

/** An image that falls back when it has no URL or fails to load (catalog URLs may expire). */
export function Picture({
  src,
  fallback = null,
}: {
  src: string | undefined;
  fallback?: ComponentChildren;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) return <>{fallback}</>;
  return <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(src)} />;
}

interface Tile {
  key: string;
  label: string;
}

interface TileGridProps<T extends Tile> {
  /** The group's accessible name. */
  label: string;
  items: T[];
  selected: string;
  onSelect: (key: string) => void;
  /** `data-fv-checkout-<name>` on the group. */
  name: "styles" | "colors" | "choice";
  /** The tile's picture, above its label; none = a label-only tile. */
  media?: (item: T) => ComponentChildren;
}

export function TileGrid<T extends Tile>({ label, items, selected, onSelect, name, media }: TileGridProps<T>) {
  const grid = useRef<HTMLDivElement>(null);
  // One tab stop: the selected tile, else the first.
  const tabStop = items.some((i) => i.key === selected) ? selected : items[0]?.key;

  function onKeyDown(event: KeyboardEvent) {
    const index = items.findIndex((i) => i.key === tabStop);
    const last = items.length - 1;
    const k = event.key;
    const target =
      k === "ArrowRight" || k === "ArrowDown"
        ? index >= last ? 0 : index + 1
        : k === "ArrowLeft" || k === "ArrowUp"
          ? index <= 0 ? last : index - 1
          : k === "Home" ? 0 : k === "End" ? last : -1;
    if (target < 0) return;
    event.preventDefault();
    onSelect(items[target]!.key);
    grid.current?.querySelectorAll<HTMLElement>('[role="radio"]')[target]?.focus();
  }

  return (
    <div
      ref={grid}
      role="radiogroup"
      aria-label={label}
      class="fvc-grid"
      onKeyDown={onKeyDown}
      {...{ [`data-fv-checkout-${name}`]: "" }}
    >
      {items.map((item) => {
        const on = item.key === selected;
        return (
          <button
            key={item.key}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={item.key === tabStop ? 0 : -1}
            class={media ? "fvc-tile fvc-tile-m" : "fvc-tile"}
            data-fv-checkout-tile={item.key}
            onClick={() => onSelect(item.key)}
          >
            {media ? (
              <span class="fvc-frame">
                {media(item)}
                {on && <Tick />}
              </span>
            ) : (
              on && <Tick />
            )}
            <span class="fvc-label">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function Tick() {
  return (
    <span class="fvc-tick" aria-hidden="true">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
    </span>
  );
}

/** A style tile's picture: the style's image on the tile. */
export function StyleMedia({ style }: { style: ShopOfferStyle }) {
  return (
    <span class="fvc-img">
      <Picture src={style.imageUrl} />
    </span>
  );
}

/** A colour tile's picture: the door in that colour, else its swatch, else a neutral block. */
export function ColorMedia({ color }: { color: ShopOfferColor }) {
  return (
    <span class="fvc-sw">
      <Picture
        src={color.imageUrl}
        fallback={
          <span class="fvc-swatch">
            <Picture src={color.swatchUrl} />
          </span>
        }
      />
    </span>
  );
}
