type Option = { value: string; label: string };

export function FilterSelect({label, value, options, onChange}: {
  label: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
}) {
  return <select className="studio-select" aria-label={label} value={value}
    onChange={event => onChange(event.target.value)}>
    {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
  </select>;
}
