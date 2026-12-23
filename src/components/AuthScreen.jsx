/** The page around logging in, signing up and resetting a password: logo, heading, then the form. */
export default function AuthScreen({ title, subtitle, children }) {
  return (
    <div className="flex min-h-dvh flex-col justify-center bg-cream px-6 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <img
            src="/apple-touch-icon.png"
            alt=""
            className="mb-5 h-24 w-24 rounded-full object-cover shadow-xs"
          />
          <h1 className="text-3xl font-bold tracking-tight text-ink">{title}</h1>
          <p className="mt-1.5 text-base text-muted">{subtitle}</p>
        </div>
        {children}
      </div>
    </div>
  )
}

/** A labeled text box. Everything besides `label` goes to the input. */
export function AuthField({ label, ...inputProps }) {
  return (
    <label className="block">
      <span className="field-label mb-1.5">{label}</span>
      <input required className="field h-12 bg-white shadow-xs" {...inputProps} />
    </label>
  )
}
