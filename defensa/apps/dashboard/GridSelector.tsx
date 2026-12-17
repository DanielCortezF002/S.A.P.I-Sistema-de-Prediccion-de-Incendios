/**
 * Selector de grilla (DEF-02 §4). En la fase 1 solo SAPI Risk está activa;
 * SAPI Spread queda deshabilitada hasta que ML-05 apruebe sus datos.
 */
export function GridSelector() {
  return (
    <fieldset className="grid-selector" data-testid="grid-selector">
      <legend>Grilla</legend>
      <label>
        <input type="radio" name="grilla" value="risk" defaultChecked /> SAPI Risk (sistema académico, 50 celdas)
      </label>
      <label className="is-disabled">
        <input type="radio" name="grilla" value="spread" disabled aria-describedby="spread-pendiente" /> SAPI Spread (experimental 375 m)
      </label>
      <span id="spread-pendiente" className="grid-selector__note">
        ◌ pendiente de validación (ML-05)
      </span>
    </fieldset>
  );
}
