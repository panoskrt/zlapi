/** Narrows a queried node to an HTMLElement (fails the test otherwise), without non-null assertions. */
export function el(node: Element | null | undefined): HTMLElement {
  if (!(node instanceof HTMLElement)) throw new Error('Expected an HTMLElement');
  return node;
}
