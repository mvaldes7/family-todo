import { COLOR_CHOICES } from "@/lib/validate";

export function ColorPicker({ defaultColor }: { defaultColor: string }) {
  return (
    <fieldset className="colors">
      <legend>Your color</legend>
      {COLOR_CHOICES.map((c) => (
        <label key={c} className="swatch" style={{ background: c }}>
          <input type="radio" name="color" value={c} defaultChecked={c === defaultColor} aria-label={c} />
        </label>
      ))}
    </fieldset>
  );
}
