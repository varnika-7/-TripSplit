import { formatMinorCurrency } from '../../domain/money';
import type { CurrencyCode } from '../../types/trip';

export function SpendingTable({ title, dimension, rows, currency }: {
  title: string;
  dimension: string;
  rows: { label: string; minor: number }[];
  currency: CurrencyCode;
}) {
  if (!rows.length) return <p className="mt-2 text-sm text-muted">No spending recorded.</p>;
  return (
    <details className="mt-3 text-sm text-olive">
      <summary className="cursor-pointer py-2 underline underline-offset-4">View {title.toLowerCase()} data</summary>
      <table className="w-full text-left">
        <caption className="sr-only">{title}</caption>
        <thead>
          <tr className="border-b border-hairline">
            <th scope="col" className="py-1">{dimension}</th>
            <th scope="col" className="py-1 text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ label, minor }) => (
            <tr key={label} className="border-b border-hairline">
              <th scope="row" className="py-1 font-normal capitalize">{label}</th>
              <td className="py-1 text-right font-mono">{formatMinorCurrency(minor, currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
