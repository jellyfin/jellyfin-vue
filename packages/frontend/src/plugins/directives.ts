import type { DirectiveBinding } from 'vue';

/**
 * Toggles the CSS 'visibility' property of an element. A hidden element is also inert, or a list's arrow keys would
 * stop on it (it can't take the focus).
 */
export function hideDirective(
  element: HTMLElement | undefined,
  binding: DirectiveBinding<boolean>
): void {
  if (!element) {
    return;
  }

  element.style.visibility = binding.value ? 'hidden' : 'visible';
  element.inert = binding.value;
}
