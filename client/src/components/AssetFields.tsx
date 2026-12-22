import type { Alert } from '../api';
import { tr } from '../lib/i18n';

type AssetType = Alert['type'];

const METALS = [
  ['gold', tr('Altın')], ['silver', tr('Gümüş')], ['platinum', 'Platin'], ['palladium', 'Paladyum'], ['copper', tr('Bakır')],
];
const PAIRS = ['USD-TRY', 'EUR-TRY', 'GBP-TRY', 'EUR-USD', 'GBP-USD', 'USD-JPY'];
const LABELS: Record<AssetType, string> = { stock: 'Hisse', crypto: 'Kripto', metal: 'Metal', forex: tr('Döviz') };
const FIRST: Record<AssetType, string> = { stock: '', crypto: '', metal: 'gold', forex: 'USD-TRY' };

interface Props {
  type: AssetType;
  symbol: string;
  types: AssetType[];
  onChange: (next: { type: AssetType; symbol: string }) => void;
}

/** Type and symbol inputs shared by the portfolio, alert and watchlist forms. */
export default function AssetFields({ type, symbol, types, onChange }: Props) {
  const options = type === 'metal' ? METALS : type === 'forex' ? PAIRS.map((p) => [p, p.replace('-', '/')]) : null;
  return (
    <>
      <select aria-label={tr('Varlık türü')} value={type} className="field"
        onChange={(e) => { const t = e.target.value as AssetType; onChange({ type: t, symbol: FIRST[t] }); }}>
        {types.map((t) => <option key={t} value={t}>{LABELS[t]}</option>)}
      </select>
      {options ? (
        <select aria-label={tr('Varlık')} value={symbol} className="field" onChange={(e) => onChange({ type, symbol: e.target.value })}>
          {options.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      ) : (
        <input required maxLength={60} className="field" value={symbol}
          placeholder={type === 'crypto' ? 'Kripto (bitcoin, eth)' : 'Sembol (THYAO, AAPL)'}
          onChange={(e) => onChange({ type, symbol: e.target.value })} />
      )}
    </>
  );
}
