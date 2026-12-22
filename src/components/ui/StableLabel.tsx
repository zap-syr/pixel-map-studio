/**
 * A label that changes between known texts: invisible copies of all of them reserve the width of the longest,
 * so the button around it never changes size.
 */
export default function StableLabel({ label, options }: { label: string; options: readonly string[] }) {
  return (
    <span className="grid justify-items-center">
      {options.map((option) => (
        <span key={option} aria-hidden className="invisible col-start-1 row-start-1 tabular">
          {option}
        </span>
      ))}
      <span className="col-start-1 row-start-1 tabular">{label}</span>
    </span>
  );
}
