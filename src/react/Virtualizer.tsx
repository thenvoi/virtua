import {
  type JSX,
  type ReactElement,
  forwardRef,
  useImperativeHandle,
  type ReactNode,
  useRef,
  type RefObject,
  useReducer,
  type Ref,
} from "react";
import {
  UPDATE_SCROLL_EVENT,
  ACTION_ITEMS_LENGTH_CHANGE,
  ACTION_ITEM_SIZE_ESTIMATOR_CHANGE,
  createVirtualStore,
  type VirtualStore,
  createListLayout,
  UPDATE_VIRTUAL_STATE,
  UPDATE_SCROLL_END_EVENT,
  UPDATE_SIZE_EVENT,
  getScrollSize,
  ACTION_START_OFFSET_CHANGE,
  createContainerDriver,
  type CacheSnapshot,
  type ScrollToIndexOpts,
  microtask,
  sort,
} from "../core/index.js";
import { useIsomorphicLayoutEffect } from "./useIsomorphicLayoutEffect.js";
import { getKey, type ItemElement as RowElement } from "./utils.js";
import { useStatic } from "./useStatic.js";
import { useLatestRef } from "./useLatestRef.js";
import { ListItem } from "./ListItem.js";
import { flushSync } from "react-dom";
import { useChildren } from "./useChildren.js";
import {
  type CustomContainerComponent,
  type CustomItemComponent,
} from "./types.js";

/**
 * Methods of {@link Virtualizer}.
 */
export interface VirtualizerHandle {
  /**
   * Get current {@link CacheSnapshot}.
   */
  readonly cache: CacheSnapshot;
  /**
   * Get current scrollTop, or scrollLeft if horizontal: true. Always positive even in RTL.
   */
  readonly scrollOffset: number;
  /**
   * Get current scrollHeight, or scrollWidth if horizontal: true.
   */
  readonly scrollSize: number;
  /**
   * Get current clientHeight, or clientWidth if horizontal: true.
   */
  readonly viewportSize: number;
  /**
   * Find nearest item index from offset, which is 0 if there are no items.
   * @param offset offset in pixels from the start of the scroll container
   */
  findItemIndex(offset: number): number;
  /**
   * Get item offset from start.
   * @param index index of item
   */
  getItemOffset(index: number): number;
  /**
   * Get item size.
   * @param index index of item
   */
  getItemSize(index: number): number;
  /**
   * Scroll to the item specified by index.
   * @param index index of item
   * @param opts options
   */
  scrollToIndex(index: number, opts?: ScrollToIndexOpts): void;
  /**
   * Scroll to the given offset.
   * @param offset offset from start
   */
  scrollTo(offset: number): void;
  /**
   * Scroll by the given offset.
   * @param offset offset from current position
   */
  scrollBy(offset: number): void;
  /**
   * Rebuild measured item sizes from the previous identity order (fork delta 6).
   *
   * The caller supplies identity order only. Each new index points to its
   * previous index or -1. Returns false when the store cannot prove the source
   * is safe, including while automatic item-size estimation is active.
   */
  remapItems(args: {
    previousLength: number;
    order: readonly number[];
  }): boolean;
  /**
   * Return whether an item has no measured size.
   */
  isUnmeasuredItem(index: number): boolean;
}

/**
 * Props of {@link Virtualizer}.
 */
export interface VirtualizerProps<T = unknown> {
  /**
   * Elements rendered by this component.
   *
   * You can also pass a function and set {@link VirtualizerProps.data} to create elements lazily.
   */
  children: ReactNode | ((data: T, index: number) => ReactElement);
  /**
   * The data items rendered by this component. If you set a function to {@link VirtualizerProps.children}, you have to set this prop.
   */
  data?: ArrayLike<T>;
  /**
   * Extra space in pixels to render before/after the viewport. The default value is recommended for most cases. A smaller value gives better performance, and a larger value avoids showing blank items in fast scrolling.
   * @defaultValue 200
   */
  bufferSize?: number;
  /**
   * Item size hint for unmeasured items in pixels. It will help to reduce scroll jump when items are measured if used properly.
   *
   * - If not set, initial item sizes will be automatically estimated from measured sizes. This is recommended for most cases.
   * - If set to a number, you can opt out estimation and use the value as initial item size.
   * - If set to a function, it is called with a raw mounted index (not a caller
   *   identity/key) to price each still-unmeasured row individually. Must be
   *   cheap/O(1) — it can run many times synchronously (offset walks, binary
   *   search over a large unmeasured range). A non-finite or non-positive
   *   result falls back to this store's own configured/default size, not any
   *   caller-specific floor — callers needing a floor/ceiling must clamp
   *   inside their own function. Fork delta 5, not upstream virtua.
   */
  itemSize?: number | ((index: number) => number);
  /**
   * Set true only when items are added to or removed from the start of the list, such as when older items are loaded in reverse infinite scrolling. In that case, the scroll position is maintained from the end of the list instead of the start.
   *
   * **Do not set true in any other case, as it can cause unexpected behavior.**
   */
  shift?: boolean;
  /**
   * If true, rendered as a horizontally scrollable list. Otherwise rendered as a vertically scrollable list.
   */
  horizontal?: boolean;
  /**
   * List of indexes that should be always mounted, even when off screen.
   */
  keepMounted?: readonly number[];
  /**
   * You can restore cache by passing a {@link CacheSnapshot} on mount. This is useful when you want to restore scroll position after navigation. The snapshot can be obtained from {@link VirtualizerHandle.cache}.
   *
   * **The length of items should be the same as when you take the snapshot, otherwise restoration may not work as expected.**
   */
  cache?: CacheSnapshot;
  /**
   * The offset to the scrollable parent before virtualizer in pixels. If you put an element before virtualizer, you have to set its height to this prop.
   */
  startMargin?: number;
  /**
   * A prop for SSR. If set, the specified amount of items will be mounted in the initial rendering regardless of the container size until hydrated. The minimum value is 0.
   */
  ssrCount?: number;
  /**
   * Show the end of the list from the first painted frame, for example a chat that opens at its newest message.
   * The end stays in view while items measure, until the user scrolls or an imperative scroll runs.
   * Read on mount only. Fork delta 10, not upstream virtua.
   */
  startAtEnd?: boolean;
  /**
   * Component or element type for container element.
   * @defaultValue "div"
   */
  as?: keyof JSX.IntrinsicElements | CustomContainerComponent;
  /**
   * Component or element type for item element. This component will get {@link CustomItemComponentProps} as props.
   * @defaultValue "div"
   */
  item?: keyof JSX.IntrinsicElements | CustomItemComponent;
  /**
   * Reference to the scrollable element. The default will get the direct parent element of virtualizer.
   */
  scrollRef?: RefObject<HTMLElement | null>;
  /**
   * Callback invoked whenever scroll offset changes.
   * @param offset Current scrollTop, or scrollLeft if horizontal: true.
   */
  onScroll?: (offset: number) => void;
  /**
   * Callback invoked when scrolling stops.
   */
  onScrollEnd?: () => void;
  /**
   * Callback invoked when the size of the viewport or the items changes.
   */
  onResize?: () => void;
}

const createRenderState = (
  store: VirtualStore,
  itemSize: VirtualizerProps["itemSize"],
  ssrCount: VirtualizerProps["ssrCount"],
) => {
  let estimator = typeof itemSize === "function" ? itemSize : null;
  let isSSR = !!ssrCount;
  let renderer: ((index: number) => RowElement) | undefined;
  let rows = new Map<number, RowElement>();
  let nextRows = new Map<number, RowElement>();
  return {
    $isSSR: () => isSSR,
    $mounted: () => {
      isSSR = false;
    },
    $setEstimator: (next: typeof estimator) => {
      if (estimator !== next) {
        store.$update(ACTION_ITEM_SIZE_ESTIMATOR_CHANGE, next);
        estimator = next;
      }
    },
    $begin: (nextRenderer: typeof renderer) => {
      if (renderer !== nextRenderer) {
        renderer = nextRenderer;
        rows.clear();
      }
      // A render that threw may have left partial work in the spare map.
      nextRows.clear();
    },
    $get: (index: number) => {
      let element = rows.get(index);
      if (element === undefined) {
        element = renderer!(index);
      }
      nextRows.set(index, element);
      return element;
    },
    $end: () => {
      rows.clear();
      const previous = rows;
      rows = nextRows;
      nextRows = previous;
    },
  };
};

// Keep initializer captures outside the mount effect's shared closure so an
// estimator replacement can release the first callback's closed-over data.
const useVirtualizerState = (
  count: number,
  itemSize: VirtualizerProps["itemSize"],
  cache: VirtualizerProps["cache"],
  ssrCount: VirtualizerProps["ssrCount"],
  horizontalProp: VirtualizerProps["horizontal"],
  startAtEnd: VirtualizerProps["startAtEnd"],
) =>
  useStatic(() => {
    const isHorizontal = !!horizontalProp;
    const layout = createListLayout(count, itemSize, cache);
    const store = createVirtualStore(layout, ssrCount, !!startAtEnd);
    const renderState = createRenderState(store, itemSize, ssrCount);
    return [
      store,
      layout,
      createContainerDriver(store, layout, isHorizontal),
      isHorizontal,
      renderState,
    ] as const;
  });

/**
 * Customizable list virtualizer for advanced usage. See {@link VirtualizerProps} and {@link VirtualizerHandle}.
 */
export const Virtualizer = /*#__PURE__*/ forwardRef<
  VirtualizerHandle,
  VirtualizerProps
>(
  (
    {
      children,
      data,
      bufferSize,
      itemSize,
      shift,
      horizontal: horizontalProp,
      keepMounted,
      cache,
      startMargin = 0,
      ssrCount,
      startAtEnd,
      as: Element = "div",
      item: ItemElement = "div",
      scrollRef,
      onScroll: onScrollProp,
      onScrollEnd: onScrollEndProp,
      onResize: onResizeProp,
    },
    ref,
  ): ReactElement => {
    // Opted out on purpose. React Compiler has nothing to gain here for now: scrolling is bound by DOM mount/unmount and layout rather than scripting, the items are already memoized by React.memo, and the visible range and positions read from the store below change on every store update.
    // Making those reads memoizable needs an immutable snapshot per update, which costs allocation with useReducer or synchronous updates with useSyncExternalStore.
    "use no memo";

    Element = Element as "div";

    // https://github.com/inokawa/virtua/issues/1030
    const [renderElement, count] = useChildren(children, data);

    const containerRef = useRef<HTMLDivElement>(null);

    const onScroll = useLatestRef(onScrollProp);
    const onScrollEnd = useLatestRef(onScrollEndProp);
    const onResize = useLatestRef(onResizeProp);

    const [store, layout, driver, isHorizontal, renderState] =
      useVirtualizerState(
        count,
        itemSize,
        cache,
        ssrCount,
        horizontalProp,
        startAtEnd,
      );

    // Prepend and shrink consume the old estimator's index space first.
    // Plain growth installs the new estimator before pricing added rows.
    const itemSizeEstimator = typeof itemSize === "function" ? itemSize : null;
    const lengthFirst = shift || count < layout.$getLength();
    if (lengthFirst) {
      store.$update(ACTION_ITEMS_LENGTH_CHANGE, count, shift);
    }
    renderState.$setEstimator(itemSizeEstimator);
    if (!lengthFirst) {
      store.$update(ACTION_ITEMS_LENGTH_CHANGE, count, shift);
    }
    store.$update(ACTION_START_OFFSET_CHANGE, startMargin);

    const [stateVersion, rerender] = useReducer(
      store.$getStateVersion,
      undefined,
      store.$getStateVersion,
    );

    const isScrolling = store.$isScrolling();
    const totalSize = store.$getTotalSize();

    const items: ReactElement[] = [];

    useIsomorphicLayoutEffect(() => {
      renderState.$mounted();

      // store must be subscribed first because others may dispatch update on init depending on implementation
      store.$subscribe(UPDATE_VIRTUAL_STATE, (sync) => {
        if (sync) {
          flushSync(rerender);
        } else {
          rerender();
        }
      });
      store.$subscribe(UPDATE_SCROLL_EVENT, () => {
        onScroll.current && onScroll.current(store.$getScrollOffset());
      });
      store.$subscribe(UPDATE_SCROLL_END_EVENT, () => {
        onScrollEnd.current && onScrollEnd.current();
      });
      store.$subscribe(UPDATE_SIZE_EVENT, () => {
        onResize.current && onResize.current();
      });
      const container = containerRef.current!;
      if (scrollRef) {
        // parent's ref doesn't exist when useLayoutEffect is called
        microtask(() => {
          // https://github.com/inokawa/virtua/pull/733
          if (scrollRef.current) {
            driver.$observe(container, scrollRef.current);
          }
        });
      } else {
        driver.$observe(container);
      }

      return () => {
        store.$dispose();
        driver.$dispose();
      };
    }, []);

    useIsomorphicLayoutEffect(() => {
      driver.$effect();
    }, [stateVersion]);

    useImperativeHandle(ref, () => {
      return {
        get cache() {
          return layout.$snapshot();
        },
        get scrollOffset() {
          return store.$getScrollOffset();
        },
        get scrollSize() {
          return getScrollSize(store);
        },
        get viewportSize() {
          return store.$getViewportSize();
        },
        findItemIndex: (offset) =>
          layout.$findIndex(offset - store.$getStartSpacerSize()),
        getItemOffset: store.$getItemOffset,
        getItemSize: layout.$getItemSize,
        scrollToIndex: driver.$scroll,
        scrollTo: (offset) => driver.$scroll(undefined, { offset }),
        scrollBy: (offset) =>
          driver.$scroll(undefined, {
            offset: offset + store.$getScrollOffset(),
          }),
        remapItems: store.$remapItems,
        isUnmeasuredItem: layout.$isSizeEqual,
      };
    }, []);

    // Fork delta 4: reuse each mounted row's element across Virtualizer-only
    // re-renders (native scroll, resize, etc.) so an unchanged row keeps the
    // same `_children` identity and ListItem's memo can bail. useChildren
    // returns a new `renderElement` whenever `children` or `data` changes, i.e.
    // every input a row depends on, and that resets the cache. Two maps
    // alternate each render, dropping unmounted indices without allocating
    // an eviction set. The isolated state owner retains only current inputs,
    // not the component's initial rendering closure (#1030).
    renderState.$begin(renderElement);
    const isSSR = renderState.$isSSR();

    const indexes: number[] = [];
    if (keepMounted) {
      const mounted = new Set(keepMounted);
      for (let [i, j] = store.$getRange(bufferSize); i <= j; i++) {
        mounted.add(i);
      }
      for (const index of sort([...mounted])) {
        if (index < count) {
          indexes.push(index);
        }
      }
    } else {
      for (let [i, j] = store.$getRange(bufferSize); i <= j; i++) {
        indexes.push(i);
      }
    }
    for (const index of indexes) {
      const e = renderState.$get(index);
      items.push(
        <ListItem
          key={getKey(e, index)}
          _resizer={driver.$observeItem}
          _index={index}
          _offset={store.$getItemOffset(index)}
          _hide={layout.$isSizeEqual(index)}
          _as={ItemElement as "div"}
          _children={e}
          _isHorizontal={isHorizontal}
          _isSSR={isSSR}
        />,
      );
    }
    renderState.$end();

    return (
      <Element
        ref={containerRef}
        style={{
          contain: "size style", // https://github.com/inokawa/virtua/pull/775 https://github.com/inokawa/virtua/issues/800
          overflowAnchor: "none", // opt out browser's scroll anchoring because it will conflict with scroll anchoring of virtualizer
          flex: "none", // flex style can break layout
          position: "relative",
          width: isHorizontal ? totalSize : "100%",
          height: isHorizontal ? "100%" : totalSize,
          pointerEvents: isScrolling ? "none" : undefined,
        }}
      >
        {items}
      </Element>
    );
  },
) as <T>(
  props: VirtualizerProps<T> & { ref?: Ref<VirtualizerHandle> },
) => ReactElement;
