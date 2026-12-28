// Original 24-pixel desktop icons.
const icons = {
  pc: (
    <>
      <path d="M3 1h17v15h-5v1h6v5H2v-5h6v-1H3z" fill="#ccc" stroke="black" />
      <path fill="white" d="M3 1h17v1H4v13H3zM2 17h19v1H2z" />
      <path fill="#777" d="M19 2h1v14H4v-1h15zM8 16h7v1H8zM3 21h18v1H3z" />
      <path fill="#001044" d="M5 3h13v10H5zM13 19h5v1h-5z" />
      <path fill="#008fc7" d="M6 4h11v8H6z" />
      <path fill="#58e8ff" d="M6 4h8L6 11zM4 19h3v1H4z" />
      <path fill="lime" d="M19 19h1v1h-1z" />
    </>
  ),
  folder: (
    <>
      <path d="M1 6h2V4h7v2h10v14H1z" fill="#e1a100" stroke="#382200" />
      <path fill="#fff485" d="M2 6h2V5h5v2h10v2H2z" />
      <path d="M5 15V6h4V2h7l3 3v10z" fill="white" stroke="#444" />
      <path fill="#4671ac" d="M11 5h4v1h-4zM11 7h6v1h-6zM7 9h10v1H7z" />
      <path d="M1 20l4-9h18l-4 9z" fill="#ffda54" stroke="#382200" />
      <path d="M2 19l3-8h17v1H6l-3 7z" fill="#fffda9" />
      <path fill="#d79711" d="M3 19h16l3-7-4 6H4z" />
    </>
  ),
  help: (
    <>
      <path d="M3 6l12-5 5 3v14l-13 5-4-3z" fill="#00898c" stroke="black" />
      <path d="M4 7l12-5 3 2L7 9v12l-3-2z" fill="#7fffff" />
      <path d="M7 9l13-5v14l-13 5z" fill="#003299" stroke="#001343" />
      <path
        fill="white"
        d="M10 12v-2h1V9h5v1h1v3h-1v1h-2v2h-2v-3h2v-1h1v-1h-3v1zM12 17h2v2h-2z"
      />
    </>
  ),
};
export function icon(name) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="32"
      height="32"
      aria-hidden="true"
      shapeRendering="crispEdges"
    >
      {icons[name]}
    </svg>
  );
}
