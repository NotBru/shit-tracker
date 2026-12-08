// What's visible of the window, for sheets: --vv-top and --vv-height on <html>, kept up as an on-screen keyboard opens
// and closes. Browsers that only shrink the visual viewport for the keyboard leave a fixed sheet's bottom (its Save)
// under it; and the size given back as it closes can come late, leaving the sheet's bottom unpainted (grey). Sizing
// sheets to this (styles.css, .modal) works the same whichever way a browser does it.
export function trackViewport() {
  const vv = window.visualViewport
  if (!vv) return
  const root = document.documentElement.style
  let frame = 0
  const set = () => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      root.setProperty('--vv-top', `${vv.offsetTop}px`)
      root.setProperty('--vv-height', `${vv.height}px`)
    })
  }
  vv.addEventListener('resize', set)
  vv.addEventListener('scroll', set)
  set()
}
