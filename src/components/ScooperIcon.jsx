/** An ice cream scooper holding a scoop. Takes its line color from the text around it. */
export default function ScooperIcon({ className = 'w-5 h-5', iceCream = '#FFC2DA' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <g transform="rotate(38 12 12)">
        <path d="M5.6 8.6a6.4 6 0 0 0 12.8 0Z" fill="currentColor" />
        <path d="M12 14.5V24" />
        <path d="M12 18.8v4.6" strokeWidth="4" />
        <path d="M12 16.2h3.4v3" />
        <path
          d="M5.5 7.8C5 3.200 8 .4 12 .4s7 2.800 6.500 7.400c-.2 1.900-2.200 2-2.700.5-.4 2.300-2.700 2.300-3 .3-.5 2.900-3.200 2.700-3.500.1-.5 1.500-3.600 1.300-3.800-.9Z"
          fill={iceCream}
        />
      </g>
    </svg>
  )
}
