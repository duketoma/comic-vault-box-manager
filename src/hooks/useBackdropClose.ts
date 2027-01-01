import { useRef, useCallback } from 'react';
import type React from 'react';

/**
 * Returns backdrop mouse handlers that only trigger `onClose` when BOTH
 * `mousedown` and `click` occur directly on the backdrop element itself.
 *
 * This prevents accidental modal dismissal when a user starts a mouse drag
 * inside the modal (e.g., drag-highlighting text in an input field) and
 * releases the mouse button outside the modal over the backdrop.
 */
export function useBackdropClose(onClose: () => void, enabled = true) {
  const pointerDownOnBackdropRef = useRef(false);

  const onMouseDown = useCallback((e: React.MouseEvent<HTMLElement>) => {
    pointerDownOnBackdropRef.current = e.target === e.currentTarget;
  }, []);

  const onClick = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      const startedOnBackdrop = pointerDownOnBackdropRef.current;
      pointerDownOnBackdropRef.current = false;
      if (enabled && startedOnBackdrop && e.target === e.currentTarget) {
        onClose();
      }
    },
    [enabled, onClose]
  );

  return { onMouseDown, onClick };
}
