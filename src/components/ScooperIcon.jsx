/** An ice cream scooper. Takes its line color from the text around it. */
export default function ScooperIcon({ className = 'w-5 h-5', bowl = 'none' }) {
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
      <path d="M10.9 11.3 18.3 3a2.9 2.9 0 0 1 4.2 4.1L13.2 15.1" />
      <path d="M1.5 18.9C3.2 21.7 5.7 23 8.3 22.7c3.7-.4 5.9-3.9 4.9-7.6-.5-1.9-1.9-3.5-4.3-5.2" />
      <path
        d="M8.9 9.9C6.5 8.3 6.5 12.6 4.9 14.5 3.5 16.2.2 16.7 1.5 18.9c1.3 2.1 5 1.3 7.3-.8 2.5-2.3 2.9-6.2.1-8.2Z"
        fill={bowl}
      />
    </svg>
  )
}
