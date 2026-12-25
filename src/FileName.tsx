// Let the middle collapse, leaving the extension visible even at phone widths.
// Keep the original spelling in the DOM and the complete name on hover.
export function FileName({ name, output = false }: { name: string; output?: boolean }) {
  const suffix = name.match(output ? /\.timed\.srt$/iu : /\.[a-z0-9]{1,6}$/iu)?.[0] || ''
  return (
    <span className="file-name" title={name} dir="ltr">
      <bdi>{name.slice(0, name.length - suffix.length)}</bdi>
      {suffix}
    </span>
  )
}
