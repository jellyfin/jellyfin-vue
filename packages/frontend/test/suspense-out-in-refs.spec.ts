/**
 * Canary for a Vue bug that useVideoContainer (store/player-element.ts) works around (pending fix: vuejs/core#16954):
 * with an out-in transition around a Suspense (as in RouteTransition), Vue stops buffering the new page's post-render
 * effects when it resolves, but inserts it only once the old page has left, so a template ref set by a re-render in
 * between points to an element not in the document yet, and onUpdated runs before the page is there. The test asserts
 * the bug is still there: when it fails, drop the sentence about it from useVideoContainer's comment, and this test.
 */
import { describe, expect, it } from 'vitest';
import {
  BaseTransition,
  createRenderer,
  h,
  onUpdated,
  shallowRef,
  Suspense,
  watch,
  type Component,
  type RendererOptions
} from 'vue';

/**
 * An in-memory tree: Suspense, transitions and template refs work with any renderer, so no DOM is needed.
 */
interface TreeNode {
  tag: string;
  parent?: TreeNode;
  children: TreeNode[];
  text?: string;
}

const node = (tag: string, text?: string): TreeNode => ({ tag, children: [], text });

/** Takes a node out of its parent, if it has one */
function detach(child: TreeNode): void {
  if (!child.parent) {
    return;
  }

  child.parent.children.splice(child.parent.children.indexOf(child), 1);
  child.parent = undefined;
}

/* eslint-disable unicorn/no-null -- Vue's renderer API answers null where there is no node */
const options: RendererOptions<TreeNode, TreeNode> = {
  createElement: tag => node(tag),
  createText: text => node('#text', text),
  createComment: text => node('#comment', text),
  setText: (n, text) => {
    n.text = text;
  },
  setElementText: (el, text) => {
    el.children = [];
    el.text = text;
  },
  insert: (child, parent, anchor) => {
    detach(child);

    const index = anchor ? parent.children.indexOf(anchor) : -1;

    if (index === -1) {
      parent.children.push(child);
    } else {
      parent.children.splice(index, 0, child);
    }

    child.parent = parent;
  },
  remove: detach,
  parentNode: n => n.parent ?? null,
  nextSibling: n => n.parent?.children[n.parent.children.indexOf(n) + 1] ?? null,
  patchProp: () => {
    // the tree has no attributes nor listeners
  }
};
/* eslint-enable unicorn/no-null */

/**
 * Lets pending promises (the async setup, Suspense's resolution) and Vue's queue run: they're all microtasks, which
 * finish before the next task starts
 */
const settle = async (): Promise<void> => {
  await new Promise(resolve => setTimeout(resolve, 0));
};

describe('Vue: out-in transition around a Suspense', () => {
  it('sets the template ref of a re-render of the resolved page before inserting it (Vue bug, worked around)', async () => {
    const root = node('root');
    const connected = (n?: TreeNode): boolean => {
      for (let current = n; current; current = current.parent) {
        if (current === root) {
          return true;
        }
      }

      return false;
    };
    const page = shallowRef<'old' | 'new'>('old');
    const count = shallowRef(0);
    const refs: boolean[] = [];
    const updates: boolean[] = [];
    /**
     * A ref object, like the app's (Vue queues setting those as a post-render effect; function refs it calls during
     * the patch, before any insertion, so they can't show the bug)
     */
    const box = shallowRef<TreeNode>();
    const setup = Promise.withResolvers<boolean>();
    let endLeave: (() => void) | undefined;

    const OldPage: Component = { render: () => h('div', 'old') };
    const NewPage: Component = {
      async setup() {
        watch(box, (el) => {
          if (el) {
            refs.push(connected(el));
          }
        }, { flush: 'sync' });
        onUpdated(() => {
          updates.push(connected(box.value));
        });
        await setup.promise;

        return () => h('div', { ref: box }, String(count.value));
      }
    };
    const App: Component = {
      render: () => h(BaseTransition, {
        mode: 'out-in',
        onLeave: (_el: unknown, done: () => void) => {
          endLeave = done;
        }
      }, {
        default: () => h(Suspense, undefined, {
          default: () => h('div', { key: page.value }, [h(page.value === 'old' ? OldPage : NewPage)])
        })
      })
    };

    createRenderer(options).createApp(App).mount(root);
    page.value = 'new';
    await settle();
    setup.resolve(true);
    await settle();

    expect(endLeave).toBeTypeOf('function');
    count.value++;
    await settle();

    const detachedBeforeInsertion = refs.includes(false) || updates.includes(false);

    endLeave?.();
    await settle();

    expect(connected(box.value)).toBe(true);
    expect(
      detachedBeforeInsertion,
      'Vue no longer sets template refs (nor runs onUpdated) of a resolved out-in Suspense page before inserting it: '
      + 'update useVideoContainer\'s comment in store/player-element.ts and remove this test'
    ).toBe(true);
  });
});
