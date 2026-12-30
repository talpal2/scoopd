/**
 * Lets a pop-up or menu move out when it closes. Put it on the outermost element:
 * `<div ref={leaveSmoothly} className="dialog-backdrop ...">`.
 *
 * React removes a closed pop-up at once, so a copy of how it looked plays the
 * closing movement instead. The copy can't be tapped and is gone a moment later,
 * so closing works exactly as before, and the app underneath can be used right away.
 * The movements themselves are in `src/index.css`.
 */
export function leaveSmoothly(element) {
  if (!element) return undefined

  // React calls this just before it takes the element off the page
  return () => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const copy = copyAsShown(element)
    queueMicrotask(() => {
      // Still there: React was only checking the ref, as it does while developing
      if (element.isConnected) return
      document.body.append(copy.element)
      copy.restoreScroll()
      const remove = () => copy.element.remove()
      copy.element.addEventListener('animationend', (e) => {
        if (e.target === copy.element) remove()
      })
      // In case the movement never runs, such as when the app is in the background
      window.setTimeout(remove, 400)
    })
  }
}

function copyAsShown(element) {
  const copy = element.cloneNode(true)
  const originals = [element, ...element.querySelectorAll('*')]
  const copies = [copy, ...copy.querySelectorAll('*')]
  const scrolled = []

  originals.forEach((original, i) => {
    if (original.scrollTop || original.scrollLeft) {
      scrolled.push([copies[i], original.scrollTop, original.scrollLeft])
    }
    // Copying leaves out what was picked in a dropdown
    if (original.tagName === 'SELECT') copies[i].value = original.value
    // The tour looks for these, and should only find the real ones
    copies[i].removeAttribute('data-tour')
  })

  copy.inert = true
  copy.dataset.leaving = ''
  if (element.matches('.menu-pop, .notice-pop')) {
    // These are placed by what's around them, so the copy keeps their spot
    const { left, top, width, height } = element.getBoundingClientRect()
    Object.assign(copy.style, {
      position: 'fixed',
      inset: 'auto',
      left: `${left}px`,
      top: `${top}px`,
      width: `${width}px`,
      height: `${height}px`,
      margin: '0',
      zIndex: getComputedStyle(element).zIndex === 'auto' ? '1350' : undefined,
    })
  }

  return {
    element: copy,
    restoreScroll() {
      for (const [node, top, left] of scrolled) node.scrollTo({ top, left, behavior: 'instant' })
    },
  }
}
